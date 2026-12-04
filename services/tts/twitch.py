"""Local Twitch OAuth PKCE and EventSub WebSocket ingestion."""
import asyncio
import base64
from collections import deque
from contextlib import suppress
from datetime import datetime
import hashlib
import json
import re
import secrets
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

AUTH = "https://id.twitch.tv/oauth2/"
API = "https://api.twitch.tv/helix/"
REDIRECT = "http://localhost:4783/v1/twitch/callback"
SCOPE = "user:read:chat"
SOCKET = "wss://eventsub.wss.twitch.tv/ws"
router = APIRouter(prefix="/v1/twitch")


def twitch_request(url, *, method="GET", form=None, body=None, headers=None):
    data = None
    headers = dict(headers or {})
    if form is not None:
        data = urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    with urlopen(Request(url, data=data, headers=headers, method=method), timeout=7) as response:
        return json.load(response)


def message_from_notification(frame, channel_id, language):
    meta = frame["metadata"]
    payload = frame["payload"]
    event = payload["event"]
    subscription = payload["subscription"]
    if subscription["type"] != "channel.chat.message" or event["broadcaster_user_id"] != channel_id:
        return None
    badges = {badge["set_id"] for badge in event["badges"]}
    roles = ["viewer"]
    if badges & {"moderator", "broadcaster"}:
        roles.append("mod")
    if badges & {"subscriber", "founder"}:
        roles.append("subscriber")
    fragments = event["message"].get("fragments", [])
    raw = event["message"]["text"]
    without_emotes = "".join(fragment["text"] for fragment in fragments if fragment["type"] != "emote")
    received = datetime.fromisoformat(meta["message_timestamp"].replace("Z", "+00:00")).timestamp()
    # Use the original ID for shared chat copies and a separate cursor for delivery.
    return {
        "id": "twitch:" + (event.get("source_message_id") or event["message_id"]),
        "source": "twitch", "platform": "twitch", "channel": event["broadcaster_user_login"],
        "user": event["chatter_user_name"], "login": event["chatter_user_login"], "roles": roles,
        "text": raw[:2000], "date": int(received * 1000), "language": language,
        "metadata": {"event": "highlight" if event.get("channel_points_custom_reward_id") else "chat",
                     **({"textWithoutEmotes": without_emotes[:2000]} if fragments else {})},
    }


class Configuration(BaseModel):
    clientId: str = Field(pattern=r"^[a-zA-Z0-9]{20,64}$")
    channel: str = Field(default="", pattern=r"^[A-Za-z0-9_]{0,25}$")
    language: str = Field(default="es", pattern=r"^[a-z]{2,8}$")


