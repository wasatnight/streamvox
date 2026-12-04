import asyncio
import base64
import hashlib
import json
from pathlib import Path
import sys
import time
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from starlette.requests import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
from obs import Bridge, HTTPException, Playback, Receiver
from twitch import Configuration, REDIRECT, SCOPE, Session


def test_pkce_prepares_public_oauth_without_exposing_verifier():
    session = Session()
    url = session.begin(Configuration(clientId="a" * 30))
    query = parse_qs(urlsplit(url).query)
    verifier = session.pending["verifier"]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    assert query["code_challenge"] == [challenge]
    assert query["state"] == [session.pending["state"]]
    assert query["scope"] == [SCOPE]
    assert query["redirect_uri"] == [REDIRECT]
    assert "client_secret" not in query
    assert verifier not in json.dumps(session.status())
    session.pending["expires"] = time.monotonic() - 1
    assert session.status()["error"] == "twitch_expired"


def notification():
    return {
        "metadata": {"message_type": "notification", "message_timestamp": "2026-12-04T04:00:00Z"},
        "payload": {
            "subscription": {"type": "channel.chat.message"},
            "event": {
                "broadcaster_user_id": "12", "broadcaster_user_login": "canal",
                "chatter_user_name": "Ejemplo", "chatter_user_login": "ejemplo",
                "message_id": "msg1",
                "source_message_id": "original",
                "badges": [{"set_id": "moderator"}, {"set_id": "subscriber"}],
                "message": {"text": "Saludos Kappa", "fragments": [
                    {"type": "text", "text": "Saludos "}, {"type": "emote", "text": "Kappa"},
                ]},
            },
        },
    }


def test_eventsub_maps_real_contract_and_deduplicates_shared_chat():
    session = Session()
    session.config = Configuration(clientId="a" * 30)
    session.channel_id = "12"
    rejected = notification()
    rejected["payload"]["event"]["broadcaster_user_id"] = "13"
    session.receive(rejected)
    session.receive(notification())
    session.receive(notification())
    assert session.cursor == 1
    _, item = session.events[0]
    assert item["id"] == "twitch:original"
    assert item["roles"] == ["viewer", "mod", "subscriber"]
    assert item["metadata"]["textWithoutEmotes"] == "Saludos "
    assert item["source"] == "twitch"


def test_eventsub_handover_reads_old_socket_while_replacement_opens():
    class Old:
        def __init__(self):
            self.frames = asyncio.Queue()

        async def recv(self):
            return await self.frames.get()

    async def run():
        session = Session()
        session.config = Configuration(clientId="a" * 30)
        session.channel_id = "12"
        old = Old()
        replacement = object()

        async def open_socket(_url):
            # Yield until the former subscription's pending event was handled.
            async with asyncio.timeout(1):
                while session.cursor == 0:
                    await asyncio.sleep(0)
            return replacement, {"id": "new"}

        session.open_socket = open_socket
        await old.frames.put(json.dumps(notification()))
        assert await session.handover(old, "wss://eventsub.wss.twitch.tv?test=transfer") == (replacement, {"id": "new"})
        assert session.cursor == 1

    asyncio.run(run())


def make_request(token=""):
    return Request({"type": "http", "headers": [(b"authorization", ("Bearer " + token).encode())]})


def test_obs_leases_one_audio_receiver_and_rotates_private_link():
    bridge = Bridge()
    token = bridge.link().split("#")[1]
    first, second = uuid4(), uuid4()
    clip = uuid4()
    with pytest.raises(HTTPException) as missing:
        bridge.stage(clip, b"test")
    assert missing.value.status_code == 409

    request = make_request(token)
    assert bridge.poll(request, Receiver(id=first))["active"] is True
    assert bridge.poll(request, Receiver(id=second))["active"] is False
    bridge.stage(clip, b"test")
    item = Playback(id=clip, route="obs", state="playing", title="Canal", text="Mensaje", source="Twitch", gain=1.5)
    bridge.studio_status(item)
    assert bridge.audio(request, clip, first) == b"test"
    with pytest.raises(HTTPException) as blocked:
        bridge.audio(request, clip, second)
    assert blocked.value.status_code == 403

    bridge.poll(request, Receiver(id=first, clip=clip, state="playing", peak=0.63, wave=[-0.1, 0.2]))
    assert bridge.studio_status()["feedback"]["peak"] == 0.63
    bridge.studio_status(item.model_copy(update={"state": "stopped"}))
    assert bridge.poll(request, Receiver(id=first))["playback"] is None
    assert bridge.link(replace=True).split("#")[1] != token
    with pytest.raises(HTTPException):
        bridge.poll(request, Receiver(id=first))

def test_obs_private_url_survives_restart_and_rotates_on_request(tmp_path):
    path = tmp_path / "obs-link"
    first = Bridge()
    first.configure_storage(path)
    initial_url = first.link()
    restarted = Bridge()
    restarted.configure_storage(path)
    assert restarted.link() == initial_url
    assert restarted.link(replace=True) != initial_url
    latest = Bridge()
    latest.configure_storage(path)
    assert latest.link() == restarted.link()
