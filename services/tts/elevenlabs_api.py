"""Session-scoped ElevenLabs catalog, previews and budgeted chat speech."""
from dataclasses import dataclass, field
import io
import json
import re
import threading
from time import monotonic
from urllib.parse import urlencode
from uuid import UUID, uuid4
import wave

from fastapi import HTTPException
from pydantic import BaseModel, Field, SecretStr

from voice_apis import LOCALE, call, entry, validate_wave
from voice_catalog import SAMPLES

BASE = "https://api.elevenlabs.io"
TERMS = "https://elevenlabs.io/vla"
MODEL = "eleven_flash_v2_5"
# Published ElevenLabs API rate for Flash v2.5.
CREDITS_PER_CHARACTER = 0.5
BALANCE_MAX_AGE = 30
RATE = 24000
VOICE_ID = re.compile(r"[a-zA-Z0-9_-]{1,120}")
KEY = re.compile(r"[!-~]{1,256}")


ERROR_DETAILS = {
    "invalid_api_key": "elevenlabs_key",
    "missing_api_key": "elevenlabs_key",
    "voice_not_found": "elevenlabs_voice_unavailable",
    "voice_access_denied": "elevenlabs_voice_unavailable",
    "subscription_required": "elevenlabs_plan",
    "paid_plan_required": "elevenlabs_plan",
    "feature_not_available": "elevenlabs_plan",
    "model_access_denied": "elevenlabs_plan",
    "quota_exceeded": "elevenlabs_credits",
    "insufficient_credits": "elevenlabs_credits",
    "invalid_output_format": "elevenlabs_audio_format",
    "model_not_found": "elevenlabs_model",
    "invalid_model_id": "elevenlabs_model",
}


def request_error(error, fallback, permission_error):
    try:
        with error:
            detail = json.loads(error.read(8192)).get("detail")
    except (AttributeError, OSError, UnicodeError, ValueError):
        detail = None
    if isinstance(detail, dict):
        code = detail.get("code") or detail.get("status")
        if isinstance(code, str):
            if code in {"missing_permissions", "insufficient_permissions"}:
                return permission_error
            if code in ERROR_DETAILS:
                return ERROR_DETAILS[code]
    if error.code == 402:
        return "elevenlabs_credits"
    if error.code == 403:
        return permission_error
    if fallback == "voice_api_response":
        return f"elevenlabs_http_{error.code}"
    return fallback


class Credentials(BaseModel):
    key: SecretStr


class LiveConsent(BaseModel):
    voice: str = Field(pattern=VOICE_ID.pattern, min_length=1, max_length=120)
    creditLimit: int = Field(strict=True, ge=1, le=100_000)
    maxLength: int = Field(strict=True, ge=1, le=562)
    confirmed: bool = Field(strict=True)


def character_units(text):
    # Overcount supplementary characters when reserving for provider billing.
    return len(text.encode("utf-16-le", errors="surrogatepass")) // 2


@dataclass
class LiveBudget:
    voice: str
    limit: int
    max_length: int
    remaining: int
    authorization: UUID = field(default_factory=uuid4)
    checked: float = field(default_factory=monotonic)
    reserved: int = 0
    estimated_usage: float = 0
    seen: set[str] = field(default_factory=set)
    reason: str | None = None

    def status(self):
        return {"active": self.reason is None, "reason": self.reason, "voice": self.voice,
                "creditLimit": self.limit, "maxLength": self.max_length, "reservedCredits": self.reserved,
                "estimatedUsed": self.estimated_usage, "remaining": self.remaining,
                "estimatedRate": CREDITS_PER_CHARACTER}


