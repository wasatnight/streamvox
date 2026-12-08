"""Loopback browser source capability, single audio receiver and transient playback."""
from pathlib import Path
from threading import RLock
from typing import Literal
import os
import re
import secrets
import time
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
import tiktok_alerts
from voice_apis import validate_wave

router = APIRouter()
STATIC = Path(__file__).with_name("obs_source")
CLIP_LIMIT = 16 * 1024 * 1024
SECURE = {
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src blob:; base-uri 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
}


class Playback(BaseModel):
    id: UUID
    route: Literal["desktop", "obs"]
    state: Literal["playing", "paused", "stopped"]
    title: str = Field(max_length=100)
    text: str = Field(max_length=500)
    source: str = Field(max_length=35)
    platform: Literal["twitch", "kick", "tiktok"] | None = None
    authorColor: str | None = Field(default=None, max_length=24, pattern=r"^hsl\([0-9]{1,3} [0-9]{1,3}% [0-9]{1,3}%\)$")
    gain: float = Field(ge=0, le=4)
    wave: list[float] = Field(default_factory=list, max_length=32)


class Receiver(BaseModel):
    id: UUID
    clip: UUID | None = None
    state: Literal["idle", "playing", "paused", "ended", "error"] = "idle"
    peak: float = Field(default=0, ge=0, le=2)
    wave: list[float] = Field(default_factory=list, max_length=32)
    alert: UUID | None = None


def wave_values(values):
    return [max(-1.0, min(value, 1.0)) for value in values]


class Bridge:
    def __init__(self):
        self.token_file = None
        self.lock = RLock()
        self.token = None
        self.receiver = None
        self.receiver_until = 0.0
        self.playback = None
        self.playback_until = 0.0
        self.clips = {}

    def configure_storage(self, path):
        self.token_file = path
        try:
            token = path.read_text(encoding="ascii").strip()
            if re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
                self.token = token
        except (OSError, UnicodeError):
            pass

    def save_token(self, token):
        if self.token_file is None:
            return
        self.token_file.parent.mkdir(parents=True, exist_ok=True)
        pending = self.token_file.with_suffix(".part")
        with os.fdopen(os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="ascii") as file:
            file.write(token + "\n")
        pending.replace(self.token_file)

    def link(self, replace=False):
        with self.lock:
            if self.token is None or replace:
                token = secrets.token_urlsafe(32)
                self.save_token(token)
                self.token = token
                self.receiver = self.playback = None
                self.clips.clear()
                self.receiver_until = self.playback_until = 0.0
            return "http://127.0.0.1:4783/obs#" + self.token

    def authenticate(self, request):
        given = request.headers.get("Authorization", "")
        if not self.token or len(given) != len(self.token) + 7 or not secrets.compare_digest(given.encode(), b"Bearer " + self.token.encode()):
            raise HTTPException(403, "obs_token")

    def cleanup(self):
        now = time.monotonic()
        if self.receiver_until <= now:
            self.receiver = None
        if self.playback_until <= now:
            self.playback = None
        for clip, (_, expires) in list(self.clips.items()):
            if expires <= now:
                del self.clips[clip]

    def stage(self, clip, wav):
        with self.lock:
            self.cleanup()
            if self.receiver is None:
                raise HTTPException(409, "obs_unavailable")
            if len(wav) > CLIP_LIMIT:
                raise HTTPException(413, "obs_clip_size")
            self.clips.pop(clip, None)
            self.clips[clip] = (wav, time.monotonic() + 240)
            if len(self.clips) > 2:
                active = self.playback.id if self.playback and self.playback.route == "obs" else None
                obsolete = next(key for key in self.clips if key != active and key != clip)
                del self.clips[obsolete]

    def studio_status(self, item=None):
        with self.lock:
            self.cleanup()
            if item:
                if item.state == "stopped":
                    if self.playback and self.playback.id == item.id:
                        self.playback = None
                    self.clips.pop(item.id, None)
                else:
                    if item.route == "obs" and self.receiver is None:
                        raise HTTPException(409, "obs_unavailable")
                    if item.route == "obs" and item.id not in self.clips:
                        raise HTTPException(409, "obs_clip_missing")
                    item.wave = wave_values(item.wave)
                    self.playback = item
                    self.playback_until = time.monotonic() + 9
            feedback = None
            if self.receiver and self.playback and self.receiver.clip == self.playback.id:
                feedback = {"state": self.receiver.state, "peak": self.receiver.peak, "wave": self.receiver.wave}
            return {"enabled": self.token is not None, "attached": self.receiver is not None, "feedback": feedback}

    def poll(self, request, item):
        with self.lock:
            self.authenticate(request)
            self.cleanup()
            if self.receiver and self.receiver.id != item.id:
                return {"active": False, "playback": None}
            item.wave = wave_values(item.wave)
            self.receiver = item
            self.receiver_until = time.monotonic() + 4
            result = {"active": True, "playback": self.playback}
            alert = tiktok_alerts.alerts.poll(str(item.alert))
            if alert:
                result["alert"] = alert
            return result

    def audio(self, request, clip, consumer):
        with self.lock:
            self.authenticate(request)
            self.cleanup()
            if not self.receiver or self.receiver.id != consumer:
                raise HTTPException(403, "obs_receiver")
            data = self.clips.get(clip)
            if not self.playback or self.playback.route != "obs" or self.playback.id != clip or data is None:
                raise HTTPException(404, "obs_clip_missing")
            return data[0]


