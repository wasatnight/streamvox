from concurrent.futures import ThreadPoolExecutor
import io
import json
from pathlib import Path
import sys
import threading
from uuid import uuid4
import wave

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import elevenlabs_api
import obs
import streamvox
from voice_catalog import SAMPLES


BASE = "/v1/voice-apis/elevenlabs"
VOICE = "free-voice"
KEY = "mock-private-session-key"


@pytest.fixture
def studio(monkeypatch):
    engine = elevenlabs_api.ElevenLabs()
    monkeypatch.setattr(streamvox, "elevenlabs", engine)
    monkeypatch.setattr(obs, "bridge", obs.Bridge())
    provider = {"posts": [], "remaining": 1000, "balance_error": None, "speech_error": None,
                "entered": threading.Event(), "wait": None}

    def call(url, headers, body=None, **options):
        assert url.startswith("https://api.elevenlabs.io/")
        assert headers["xi-api-key"] == KEY
        if url.endswith("/v1/user/subscription"):
            if provider["balance_error"]:
                raise HTTPException(502, provider["balance_error"])
            return json.dumps({"character_count": 1000 - provider["remaining"], "character_limit": 1000}).encode()
        if "/v2/voices?" in url:
            return json.dumps({"voices": [
                {"voice_id": VOICE, "name": "Voz", "category": "premade", "labels": {"language": "es", "use_case": "narración"}},
                {"voice_id": "paid-voice", "name": "Paid", "category": "premade", "available_for_tiers": ["starter"]},
            ]}).encode()
        assert url.endswith(f"/v1/text-to-speech/{VOICE}?output_format=pcm_24000")
        provider["posts"].append(json.loads(body))
        provider["entered"].set()
        if provider["wait"] is not None:
            assert provider["wait"].wait(5)
        if provider["speech_error"]:
            raise HTTPException(503, provider["speech_error"])
        return b"\x10\x01" * 2400

    monkeypatch.setattr(elevenlabs_api, "call", call)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4793", headers={"X-StreamVox": "local"})
    assert client.post(BASE + "/session", json={"key": KEY}).json() == {"configured": True}
    catalog = client.get(BASE + "/catalog").json()["voices"]
    assert len(catalog) == 1 and catalog[0]["liveEligible"] and catalog[0]["style"] == "narración"
    return client, provider, engine


def enable(client, budget=120, length=100, **overrides):
    return client.post(BASE + "/live", json={
        "voice": VOICE, "creditLimit": budget, "maxLength": length, "confirmed": True, **overrides,
    })


def synth(client, auth, message="twitch-1", text="Hola", **overrides):
    return client.post("/v1/speech", json={
        "text": text, "voice": VOICE, "speed": 1, "engine": "elevenlabs",
        "authorization": auth, "messageId": message, **overrides,
    })


def test_live_requires_explicit_consent_balance_and_account_voice(studio):
    client, provider, _ = studio
    assert synth(client, None).json()["detail"] == "elevenlabs_live_consent"
    assert synth(client, str(uuid4())).status_code == 403
    assert enable(client, confirmed=False).status_code == 403
    assert enable(client, voice="paid-voice").status_code == 404
    provider["balance_error"] = "elevenlabs_balance_permission"
    assert enable(client).json()["detail"] == "elevenlabs_balance_permission"
    assert client.get(BASE + "/live").json() == {"active": False, "reason": None}
    provider.update(balance_error=None, remaining=0)
    assert enable(client).json()["detail"] == "elevenlabs_credits"
    assert provider["posts"] == []


