"""Experimental, read-only client for the documented TikFinity desktop Event API."""
import asyncio
from collections import deque
from contextlib import asynccontextmanager, suppress
import json
import re
import secrets
import socket
import time

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, Field
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException
import tiktok_alerts

HOST, PORT = "127.0.0.1", 21213
router = APIRouter(prefix="/v1/tiktok")


@asynccontextmanager
async def local_events():
    # Providing a preconnected loopback socket also prevents WebSocket redirects.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as client:
        client.setblocking(False)
        await asyncio.wait_for(asyncio.get_running_loop().sock_connect(client, (HOST, PORT)), timeout=3)
        async with connect(f"ws://{HOST}:{PORT}/", sock=client, proxy=None, open_timeout=3,
                           close_timeout=1, max_size=128 * 1024, max_queue=16, compression=None) as stream:
            yield stream


def identifier(value):
    if type(value) is int and value >= 0:
        value = str(value)
    return value if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", value) else ""


def parse(frame):
    try:
        envelope = json.loads(frame)
    except (ValueError, TypeError, RecursionError):
        return None
    if not isinstance(envelope, dict):
        return None
    kind, data = envelope.get("event"), envelope.get("data")
    if kind not in ("chat", "follow", "gift") or not isinstance(data, dict):
        return None
    user = data.get("user") or {}
    common = data.get("common") or {}
    user = user if isinstance(user, dict) else {}
    common = common if isinstance(common, dict) else {}
    login = identifier(data.get("uniqueId")) or identifier(user.get("uniqueId"))
    if not login:
        return None
    name = data.get("nickname") or user.get("nickname")
    sender = name.strip()[:80] if isinstance(name, str) and name.strip() else login
    room = identifier(data.get("roomId") or common.get("roomId")) or "tikfinity"
    message_id = identifier(data.get("msgId")) or identifier(common.get("msgId"))
    if not message_id and kind != "follow":
        message_id = secrets.token_hex(12)
    now = int(time.time() * 1000)
    timestamp = data.get("createTime") or common.get("createTime")
    sent = int(str(timestamp)) if str(timestamp).isdigit() and len(str(timestamp)) <= 13 else now
    if 0 < sent < 10**11:
        sent *= 1000
    if sent > now + 5000:
        sent = now
    if sent < now - 30_000:
        return None
    return kind, data, user, login, sender, room, message_id, sent


def normalize(frame, language):
    return chat(parse(frame), language)


def chat(event, language):
    if not event or event[0] != "chat":
        return None
    _, data, user, login, sender, room, message_id, sent = event
    text = data.get("comment")
    if not isinstance(text, str) or not text.strip():
        return None
    roles = ["viewer"]
    if data.get("isModerator") is True or user.get("isModerator") is True:
        roles.append("mod")
    if data.get("isSubscriber") is True or user.get("isSubscriber") is True:
        roles.append("subscriber")
    return {"id": f"tiktok:{room}:{message_id}", "source": "tiktok", "platform": "tiktok", "channel": room,
            "user": sender, "login": login, "roles": roles, "text": text[:2000], "date": sent, "language": language,
            "metadata": {"event": "chat"}}


def gift_details(data):
    gift = data.get("gift")
    gift = gift if isinstance(gift, dict) else {}
    gift_type = data.get("giftType", gift.get("giftType"))
    if str(gift_type) == "1" and data.get("repeatEnd") not in (True, 1, "1", "true"):
        return None
    title = data.get("giftName") or gift.get("name")
    count = data.get("repeatCount")
    return (title.strip()[:80] if isinstance(title, str) else "", min(count, 99999) if type(count) is int and count > 0 else 1)


def activity(event, language, title, count):
    kind, _, _, login, sender, room, message_id, sent = event
    metadata = {"event": kind}
    spanish = language == "es"
    if kind == "follow":
        text = "Empezó a seguir al creador" if spanish else "Started following the creator"
    else:
        metadata.update(gift=title, count=count)
        text = f"Envió {title} ×{count}" if spanish else f"Sent {title} ×{count}"
    return {"id": f"tiktok:{room}:{kind}:{message_id or secrets.token_hex(12)}",
            "source": "tiktok", "platform": "tiktok", "channel": room, "user": sender,
            "login": login, "roles": ["viewer"], "text": text, "date": sent, "language": language,
            "metadata": metadata}


class Session:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.task = None
        self.state, self.error = "idle", None
        self.epoch = secrets.token_urlsafe(12)
        self.cursor = 0
        self.events = deque(maxlen=100)
        self.seen = {}

    def status(self, after=None, epoch=None):
        fresh = []
        if after is not None and epoch == self.epoch:
            cutoff = time.time() * 1000 - 30_000
            fresh = [item for index, item in self.events if index > after and item["date"] >= cutoff]
        return {"state": self.state, "error": self.error, "epoch": self.epoch, "cursor": self.cursor, "events": fresh}

    def receive(self, raw, language):
        event = parse(raw)
        if not event:
            return
        kind, data, _, login, sender, room, message_id, _ = event
        message = chat(event, language)
        gift = gift_details(data) if kind == "gift" else ("", 1)
        if (kind == "chat" and message is None) or gift is None:
            return
        key = (kind, room, "id", message_id) if message_id else (kind, room, "login", login.lower())
        now = time.monotonic()
        if key in self.seen:
            expires = self.seen[key]
            if expires is None or expires > now:
                return
            del self.seen[key]
        # Follow frames can lack a message ID. Suppress short replays from the
        # same account/room, but don't discard a refollow for the whole session.
        self.seen[key] = None if message_id else now + 30
        if len(self.seen) > 2000:
            del self.seen[next(iter(self.seen))]
        if message is None:
            title, count = gift
            title = title or ("un regalo" if language == "es" else "a gift")
            message = activity(event, language, title, count)
        self.cursor += 1
        self.events.append((self.cursor, message))
        if kind != "chat":
            tiktok_alerts.alerts.enqueue(kind, sender, language, title, count)

    async def run(self, language):
        delay = 1
        while True:
            try:
                async with local_events() as messages:
                    self.state, self.error = "connected", None
                    async for raw in messages:
                        self.receive(raw, language)
                        delay = 1
            except (OSError, WebSocketException):
                pass
            self.state, self.error = "reconnecting", "tikfinity_unavailable"
            await asyncio.sleep(delay)
            delay = min(delay * 2, 12)

    async def start(self, language):
        async with self.lock:
            if self.task is None:
                self.state, self.error = "connecting", None
                self.task = asyncio.create_task(self.run(language))
            return self.status()

    async def stop(self):
        async with self.lock:
            if self.task is not None:
                self.task.cancel()
                with suppress(asyncio.CancelledError):
                    await self.task
            self.task = None
            self.state, self.error = "idle", None
            self.epoch = secrets.token_urlsafe(12)
            self.cursor = 0
            self.events.clear()
            self.seen.clear()


session = Session()


class Configuration(BaseModel):
    experimental: bool = Field(strict=True)
    language: str = Field(default="es", pattern=r"^[a-z]{2,8}$")


@router.get("/status")
async def status(after: int | None = Query(default=None, ge=0, le=2**53 - 1),
                 epoch: str | None = Query(default=None, max_length=32)):
    return session.status(after, epoch)


@router.post("/session")
async def start(config: Configuration):
    if not config.experimental:
        await session.stop()
        return session.status()
    return await session.start(config.language)


@router.delete("/session", status_code=204)
async def disconnect():
    await session.stop()
    return Response(status_code=204)
