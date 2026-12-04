"""Loopback control for a separately hosted Kick relay."""
from contextlib import suppress
import json
import os
import re
import secrets
from threading import Lock
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/kick")
KEY = re.compile(r"[A-Za-z0-9_-]{32,128}")
CHANNEL = re.compile(r"[a-z0-9_-]{1,25}")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class RelayFailure(Exception):
    def __init__(self, detail, status=502):
        self.detail, self.status = detail, status


def relay_settings():
    address = os.getenv("STREAMVOX_KICK_RELAY_URL", "").rstrip("/")
    access = os.getenv("STREAMVOX_KICK_RELAY_KEY", "")
    try:
        host = urlsplit(address)
        allowed = host.scheme == "https" or (host.scheme == "http" and host.hostname == "127.0.0.1"
                                              and host.port not in {None, 4783, 5173})
        if (allowed and host.hostname and not host.path and not host.query and not host.fragment
                and host.username is None and host.password is None and KEY.fullmatch(access)):
            return address, access
    except ValueError:
        pass
    return "", ""


class KickSession:
    def __init__(self, address, access):
        self.address, self.access = address, access
        self.lock = Lock()
        self.state = "idle"
        self.error = None
        self.language = "es"
        self.token = ""
        self.epoch = ""
        self.cursor = 0
        self.channel = ""
        self.retry_after = 0

    def request(self, path, token, method="GET", timeout=3):
        request = Request(self.address + "/v1/relay/" + path, method=method, headers={
            "Authorization": "Bearer " + token, "Accept": "application/json",
        })
        try:
            with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=timeout) as response:
                if response.status == 204:
                    return None
                data = response.read(512 * 1024 + 1)
                if len(data) > 512 * 1024:
                    raise RelayFailure("kick_relay_response")
                return json.loads(data)
        except HTTPError as error:
            with error:
                detail = {401: "kick_relay_auth", 429: "kick_session_limit", 502: "kick_subscription"}.get(
                    error.code, "kick_relay_unavailable")
            raise RelayFailure(detail, error.code) from None
        except (URLError, OSError):
            raise RelayFailure("kick_relay_unavailable") from None
        except ValueError:
            raise RelayFailure("kick_relay_response") from None

    def open(self):
        result = self.request("session", self.access, "POST", timeout=14)
        try:
            if not KEY.fullmatch(result["token"]) or not CHANNEL.fullmatch(result["channel"]):
                raise ValueError()
            cursor = result["cursor"]
            if not isinstance(cursor, int) or cursor < 0:
                raise ValueError()
        except (KeyError, TypeError, ValueError):
            raise RelayFailure("kick_relay_response") from None
        self.token, self.channel = result["token"], result["channel"]
        self.cursor, self.epoch = cursor, secrets.token_hex(12)
        self.state, self.error = "connected", None

    def connect(self, language):
        if not self.address:
            raise HTTPException(409, "kick_relay_config")
        with self.lock:
            if self.token:
                return
            self.language = language
            try:
                self.open()
            except RelayFailure as error:
                self.state, self.error = "error", error.detail
                raise HTTPException(502, error.detail) from None

    def poll(self, epoch, after):
        # Never occupy a reader while an explicit connection is waiting on Kick.
        if not self.lock.acquire(blocking=False):
            return self.snapshot()
        try:
            if self.state not in {"connected", "reconnecting"} or time.monotonic() < self.retry_after:
                return self.snapshot()
            try:
                if not self.token:
                    self.open()
                cursor = after if epoch == self.epoch and after is not None else self.cursor
                batch = self.request(f"events?after={cursor}", self.token)
                end = batch["cursor"]
                if not isinstance(end, int) or end < cursor or not isinstance(batch["events"], list):
                    raise RelayFailure("kick_relay_response")
                events = [{**event, "language": self.language} for event in batch["events"] if
                          event.get("platform") == "kick" and event.get("channel") == self.channel]
                if len(events) > 50:
                    raise RelayFailure("kick_relay_response")
                self.cursor = max(self.cursor, end)
                self.state = "connected" if batch["subscriptionHealthy"] else "reconnecting"
                self.error = None if batch["subscriptionHealthy"] else "kick_subscription"
                return self.snapshot(events, end)
            except (KeyError, TypeError, AttributeError):
                self.state, self.error = "reconnecting", "kick_relay_response"
            except RelayFailure as error:
                if error.status == 401:
                    self.token = ""
                self.state, self.error = "reconnecting", error.detail
            self.retry_after = time.monotonic() + 4
            return self.snapshot()
        finally:
            self.lock.release()

    def snapshot(self, events=None, cursor=None):
        return {"configured": bool(self.address), "state": self.state, "error": self.error, "channel": self.channel,
                "epoch": self.epoch, "cursor": self.cursor if cursor is None else cursor, "events": events or []}

    def disconnect(self):
        with self.lock:
            token, self.token = self.token, ""
            self.state, self.error = "idle", None
            self.channel, self.epoch, self.cursor, self.retry_after = "", "", 0, 0
        if token:
            with suppress(RelayFailure):
                self.request("session", token, "DELETE")


session = KickSession(*relay_settings())


class Language(BaseModel):
    language: str = Field(default="es", pattern=r"^[a-z]{2,8}$")


@router.get("/status")
def status(epoch: str = Query(default="", max_length=32), after: int | None = Query(default=None, ge=0, le=2**53 - 1)):
    return session.poll(epoch, after)


@router.post("/session")
def connect(payload: Language):
    session.connect(payload.language)
    return session.snapshot()


@router.delete("/session", status_code=204)
def disconnect():
    session.disconnect()
    return Response(status_code=204)
