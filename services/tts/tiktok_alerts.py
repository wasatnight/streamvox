"""Local TikTok LIVE alert rules, media and bounded delivery to OBS."""

from collections import deque
from pathlib import Path
import json
import re
from threading import RLock
from time import monotonic
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

Kind = Literal["follow", "gift"]
Slot = Literal["video", "audio"]
MEDIA_LIMIT = 24 * 1024 * 1024
FORMATS = {"mp4": "video/mp4", "webm": "video/webm", "wav": "audio/wav", "mp3": "audio/mpeg", "ogg": "audio/ogg"}
SLOTS = {"video": {"mp4", "webm"}, "audio": {"wav", "mp3", "ogg"}}
DEFAULT_TEXT = {
    "follow": ("¡Gracias por seguir, {usuario}!", "Thanks for following, {usuario}!"),
    "gift": ("¡{usuario} envió {regalo} ×{cantidad}!", "{usuario} sent {regalo} ×{cantidad}!"),
}
router = APIRouter(prefix="/v1/tiktok/alerts")


class Rule(BaseModel):
    enabled: bool = False
    text: str = Field(default="", max_length=140)
    seconds: int = Field(default=6, ge=2, le=20)
    volume: int = Field(default=65, ge=0, le=100)


class Alerts:
    def __init__(self, root: Path):
        self.root = root
        self.lock = RLock()
        self.queue = deque(maxlen=24)
        self.active = None

    def rule(self, kind):
        try:
            return Rule.model_validate_json((self.root / (kind + ".json")).read_bytes())
        except (ValueError, OSError):
            return Rule()

    def media(self, kind, slot):
        return next((path for path in self.root.glob(f"{kind}-{slot}.*") if path.suffix[1:] in SLOTS[slot]), None)

    def settings(self, kind):
        with self.lock:
            result = self.rule(kind).model_dump()
            for slot in SLOTS:
                path = self.media(kind, slot)
                result[slot] = path.suffix[1:].upper() if path else None
            return result

    def save(self, kind, rule):
        with self.lock:
            self.root.mkdir(parents=True, exist_ok=True)
            target = self.root / (kind + ".json")
            pending = target.with_suffix(".part")
            pending.write_text(rule.model_dump_json(), encoding="utf-8")
            pending.replace(target)
            return self.settings(kind)

    def put(self, kind, slot, extension, data):
        with self.lock:
            self.root.mkdir(parents=True, exist_ok=True)
            target = self.root / f"{kind}-{slot}.{extension}"
            older = self.media(kind, slot)
            pending = target.with_suffix(".part")
            pending.write_bytes(data)
            pending.replace(target)
            if older and older != target:
                older.unlink(missing_ok=True)
            return self.settings(kind)

    def remove(self, kind, slot):
        with self.lock:
            path = self.media(kind, slot)
            if path:
                path.unlink(missing_ok=True)

    def enqueue(self, kind, user, language, gift="", count=1, *, test=False):
        with self.lock:
            rule = self.rule(kind)
            if not (rule.enabled or test):
                return
            values = {"usuario": user, "regalo": gift, "cantidad": str(count)}
            template = rule.text.strip() or DEFAULT_TEXT[kind][0 if language == "es" else 1]
            message = re.sub(r"\{(usuario|regalo|cantidad)\}", lambda match: values[match[1]], template)
            self.queue.append((monotonic() + 60, {
                "id": str(uuid4()), "kind": kind, "text": message, "seconds": rule.seconds, "volume": rule.volume,
                "video": bool(self.media(kind, "video")), "audio": bool(self.media(kind, "audio")),
            }))

    def poll(self, acknowledged):
        with self.lock:
            now = monotonic()
            if self.active and (acknowledged == self.active[1]["id"] or self.active[0] <= now):
                self.active = None
            if self.active is None:
                while self.queue:
                    expires, alert = self.queue.popleft()
                    if expires > now:
                        self.active = (now + alert["seconds"] + 12, alert)
                        break
            return self.active[1] if self.active else None

    def asset(self, kind, slot):
        with self.lock:
            path = self.media(kind, slot)
            if path is None:
                raise HTTPException(404, "alert_asset_missing")
            return FileResponse(path, media_type=FORMATS[path.suffix[1:]], headers={"X-Content-Type-Options": "nosniff"})


def media_format(data):
    if data[4:8] == b"ftyp":
        return "mp4"
    if data.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in data[:128]:
        return "webm"
    if data.startswith(b"RIFF") and data[8:12] == b"WAVE":
        return "wav"
    if data.startswith(b"ID3") or (len(data) >= 4 and data[0] == 255 and data[1] & 0xe0 == 0xe0):
        return "mp3"
    if data.startswith(b"OggS"):
        return "ogg"
    return ""


def configure(root):
    global alerts
    alerts = Alerts(root)


@router.get("")
def settings():
    return {kind: alerts.settings(kind) for kind in DEFAULT_TEXT}


@router.post("/{kind}")
def save(kind: Kind, rule: Rule):
    return alerts.save(kind, rule)


@router.post("/{kind}/media/{slot}")
async def upload(kind: Kind, slot: Slot, request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MEDIA_LIMIT:
            raise HTTPException(413, "alert_asset_size")
    extension = media_format(data)
    if extension not in SLOTS[slot]:
        raise HTTPException(422, "alert_asset_format")
    return await run_in_threadpool(alerts.put, kind, slot, extension, data)


@router.get("/{kind}/media/{slot}")
def download(kind: Kind, slot: Slot):
    return alerts.asset(kind, slot)


@router.delete("/{kind}/media/{slot}", status_code=204)
def delete(kind: Kind, slot: Slot):
    alerts.remove(kind, slot)
    return Response(status_code=204)