class Session:
    def __init__(self):
        self.pending = None
        self.task = None
        self.credentials = None
        self.config = None
        self.account = ""
        self.channel = ""
        self.channel_id = ""
        self.state = "idle"
        self.error = None
        self.cursor = 0
        self.epoch = secrets.token_urlsafe(12)
        self.events = deque(maxlen=100)
        self.dedup = {}
        self.lock = asyncio.Lock()

    async def disconnect(self):
        if self.task is not None:
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task
        self.task = self.pending = self.credentials = self.config = None
        self.account = self.channel = self.channel_id = ""
        self.state, self.error = "idle", None
        self.events.clear()
        self.dedup.clear()

    def status(self, after=None, epoch=None):
        if self.pending and self.pending["expires"] <= time.monotonic():
            self.pending = None
            self.state, self.error = "error", "twitch_expired"
        events = []
        if after is not None and epoch == self.epoch:
            cutoff = time.time() * 1000 - 30_000
            events = [item for index, item in self.events if index > after and item["date"] >= cutoff]
        return {"state": self.state, "error": self.error, "account": self.account, "channel": self.channel,
                "cursor": self.cursor, "epoch": self.epoch, "events": events,
                "authorizationUrl": self.pending["url"] if self.pending else None}

    def begin(self, config):
        state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        self.config = config
        self.state = "authorizing"
        url = AUTH + "authorize?" + urlencode({
            "client_id": config.clientId, "redirect_uri": REDIRECT, "response_type": "code", "scope": SCOPE,
            "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
        })
        self.pending = {"state": state, "verifier": verifier, "expires": time.monotonic() + 600, "url": url}
        return url

    async def exchange(self, code, verifier):
        self.credentials = await asyncio.to_thread(twitch_request, AUTH + "token", method="POST", form={
            "client_id": self.config.clientId, "grant_type": "authorization_code", "code": code,
            "redirect_uri": REDIRECT, "code_verifier": verifier,
        })
        await self.identify()
        login = self.config.channel.lower() or self.account
        result = await self.helix("users?" + urlencode({"login": login}))
        if not result["data"]:
            raise RuntimeError("twitch_channel_missing")
        self.channel = result["data"][0]["login"]
        self.channel_id = result["data"][0]["id"]

    async def identify(self):
        payload = await asyncio.to_thread(twitch_request, AUTH + "validate",
                                         headers={"Authorization": "OAuth " + self.credentials["access_token"]})
        if payload["client_id"] != self.config.clientId or SCOPE not in payload.get("scopes", []):
            raise RuntimeError("twitch_scope")
        self.account = payload["login"]
        self.user_id = payload["user_id"]
        self.validate_at = time.monotonic() + min(3500, max(15, int(payload["expires_in"]) - 30))

    async def refresh(self):
        try:
            self.credentials = await asyncio.to_thread(twitch_request, AUTH + "token", method="POST", form={
                "client_id": self.config.clientId, "grant_type": "refresh_token",
                "refresh_token": self.credentials["refresh_token"],
            })
        except HTTPError as error:
            if error.code in {400, 401, 403}:
                raise RuntimeError("twitch_revoked") from None
            raise
        await self.identify()

    async def validate(self):
        if time.monotonic() < self.validate_at:
            return
        try:
            await self.identify()
        except HTTPError as error:
            if error.code != 401:
                raise
            await self.refresh()

    async def helix(self, path, *, body=None, retry=True):
        headers = {"Client-Id": self.config.clientId, "Authorization": "Bearer " + self.credentials["access_token"]}
        try:
            return await asyncio.to_thread(twitch_request, API + path, method="POST" if body else "GET", body=body, headers=headers)
        except HTTPError as error:
            if error.code != 401 or not retry:
                raise
            await self.refresh()
            return await self.helix(path, body=body, retry=False)

    async def open_socket(self, url):
        parsed = urlsplit(url)
        if parsed.scheme != "wss" or parsed.hostname != "eventsub.wss.twitch.tv" or parsed.username or parsed.password or parsed.port not in (None, 443):
            raise ValueError("Invalid EventSub URL")
        socket = await connect(url, open_timeout=9, close_timeout=1, ping_interval=None, max_size=128 * 1024)
        try:
            frame = json.loads(await asyncio.wait_for(socket.recv(), 9))
            if frame["metadata"]["message_type"] != "session_welcome":
                raise ValueError("Missing EventSub welcome")
            return socket, frame["payload"]["session"]
        except BaseException:
            await socket.close()
            raise

    def receive(self, frame):
        item = message_from_notification(frame, self.channel_id, self.config.language)
        if not item or not item["text"].strip():
            return
        now = time.monotonic()
        if item["id"] in self.dedup and now - self.dedup[item["id"]] < 600:
            return
        if len(self.dedup) >= 4096:
            self.dedup.pop(next(iter(self.dedup)))
        self.dedup[item["id"]] = now
        self.cursor += 1
        self.events.append((self.cursor, item))

    async def handover(self, old, url):
        replacement = asyncio.create_task(self.open_socket(url))
        frame_task = None
        try:
            while not replacement.done():
                frame_task = asyncio.create_task(old.recv())
                ready, _ = await asyncio.wait({replacement, frame_task}, return_when=asyncio.FIRST_COMPLETED)
                if frame_task in ready:
                    try:
                        frame = json.loads(frame_task.result())
                        if frame["metadata"]["message_type"] == "notification":
                            self.receive(frame)
                    except WebSocketException:
                        # The replacement can still succeed when the old edge closes.
                        break
                    except (KeyError, ValueError, TypeError):
                        pass
            return await replacement
        finally:
            if frame_task and not frame_task.done():
                frame_task.cancel()
                with suppress(asyncio.CancelledError):
                    await frame_task
            if not replacement.done():
                replacement.cancel()
                with suppress(asyncio.CancelledError):
                    await replacement

    async def listen(self):
        socket, welcome = await self.open_socket(SOCKET)
        try:
            await self.helix("eventsub/subscriptions", body={
                "type": "channel.chat.message", "version": "1",
                "condition": {"broadcaster_user_id": self.channel_id, "user_id": self.user_id},
                "transport": {"method": "websocket", "session_id": welcome["id"]},
            })
            self.state, self.error = "connected", None
            while True:
                await self.validate()
                frame = json.loads(await asyncio.wait_for(socket.recv(), welcome["keepalive_timeout_seconds"] + 3))
                kind = frame["metadata"]["message_type"]
                if kind == "notification":
                    with suppress(KeyError, ValueError, TypeError):
                        self.receive(frame)
                elif kind == "session_reconnect":
                    replacement, welcome = await self.handover(socket, frame["payload"]["session"]["reconnect_url"])
                    old, socket = socket, replacement
                    await old.close()
                elif kind == "revocation":
                    raise RuntimeError("twitch_revoked")
        finally:
            await socket.close()

    async def run(self, code, verifier):
        try:
            await self.exchange(code, verifier)
        except (OSError, ValueError, KeyError, RuntimeError) as error:
            self.credentials = None
            self.state = "error"
            self.error = str(error) if isinstance(error, RuntimeError) else "twitch_auth_failed"
            return
        delay = 1
        while True:
            try:
                await self.listen()
            except RuntimeError as error:
                self.credentials = None
                self.state, self.error = "error", str(error)
                return
            except HTTPError as error:
                if error.code in {400, 401, 403, 404, 409}:
                    self.credentials = None
                    self.state, self.error = "error", "twitch_subscription"
                    return
                self.state, self.error = "reconnecting", "twitch_network"
            except (OSError, ValueError, TypeError, KeyError, WebSocketException):
                if self.state == "connected":
                    delay = 1
                self.state, self.error = "reconnecting", "twitch_network"
            await asyncio.sleep(delay)
            delay = min(delay * 2, 24)


