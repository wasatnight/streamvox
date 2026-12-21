"""Session-scoped ElevenLabs catalog and fixed manual previews."""
import io
import json
import re
import threading
from urllib.parse import urlencode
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


class ElevenLabs:
    def __init__(self):
        self.lock = threading.RLock()
        self.key = ""
        self.voices = {}

    @property
    def configured(self):
        return bool(self.key)

    def configure(self, key):
        if key and not KEY.fullmatch(key):
            raise HTTPException(422, "voice_api_credentials")
        with self.lock:
            self.key = key
            self.voices.clear()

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
        key = self.key
        subscription = self.request(key, "/v1/user/subscription", permission_error="elevenlabs_balance_permission")
        used, limit = subscription.get("character_count"), subscription.get("character_limit")
        if type(used) is not int or type(limit) is not int or min(used, limit) < 0:
            raise HTTPException(502, "elevenlabs_balance_unavailable")
        with self.lock:
            if key != self.key:
                raise HTTPException(409, "voice_api_credentials")
        return {"remaining": max(0, limit - used), "limit": limit}

    def catalog(self, language, search, category, cursor):
        key = self.key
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
            if key != self.key:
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
        if record.get("sharing") is not None:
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
        voice.update(previewOnly=True, access="free", sampleText=text, estimatedCredits=len(text) * CREDITS_PER_CHARACTER)
        return voice

    def preview(self, voice, text, speed):
        with self.lock:
            key = self.key
            if voice not in self.voices:
                raise HTTPException(404, "voice_unavailable")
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

