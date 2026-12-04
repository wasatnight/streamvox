"""Signed Kick webhooks and an authenticated, in-memory desktop relay."""
import base64
import binascii
from collections import OrderedDict, deque
from contextlib import asynccontextmanager, suppress
from datetime import datetime
import asyncio
import hmac
import json
import os
import re
import secrets
from threading import Lock
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding
from fastapi import FastAPI, HTTPException, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from kick_api import EVENT, KickAPI, KickUnavailable

SLUG = re.compile(r"[a-z0-9_-]{1,25}")
EVENT_ID = re.compile(r"[a-zA-Z0-9_-]{1,128}")
TOKEN = re.compile(r"[A-Za-z0-9_-]{32,128}")
EMOTE = re.compile(r"\[emote:\d{1,20}:[^\]\r\n]{1,100}\]")
MAX_BODY = 32 * 1024
FRESHNESS = 300
RELAY_TTL = 90
CHAT_TTL = 45


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError()
    return parsed.timestamp()


def normalize(data, slug, broadcaster_id, received):
    try:
        sender, broadcaster = data["sender"], data["broadcaster"]
        if broadcaster["user_id"] != broadcaster_id or broadcaster["channel_slug"].lower() != slug:
            return None
        name, text, identifier = sender["username"], data["content"], data["message_id"]
        if not name.strip() or not text.strip() or not EVENT_ID.fullmatch(identifier):
            return None
        badges = {entry["type"] for entry in (sender.get("identity") or {}).get("badges", [])}
        roles = ["viewer"]
        if badges & {"moderator", "broadcaster"} or sender.get("user_id") == broadcaster_id:
            roles.append("mod")
        if "subscriber" in badges:
            roles.append("subscriber")
        return {"id": "kick:" + identifier, "source": "kick", "platform": "kick", "channel": slug,
                "user": name[:80], "login": (sender.get("channel_slug") or name)[:80], "roles": roles,
                "text": text[:2000], "date": int(timestamp(data["created_at"]) * 1000) if data.get("created_at") else int(received * 1000),
                "metadata": {"event": "chat", "textWithoutEmotes": EMOTE.sub("", text)[:2000]}}
    except (AttributeError, KeyError, OverflowError, TypeError, ValueError):
        return None