session = Session()


@router.get("/status")
async def status(after: int | None = None, epoch: str | None = None):
    return session.status(after, epoch)


@router.post("/authorize")
async def authorize(config: Configuration):
    async with session.lock:
        await session.disconnect()
        return {"url": session.begin(config)}


@router.delete("/session", status_code=204)
async def disconnect():
    async with session.lock:
        await session.disconnect()


@router.get("/callback")
async def callback(state: str = "", code: str = "", error: str = ""):
    async with session.lock:
        expected = session.pending
        if not expected or expected["expires"] <= time.monotonic() or len(state) != len(expected["state"]) or not secrets.compare_digest(state.encode(), expected["state"].encode()):
            raise HTTPException(400, "twitch_invalid_state")
        session.pending = None
        if error or not code or len(code) > 2048:
            session.state, session.error = "error", "twitch_denied"
        else:
            session.state = "connecting"
            session.task = asyncio.create_task(session.run(code, expected["verifier"]))
    # The browser can close this tab and return to the originating studio.
    return HTMLResponse(
        '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        '<title>StreamVox · Twitch</title><h1>StreamVox</h1><p>Vuelve a la pestaña del estudio para ver el estado de Twitch.</p>'
        '<p>Return to the studio tab to see your Twitch connection status.</p></html>',
        headers={"Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'"},
    )