class ElevenLabs:
    def __init__(self):
        self.lock = threading.RLock()
        self.key = ""
        self.voices = {}
        self.sent_messages = set()
        self.live = None
        self.audio_busy = False
        self.connection = 0

    @property
    def configured(self):
        return bool(self.key)

    def configure(self, key):
        if key and not KEY.fullmatch(key):
            raise HTTPException(422, "voice_api_credentials")
        with self.lock:
            self.key = key
            self.voices.clear()
            self.sent_messages = set()
            self.live = None
            self.connection += 1

    def request(self, key, path, body=None, audio=False, permission_error="elevenlabs_voice_read"):
        if not key:
            raise HTTPException(409, "voice_api_credentials")
        headers = {"xi-api-key": key}
        if body is not None:
            headers["Content-Type"] = "application/json"
        data = call(BASE + path, headers, json.dumps(body).encode() if body is not None else None,
                    maximum=RATE * 2 * 60 if audio else 8 * 1024 * 1024,
                    error_detail=lambda error, fallback: request_error(error, fallback, permission_error))
        if audio:
            return data
        try:
            payload = json.loads(data)
            if isinstance(payload, dict):
                return payload
        except (UnicodeError, ValueError):
            pass
        raise HTTPException(502, "voice_api_response")

    def credits(self):
        with self.lock:
            key, connection = self.key, self.connection
        balance = self._balance(key)
        with self.lock:
            if connection != self.connection:
                raise HTTPException(409, "voice_api_credentials")
        return balance

    def _balance(self, key):
        subscription = self.request(key, "/v1/user/subscription", permission_error="elevenlabs_balance_permission")
        used, limit = subscription.get("character_count"), subscription.get("character_limit")
        if type(used) is not int or type(limit) is not int or min(used, limit) < 0:
            raise HTTPException(502, "elevenlabs_balance_unavailable")
        return {"remaining": max(0, limit - used), "limit": limit}

    def enable_live(self, consent):
        if not consent.confirmed:
            raise HTTPException(403, "elevenlabs_live_consent")
        with self.lock:
            key, connection, previous = self.key, self.connection, self.live
            if self.audio_busy:
                raise HTTPException(409, "player_busy")
            if not key:
                raise HTTPException(409, "voice_api_credentials")
            if not self.voices.get(consent.voice, {}).get("liveEligible"):
                raise HTTPException(404, "elevenlabs_voice_unavailable")
        balance = self._balance(key)["remaining"]
        if not balance:
            raise HTTPException(409, "elevenlabs_credits")
        with self.lock:
            if connection != self.connection or previous is not self.live:
                raise HTTPException(409, "elevenlabs_live_consent")
            if self.audio_busy:
                raise HTTPException(409, "player_busy")
            self.live = LiveBudget(consent.voice, consent.creditLimit, consent.maxLength, balance, seen=self.sent_messages)
            return {**self.live.status(), "authorization": self.live.authorization}

    def live_status(self):
        with self.lock:
            return self.live.status() if self.live else {"active": False, "reason": None}

    def stop_live(self, authorization):
        with self.lock:
            if self.live and self.live.authorization == authorization:
                self.live.reason = "elevenlabs_live_consent"
                self.live = None

    def _reserve(self, live, text, message_id):
        units = character_units(text)
        if message_id is not None:
            if message_id in live.seen:
                raise HTTPException(409, "elevenlabs_live_duplicate")
            if units > live.max_length:
                raise HTTPException(422, "elevenlabs_live_length")
            if len(live.seen) >= 100_000:
                live.reason = "elevenlabs_live_budget"
        # Reserve up to the full one-credit rate for Flash instead of relying on
        # every account receiving the published discount or on billing propagation.
        if live.reserved + units > live.limit:
            live.reason = "elevenlabs_live_budget"
        elif units > live.remaining:
            live.reason = "elevenlabs_credits"
        if live.reason:
            raise HTTPException(409, live.reason)
        if message_id is not None:
            live.seen.add(message_id)
        live.reserved += units
        live.remaining -= units
        live.estimated_usage += units * CREDITS_PER_CHARACTER

    def _speak(self, voice, text, speed, cancel, authorization=None, message_id=None):
        with self.lock:
            key, connection, current = self.key, self.connection, self.live
            if not key:
                raise HTTPException(409, "voice_api_credentials")
            if voice not in self.voices:
                raise HTTPException(404, "elevenlabs_voice_unavailable" if message_id is not None else "voice_unavailable")
            if message_id is not None and (not current or current.authorization != authorization or current.voice != voice
                                            or not self.voices[voice].get("liveEligible")):
                raise HTTPException(403, "elevenlabs_live_consent")
            if current and current.reason:
                raise HTTPException(409, current.reason)
            live = current
            if self.audio_busy:
                raise HTTPException(409, "player_busy")
            self.audio_busy = True
        try:
            if live and monotonic() - live.checked >= BALANCE_MAX_AGE:
                try:
                    remaining = self._balance(key)["remaining"]
                except HTTPException:
                    with self.lock:
                        live.reason = "elevenlabs_balance_unavailable"
                    raise
                with self.lock:
                    live.remaining = min(live.remaining, remaining)
                    live.checked = monotonic()
            with self.lock:
                if cancel is not None and cancel.is_set():
                    raise HTTPException(499, "voice_lab_cancelled")
                if connection != self.connection or current is not self.live or (live and live.reason):
                    raise HTTPException(409, "elevenlabs_live_consent")
                if live:
                    self._reserve(live, text, message_id)
            try:
                audio = self._audio(key, voice, text, speed)
            except HTTPException as error:
                # A sent request might have been billed even if audio never arrived.
                # Keep its reservation and don't issue another provider POST.
                with self.lock:
                    if live and not live.reason:
                        live.reason = error.detail
                raise
            with self.lock:
                if connection != self.connection or (live and live.reason):
                    raise HTTPException(409, "elevenlabs_live_consent")
                if live and (live.reserved >= live.limit or not live.remaining):
                    live.reason = "elevenlabs_live_budget" if live.reserved >= live.limit else "elevenlabs_credits"
            return audio
        finally:
            with self.lock:
                self.audio_busy = False

    def catalog(self, language, search, category, cursor):
        with self.lock:
            key, connection = self.key, self.connection
        params = {"page_size": 50, "include_total_count": "false"}
        if language:
            params["language"] = language
        if search:
            params["search"] = search
        if cursor:
            params["next_page_token"] = cursor
        if category:
            params["use_cases"] = category
        payload = self.request(key, "/v2/voices?" + urlencode(params))
        records = payload.get("voices")
        if not isinstance(records, list):
            raise HTTPException(502, "voice_api_response")
        voices = []
        with self.lock:
            if connection != self.connection:
                raise HTTPException(409, "voice_api_credentials")
            for record in records:
                if not isinstance(record, dict) or not self.supports_free_plan(record):
                    continue
                voice = self.voice_entry(record, language)
                if voice is not None:
                    self.voices[voice["id"]] = voice
                    voices.append(voice)
        next_token = payload.get("next_page_token")
        has_more = isinstance(next_token, str) and bool(next_token) and next_token != cursor and payload.get("has_more") is True
        return {"voices": voices, "hasMore": has_more, "cursor": next_token if has_more else None}

    @staticmethod
    def supports_free_plan(record):
        # Community voices can be saved to an account and still require a paid API plan.
        if record.get("sharing") is not None or record.get("custom_rate"):
            return False
        tiers = record.get("available_for_tiers")
        if tiers:
            return isinstance(tiers, list) and "free" in tiers
        return record.get("category") in ("premade", "generated")

    @staticmethod
    def voice_entry(record, fallback):
        key = record.get("voice_id")
        name = record.get("name")
        if not isinstance(key, str) or not VOICE_ID.fullmatch(key) or not isinstance(name, str) or not name.strip():
            return None
        verified = record.get("verified_languages")
        candidates = [item.get("locale") or item.get("language") for item in verified if isinstance(item, dict)] if isinstance(verified, list) else []
        labels = record.get("labels")
        candidates.extend((record.get("locale"), record.get("language"),
                           labels.get("language") if isinstance(labels, dict) else None, fallback or "en"))
        locales = [value for value in candidates if isinstance(value, str) and len(value) <= 20 and LOCALE.fullmatch(value)]
        locale = next((value for value in locales if value.lower().split("-")[0] == fallback), locales[0])
        voice = entry(key, name[:120], locale, "elevenlabs", TERMS)
        text = SAMPLES.get(voice["language"], "1, 2, 3.")
        category = record.get("category")
        use_case = labels.get("use_case") if isinstance(labels, dict) else None
        style = use_case or category
        voice.update(previewOnly=True, liveEligible=True, access="free", sampleText=text,
                     style=style[:80] if isinstance(style, str) else None,
                     estimatedCredits=len(text) * CREDITS_PER_CHARACTER)
        return voice

    def preview(self, voice, text, speed, cancel=None):
        return self._speak(voice, text, speed, cancel)

    def speak_live(self, voice, text, speed, authorization, message_id, cancel):
        if not authorization or not message_id:
            raise HTTPException(403, "elevenlabs_live_consent")
        return self._speak(voice, text, speed, cancel, authorization, message_id)

    def _audio(self, key, voice, text, speed):
        pcm = self.request(key, f"/v1/text-to-speech/{voice}?output_format=pcm_24000",
                           {"text": text, "model_id": MODEL,
                            "voice_settings": {"speed": max(.7, min(1.2, speed))}}, audio=True,
                           permission_error="elevenlabs_tts_permission")
        if not pcm or len(pcm) % 2:
            raise HTTPException(502, "voice_api_response")
        output = io.BytesIO()
        with wave.open(output, "wb") as wav:
            wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            wav.writeframes(pcm)
        return validate_wave(output.getvalue())

