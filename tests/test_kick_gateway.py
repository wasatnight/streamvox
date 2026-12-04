import base64
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from fastapi.testclient import TestClient
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "gateway"))
sys.path.insert(0, str(ROOT / "services" / "tts"))
import gateway
import kick_api
from kick_relay import KickSession, RelayFailure

ACCESS = "r" * 42


def auth(token=ACCESS):
    return {"Authorization": "Bearer " + token}


class SigningAPI:
    def __init__(self):
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.checks = 0

    def public_key(self, refresh=False):
        return self.key.public_key()

    def ensure_subscription(self, slug, broadcaster_id):
        assert slug == "streamer"
        self.checks += 1
        return 17, {"sub1"}

    def event(self, message="m1", delivery="d1", broadcaster_id=17, age=0):
        date = (datetime.now(timezone.utc) - timedelta(seconds=age)).isoformat()
        body = json.dumps({"message_id": message, "content": "Hola [emote:123:Hello]",
                           "broadcaster": {"user_id": broadcaster_id, "channel_slug": "streamer"},
                           "sender": {"user_id": 30, "username": "Invitado", "channel_slug": "invitado",
                                      "identity": {"badges": [{"type": "moderator"}]}}}).encode()
        signature = self.key.sign(f"{delivery}.{date}.".encode() + body, padding.PKCS1v15(), hashes.SHA256())
        headers = {"Kick-Event-Message-Id": delivery, "Kick-Event-Subscription-Id": "sub1",
                   "Kick-Event-Message-Timestamp": date, "Kick-Event-Signature": base64.b64encode(signature).decode(),
                   "Kick-Event-Type": "chat.message.sent", "Kick-Event-Version": "1"}
        return headers, body


@pytest.fixture
def relay():
    api = SigningAPI()
    with TestClient(gateway.create_app(gateway.Relay(api, "streamer", ACCESS))) as client:
        yield client, api


def test_signed_chat_is_deduplicated_and_scoped_to_its_subscription(relay):
    client, kick = relay
    session = client.post("/v1/relay/session", headers=auth()).json()
    headers, body = kick.event()
    for _ in range(2):
        assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    headers, body = kick.event(delivery="retry")
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    headers, body = kick.event(message="m2", delivery="d2", broadcaster_id=55)
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    headers, body = kick.event(message="m3", delivery="d3")
    headers["Kick-Event-Subscription-Id"] = "different"
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    items = client.get("/v1/relay/events?after=0", headers=auth(session["token"])).json()
    assert items["cursor"] == 1
    assert len(items["events"]) == 1
    assert items["events"][0]["source"] == "kick"
    assert items["events"][0]["roles"] == ["viewer", "mod"]
    assert items["events"][0]["metadata"]["textWithoutEmotes"].strip() == "Hola"


def test_unsigned_changes_and_stale_deliveries_do_not_enter_buffer(relay):
    client, kick = relay
    session = client.post("/v1/relay/session", headers=auth()).json()
    headers, body = kick.event()
    assert client.post("/v1/kick/webhook", headers=headers, content=body + b" ").status_code == 401
    headers, body = kick.event(age=301)
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 401
    headers, _ = kick.event()
    assert client.post("/v1/kick/webhook", headers=headers, content=b" " * 32769).status_code == 413
    assert client.get("/v1/relay/events?after=0", headers=auth(session["token"])).json()["events"] == []


def test_relay_sessions_do_not_replay_history_and_can_be_closed_independently(relay):
    client, kick = relay
    assert client.post("/v1/relay/session").status_code == 401
    assert client.get("/v1/relay/events?after=0", headers=auth()).status_code == 401
    first = client.post("/v1/relay/session", headers=auth()).json()
    headers, body = kick.event()
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    second = client.post("/v1/relay/session", headers=auth()).json()
    assert kick.checks == 1
    assert first["token"] != second["token"]
    assert client.get("/v1/relay/events?after=0", headers=auth(first["token"])).json()["events"]
    assert client.get("/v1/relay/events?after=0", headers=auth(second["token"])).json()["events"] == []
    assert client.delete("/v1/relay/session", headers=auth(first["token"])).status_code == 204
    assert client.get("/v1/relay/events?after=0", headers=auth(first["token"])).status_code == 401
    assert client.get("/v1/relay/events?after=0", headers=auth(second["token"])).status_code == 200


def test_kick_client_uses_official_chat_subscription_contract(monkeypatch):
    calls = []
    def reply(url, **data):
        calls.append((url, data))
        responses = {"oauth/token": {"access_token": "fixture", "expires_in": 3600},
                     "channels?slug=streamer": {"data": [{"slug": "streamer", "broadcaster_user_id": 17}]},
                     "events/subscriptions?broadcaster_user_id=17": {"data": []},
                     "events/subscriptions": {"data": [{"name": "chat.message.sent", "version": 1, "subscription_id": "sub1"}]}}
        return responses[url.split("/public/v1/")[-1] if "/public/v1/" in url else "oauth/token"]
    monkeypatch.setattr(kick_api, "request", reply)
    assert kick_api.KickAPI("app", "fixture").ensure_subscription("streamer") == (17, {"sub1"})
    assert calls[-1][1]["body"] == {
        "broadcaster_user_id": 17, "events": [{"name": "chat.message.sent", "version": 1}], "method": "webhook",
    }


def test_local_connection_recovers_an_expired_relay_session(monkeypatch):
    connection = KickSession("https://relay.example", ACCESS)
    old, new = "a" * 42, "b" * 42
    sessions = iter(({"token": old, "channel": "streamer", "cursor": 6},
                     {"token": new, "channel": "streamer", "cursor": 0}))

    def reply(path, token, method="GET", timeout=3):
        if path == "session":
            return next(sessions)
        if token == old:
            raise RelayFailure("kick_relay_auth", 401)
        assert path == "events?after=0"
        return {"cursor": 2, "subscriptionHealthy": True, "events": [{"platform": "kick", "channel": "streamer", "text": "Hey"}]}

    monkeypatch.setattr(connection, "request", reply)
    connection.connect("en")
    epoch = connection.epoch
    assert connection.poll(epoch, 6)["state"] == "reconnecting"
    connection.retry_after = 0
    status = connection.poll(epoch, 6)
    assert status["state"] == "connected" and status["epoch"] != epoch
    assert status["events"][0]["language"] == "en"


def test_signed_event_passes_from_gateway_to_local_connector(relay, monkeypatch):
    client, kick = relay
    connection = KickSession("https://relay.example", ACCESS)

    def transport(path, token, method="GET", timeout=3):
        result = client.request(method, "/v1/relay/" + path, headers=auth(token))
        assert result.is_success
        return result.json() if result.content else None

    monkeypatch.setattr(connection, "request", transport)
    connection.connect("en")
    first = connection.snapshot()
    headers, body = kick.event()
    assert client.post("/v1/kick/webhook", headers=headers, content=body).status_code == 204
    received = connection.poll(first["epoch"], first["cursor"])
    assert received["events"][0]["language"] == "en"
    assert received["events"][0]["text"] == "Hola [emote:123:Hello]"
    assert connection.poll(received["epoch"], received["cursor"])["events"] == []
    disconnected = connection.token
    connection.disconnect()
    assert client.get("/v1/relay/events?after=0", headers=auth(disconnected)).status_code == 401