def test_budget_and_deduplication_cover_both_audio_outputs(studio):
    client, provider, _ = studio
    session = enable(client, budget=12, length=5).json()
    auth = session["authorization"]
    assert synth(client, auth, text="mucho texto").json()["detail"] == "elevenlabs_live_length"
    assert synth(client, auth, voice="another").status_code == 404
    assert synth(client, auth, text="Hola", sample=True).status_code == 403
    warm = client.post("/v1/speech?prefetch=true", json={"text": "Hola", "voice": VOICE, "speed": 1,
                        "engine": "elevenlabs", "authorization": auth, "messageId": "prefetch"})
    assert warm.status_code == 422
    clip = str(uuid4())
    assert client.post("/v1/speech", params={"clip": clip}, json={
        "voice": VOICE, "engine": "elevenlabs", "speed": 1, "text": "Hola",
        "authorization": auth, "messageId": "twitch-1",
    }).status_code == 409
    assert provider["posts"] == []
    assert synth(client, auth).status_code == 200
    assert synth(client, auth).json()["detail"] == "elevenlabs_live_duplicate"
    raw = synth(client, auth, message="kick-2", text="Ey🙂")
    assert raw.status_code == 200 and raw.headers["content-type"] == "audio/wav"
    with wave.open(io.BytesIO(raw.content)) as audio:
        assert audio.getnframes() == 2400
    token = client.post("/v1/obs/link").json()["url"].split("#")[1]
    receiver, authorization = str(uuid4()), {"Authorization": "Bearer " + token}
    client.post("/obs/receiver", json={"id": receiver}, headers=authorization).raise_for_status()
    assert client.post("/v1/speech", params={"clip": clip}, json={
        "voice": VOICE, "engine": "elevenlabs", "speed": 1, "text": "Hola",
        "authorization": auth, "messageId": "tiktok-3",
    }).status_code == 204
    client.post("/v1/obs/playback", json={"id": clip, "route": "obs", "state": "playing",
                "title": "Chat", "text": "Hola", "source": "TikTok LIVE", "gain": .8}).raise_for_status()
    assert client.get("/obs/audio/" + clip, params={"consumer": receiver}, headers=authorization).content == raw.content
    assert synth(client, auth, message="twitch-4").json()["detail"] == "elevenlabs_live_budget"
    status = client.get(BASE + "/live").json()
    assert status["reservedCredits"] == 12 and status["estimatedUsed"] == 6 and not status["active"]
    assert "authorization" not in status and KEY not in str(status)
    assert [item["text"] for item in provider["posts"]] == ["Hola", "Ey🙂", "Hola"]


def test_concurrent_synthesis_and_failed_request_keep_reservation(studio):
    client, provider, _ = studio
    session = enable(client, budget=7).json()
    auth = session["authorization"]
    provider.update(wait=threading.Event(), speech_error="voice_api_offline")
    with ThreadPoolExecutor(max_workers=1) as workers:
        pending = workers.submit(synth, client, auth)
        try:
            assert provider["entered"].wait(4)
            assert client.get(BASE + "/live").json()["reservedCredits"] == 4
            assert synth(client, auth, message="kick-2").json()["detail"] == "player_busy"
        finally:
            provider["wait"].set()
        assert pending.result().json()["detail"] == "voice_api_offline"
    assert synth(client, auth).json()["detail"] == "voice_api_offline"
    assert len(provider["posts"]) == 1
    provider.update(wait=None, speech_error=None)
    second = enable(client).json()["authorization"]
    assert synth(client, second).json()["detail"] == "elevenlabs_live_duplicate"


def test_stale_balance_disconnect_and_credentials_are_fail_closed(studio, monkeypatch):
    client, provider, engine = studio
    auth = enable(client).json()["authorization"]
    monkeypatch.setattr(elevenlabs_api, "BALANCE_MAX_AGE", 0)
    provider["balance_error"] = "elevenlabs_balance_permission"
    assert synth(client, auth).status_code == 502
    assert client.get(BASE + "/live").json()["reason"] == "elevenlabs_balance_unavailable"
    bad = client.post(BASE + "/session", json={"key": {"secret": KEY}})
    assert bad.status_code == 422 and KEY not in bad.text
    client.post(BASE + "/session", json={"key": ""}).raise_for_status()
    assert not engine.configured and not engine.voices
    assert synth(client, auth).status_code == 409
    assert provider["posts"] == []


def test_previews_respect_budget_until_explicitly_ended(studio):
    client, provider, _ = studio
    session = enable(client, budget=4).json()
    sample = {"voice": VOICE, "engine": "elevenlabs", "speed": 1, "text": SAMPLES["es"], "sample": True}
    assert client.post("/v1/speech", json=sample).json()["detail"] == "elevenlabs_live_budget"
    assert provider["posts"] == []
    client.post(BASE + "/live/stop", json={"authorization": session["authorization"]}).raise_for_status()
    assert client.post("/v1/speech", json=sample).status_code == 200
    assert len(provider["posts"]) == 1


def test_revoke_during_synthesis_discards_audio_without_reissuing(studio):
    client, provider, _ = studio
    auth = enable(client).json()["authorization"]
    provider["wait"] = threading.Event()
    with ThreadPoolExecutor(max_workers=1) as workers:
        pending = workers.submit(synth, client, auth)
        try:
            assert provider["entered"].wait(4)
            client.post(BASE + "/live/stop", json={"authorization": auth}).raise_for_status()
        finally:
            provider["wait"].set()
        assert pending.result().json()["detail"] == "elevenlabs_live_consent"
    assert synth(client, auth).status_code == 403
    assert len(provider["posts"]) == 1