class Relay:
    def __init__(self, api, slug, access_key):
        if not SLUG.fullmatch(slug) or not TOKEN.fullmatch(access_key):
            raise ValueError("Set STREAMVOX_KICK_CHANNEL and a URL-safe STREAMVOX_KICK_RELAY_KEY of at least 32 characters.")
        self.api, self.slug, self.access_key = api, slug, access_key
        self.lock, self.subscription_lock = Lock(), Lock()
        self.broadcaster_id = None
        self.subscription_ids = set()
        self.subscription_checked = 0
        self.healthy = False
        self.sequence = 0
        self.sessions = {}
        self.messages = deque(maxlen=400)
        self.seen = OrderedDict()

    def ensure_subscription(self):
        with self.subscription_lock:
            if self.healthy and time.monotonic() - self.subscription_checked < 60:
                return
            self.subscription_checked = time.monotonic()
            try:
                channel, subscriptions = self.api.ensure_subscription(self.slug, self.broadcaster_id)
            except KickUnavailable:
                self.healthy = False
                raise
            with self.lock:
                self.broadcaster_id, self.subscription_ids = channel, subscriptions
                self.healthy = True

    def prune(self, now):
        self.sessions = {token: session for token, session in self.sessions.items() if session[1] > now}
        while self.messages and self.messages[0][1] + CHAT_TTL <= now:
            self.messages.popleft()
        while self.seen and (len(self.seen) > 6000 or next(iter(self.seen.values())) + FRESHNESS <= now):
            self.seen.popitem(last=False)

    def connected(self):
        with self.lock:
            self.prune(time.monotonic())
            return bool(self.sessions)

    def open(self, key):
        if not hmac.compare_digest(key, self.access_key):
            raise HTTPException(401, "kick_relay_auth")
        try:
            self.ensure_subscription()
        except KickUnavailable:
            raise HTTPException(502, "kick_subscription") from None
        with self.lock:
            now = time.monotonic()
            self.prune(now)
            if len(self.sessions) >= 8:
                raise HTTPException(429, "kick_session_limit")
            token = secrets.token_urlsafe(32)
            self.sessions[token] = (self.sequence, now + RELAY_TTL)
            return {"token": token, "channel": self.slug, "cursor": self.sequence}

    def events(self, token, after):
        with self.lock:
            now = time.monotonic()
            self.prune(now)
            if token not in self.sessions:
                raise HTTPException(401, "kick_relay_auth")
            start, _ = self.sessions[token]
            self.sessions[token] = (start, now + RELAY_TTL)
            after = min(self.sequence, max(after, start))
            events = [(sequence, message) for sequence, _, message in self.messages if sequence > after][:50]
            return {"cursor": events[-1][0] if events else self.sequence, "subscriptionHealthy": self.healthy,
                    "events": [message for _, message in events]}

    def close(self, token):
        with self.lock:
            self.sessions.pop(token, None)
            if not self.sessions:
                self.messages.clear()

    def ingest(self, headers, body):
        key, date = headers.get("kick-event-message-id", ""), headers.get("kick-event-message-timestamp", "")
        try:
            if not EVENT_ID.fullmatch(key) or len(date) > 64 or abs(time.time() - timestamp(date)) > FRESHNESS:
                raise ValueError()
            encoded = headers.get("kick-event-signature", "")
            if not 256 <= len(encoded) <= 1536:
                raise ValueError()
            signature = base64.b64decode(encoded, validate=True)
        except (ValueError, OverflowError, binascii.Error):
            raise HTTPException(401, "kick_signature") from None
        signed = key.encode() + b"." + date.encode() + b"." + body
        try:
            try:
                self.api.public_key().verify(signature, signed, padding.PKCS1v15(), hashes.SHA256())
            except InvalidSignature:
                self.api.public_key(refresh=True).verify(signature, signed, padding.PKCS1v15(), hashes.SHA256())
        except InvalidSignature:
            raise HTTPException(401, "kick_signature") from None
        except KickUnavailable:
            raise HTTPException(503, "kick_key_unavailable") from None
        try:
            data = json.loads(body)
        except (ValueError, RecursionError):
            raise HTTPException(422, "kick_payload") from None
        with self.lock:
            now = time.monotonic()
            self.prune(now)
            if not self.sessions or headers.get("kick-event-subscription-id") not in self.subscription_ids:
                return
            message = normalize(data, self.slug, self.broadcaster_id, time.time())
            if message is None or key in self.seen or message["id"] in self.seen:
                return
            self.seen[key] = self.seen[message["id"]] = now
            self.sequence += 1
            self.messages.append((self.sequence, now, message))


def bearer(request):
    label, _, key = request.headers.get("authorization", "").partition(" ")
    if label.lower() != "bearer" or not TOKEN.fullmatch(key):
        raise HTTPException(401, "kick_relay_auth")
    return key


def create_app(relay=None):
    if relay is None:
        app_id, app_secret = os.environ["STREAMVOX_KICK_CLIENT_ID"], os.environ["STREAMVOX_KICK_CLIENT_SECRET"]
        if not app_id or not app_secret:
            raise ValueError("Set the Kick application credentials.")
        relay = Relay(KickAPI(app_id, app_secret), os.environ["STREAMVOX_KICK_CHANNEL"].lower(),
                      os.environ["STREAMVOX_KICK_RELAY_KEY"])

    async def maintain():
        while True:
            await asyncio.sleep(10)
            if relay.connected():
                with suppress(KickUnavailable):
                    await run_in_threadpool(relay.ensure_subscription)

    @asynccontextmanager
    async def lifespan(app):
        task = asyncio.create_task(maintain())
        try:
            yield
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def private_response(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/health", status_code=204)
    def health():
        return Response(status_code=204)

    @app.post("/v1/relay/session", status_code=201)
    def open_session(request: Request):
        return relay.open(bearer(request))

    @app.get("/v1/relay/events")
    def events(request: Request, after: int = Query(ge=0, le=2**53 - 1)):
        return relay.events(bearer(request), after)

    @app.delete("/v1/relay/session", status_code=204)
    def close_session(request: Request):
        relay.close(bearer(request))
        return Response(status_code=204)

    @app.post("/v1/kick/webhook", status_code=204)
    async def webhook(request: Request):
        if request.headers.get("kick-event-type") != EVENT or request.headers.get("kick-event-version") != "1":
            return Response(status_code=204)
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BODY:
                raise HTTPException(413, "kick_body_size")
            body.extend(chunk)
        await run_in_threadpool(relay.ingest, request.headers, bytes(body))
        return Response(status_code=204)

    return app