bridge = Bridge()


@router.post("/v1/obs/link")
def source_link(rotate: bool = False):
    return {"url": bridge.link(rotate)}


@router.get("/v1/obs/status")
def status():
    return bridge.studio_status()


@router.post("/v1/obs/playback")
def playback(item: Playback):
    return bridge.studio_status(item)


@router.post("/v1/obs/stage/{clip}", status_code=204)
async def stage_prepared_audio(request: Request, clip: UUID):
    contents = bytearray()
    async for chunk in request.stream():
        if len(contents) + len(chunk) > CLIP_LIMIT:
            raise HTTPException(413, "obs_clip_size")
        contents.extend(chunk)
    wav = await run_in_threadpool(validate_wave, bytes(contents))
    bridge.stage(clip, wav)
    return Response(status_code=204)


@router.get("/obs")
def display():
    return FileResponse(STATIC / "index.html", headers=SECURE)


@router.get("/obs.js")
def script():
    return FileResponse(STATIC / "obs.js", media_type="text/javascript", headers=SECURE)


@router.get("/obs.css")
def style():
    return FileResponse(STATIC / "obs.css", media_type="text/css", headers=SECURE)


@router.get("/obs/platforms/{platform}.svg")
def platform_icon(platform: Literal["twitch", "kick", "tiktok"]):
    return FileResponse(STATIC / "platforms" / (platform + ".svg"), media_type="image/svg+xml", headers=SECURE)


@router.post("/obs/receiver")
def receiver(request: Request, item: Receiver):
    return bridge.poll(request, item)


@router.get("/obs/audio/{clip}")
def audio(request: Request, clip: UUID, consumer: UUID):
    return Response(bridge.audio(request, clip, consumer), media_type="audio/wav", headers=SECURE)


@router.get("/obs/alert-media/{kind}/{slot}")
def alert_media(request: Request, kind: tiktok_alerts.Kind, slot: tiktok_alerts.Slot, consumer: UUID):
    with bridge.lock:
        bridge.authenticate(request)
        bridge.cleanup()
        if not bridge.receiver or bridge.receiver.id != consumer:
            raise HTTPException(403, "obs_receiver")
        return tiktok_alerts.alerts.asset(kind, slot)


@router.post("/v1/obs/alert-test/{kind}", status_code=204)
def test_alert(kind: tiktok_alerts.Kind, language: Literal["es", "en"] = "es"):
    if not bridge.studio_status()["attached"]:
        raise HTTPException(409, "obs_unavailable")
    tiktok_alerts.alerts.enqueue(kind, "LunaPixel", language, "Rosa", 3, test=True)
    return Response(status_code=204)
