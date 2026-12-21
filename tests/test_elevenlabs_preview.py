"""The provider boundary is simulated. OBS attachment and clip delivery are real."""
import io
import json
from pathlib import Path
import sys
from urllib.error import HTTPError
from uuid import uuid4
import wave

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import elevenlabs_api
import obs
import streamvox
import voice_apis
from voice_catalog import SAMPLES


def test_manual_workspace_catalog_and_both_audio_outputs(monkeypatch):
    provider = elevenlabs_api.ElevenLabs()
    monkeypatch.setattr(streamvox, "elevenlabs", provider)
    monkeypatch.setattr(obs, "bridge", obs.Bridge())
    calls = []

    def fake_call(url, headers, body=None, maximum=None, error_detail=None):
        assert url.startswith("https://api.elevenlabs.io/")
        assert headers["xi-api-key"] == "test-session-key"
        payload = json.loads(body) if body else None
        calls.append((url, payload))
        if url.endswith("/v1/user/subscription"):
            return b'{"character_count":220,"character_limit":10000,"open_invoices":[{"amount_due_cents":0}],"email":"account@example.com"}'
        if "/v2/voices?" in url:
            if "next_page_token=next" in url:
                assert "language=es" in url and "use_cases=characters_animation" in url
                return b'{"voices":[{"voice_id":"last-preset","name":"Ultima","category":"premade","available_for_tiers":[]}],"has_more":false}'
            return json.dumps({"voices": [
                {"voice_id": "free-preset", "name": "Luna", "category": "premade", "labels": {"language": "es"}},
                {"voice_id": "designed", "name": "Duende", "category": "generated", "available_for_tiers": ["free", "starter"]},
                {"voice_id": "paid-preset", "name": "De pago", "category": "premade", "available_for_tiers": ["starter"]},
                {"voice_id": "library-voice", "name": "Comunidad", "category": "professional",
                 "available_for_tiers": ["free"], "sharing": {"original_voice_id": "original", "free_users_allowed": True}},
                {"voice_id": "library-copy", "name": "Importada", "category": "generated",
                 "sharing": {"original_voice_id": "another"}},
                {"voice_id": "unknown-voice", "name": "Sin datos"},
            ], "has_more": True, "next_page_token": "next"}).encode()
        assert "/text-to-speech/free-preset?output_format=pcm_24000" in url
        assert payload["model_id"] == "eleven_flash_v2_5" and payload["text"] == SAMPLES["es"]
        return b"\x10\x01" * 2400

    monkeypatch.setattr(elevenlabs_api, "call", fake_call)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4793", headers={"X-StreamVox": "local"})
    base = "/v1/voice-apis/elevenlabs"
    assert client.get(base + "/catalog").status_code == 409
    assert client.get(base + "/credits").status_code == 409
    assert client.post(base + "/session", json={"key": "test-session-key"}).json() == {"configured": True}
    assert client.get(base + "/credits").json() == {"remaining": 9780, "limit": 10000}
    catalog = client.get(base + "/catalog").json()
    assert catalog["cursor"] == "next" and catalog["hasMore"]
    assert {voice["id"] for voice in catalog["voices"]} == {"free-preset", "designed"}
    assert all(voice["previewOnly"] and voice["access"] == "free" for voice in catalog["voices"])
    spanish = next(voice for voice in catalog["voices"] if voice["id"] == "free-preset")
    assert spanish["sampleText"] == SAMPLES["es"]
    assert spanish["estimatedCredits"] == len(SAMPLES["es"]) / 2
    second = client.get(base + "/catalog", params={"language": "es", "category": "characters_animation", "cursor": catalog["cursor"]}).json()
    assert [voice["id"] for voice in second["voices"]] == ["last-preset"]
    assert not second["hasMore"] and second["cursor"] is None
    assert client.post(base + "/add", json={"owner": "owner", "voice": "library-voice"}).status_code == 404
    assert all(item["engine"] != "elevenlabs" for item in client.get("/v1/voice-catalog").json())

    speech = {"text": SAMPLES["es"], "voice": "free-preset", "speed": 1, "engine": "elevenlabs", "sample": True}
    before = len(calls)
    for blocked in ("library-voice", "library-copy", "paid-preset", "unknown-voice"):
        assert client.post("/v1/speech", json={**speech, "voice": blocked}).status_code == 404
    assert client.post("/v1/speech", json={**speech, "sample": False}).status_code == 403
    assert client.post("/v1/speech", json={**speech, "text": "Chat text"}).status_code == 403
    assert client.post("/v1/speech?prefetch=true", json=speech).status_code == 422
    assert client.post("/v1/speech", params={"clip": str(uuid4())}, json=speech).status_code == 409
    assert len(calls) == before

    desktop = client.post("/v1/speech", json=speech)
    assert desktop.status_code == 200 and desktop.headers["Content-Type"] == "audio/wav"
    with wave.open(io.BytesIO(desktop.content)) as audio:
        assert (audio.getframerate(), audio.getnframes()) == (24000, 2400)
        assert audio.readframes(1) == b"\x10\x01"

    token = client.post("/v1/obs/link").json()["url"].split("#")[1]
    authorize = {"Authorization": "Bearer " + token}
    receiver, clip = str(uuid4()), str(uuid4())
    assert client.post("/obs/receiver", json={"id": receiver}, headers=authorize).json()["active"]
    assert client.post("/v1/speech", params={"clip": clip}, json=speech).status_code == 204
    assert client.post("/v1/obs/playback", json={"id": clip, "route": "obs", "state": "playing",
                                                "title": "Robot", "text": SAMPLES["es"], "source": "", "gain": .8}).status_code == 200
    assert client.get("/obs/audio/" + clip, params={"consumer": receiver}, headers=authorize).content == desktop.content
    assert len(calls) == before + 2
    assert client.post(base + "/session", json={"key": ""}).json() == {"configured": False}
    assert client.post("/v1/speech", json=speech).status_code == 409



@pytest.mark.parametrize(("status", "detail", "expected"), [
    (401, {"status": "missing_permissions"}, "elevenlabs_tts_permission"),
    (400, {"status": "quota_exceeded"}, "elevenlabs_credits"),
    (402, None, "elevenlabs_credits"),
    (403, {"code": "subscription_required"}, "elevenlabs_plan"),
    (404, {"code": "voice_not_found"}, "elevenlabs_voice_unavailable"),
    (400, {"code": "invalid_output_format"}, "elevenlabs_audio_format"),
    (422, {"code": "unknown"}, "elevenlabs_http_422"),
])
def test_elevenlabs_rejection_preserves_reason_without_private_message(monkeypatch, status, detail, expected):
    provider = elevenlabs_api.ElevenLabs()
    provider.configure("mock-key")
    provider.voices["test-voice"] = {"id": "test-voice"}
    monkeypatch.setattr(streamvox, "elevenlabs", provider)

    def reject(request, timeout):
        assert request.get_header("Accept") is None
        body = json.dumps({"detail": {**(detail or {}), "message": "a private provider detail"}})
        raise HTTPError(request.full_url, status, "rejected", {}, io.BytesIO(body.encode()))

    monkeypatch.setattr(voice_apis.http, "open", reject)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4793", headers={"X-StreamVox": "local"})
    response = client.post("/v1/speech", json={"text": SAMPLES["es"], "voice": "test-voice",
                                               "speed": 1, "engine": "elevenlabs", "sample": True})
    assert response.status_code == 502
    assert response.json() == {"detail": expected}


def test_credit_lookup_uses_its_own_permission(monkeypatch):
    provider = elevenlabs_api.ElevenLabs()
    provider.configure("mock-key")
    monkeypatch.setattr(streamvox, "elevenlabs", provider)

    def reject(request, timeout):
        assert request.full_url == "https://api.elevenlabs.io/v1/user/subscription"
        assert request.get_method() == "GET"
        raise HTTPError(request.full_url, 401, "rejected", {},
                        io.BytesIO(b'{"detail":{"status":"missing_permissions"}}'))

    monkeypatch.setattr(voice_apis.http, "open", reject)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4793", headers={"X-StreamVox": "local"})
    response = client.get("/v1/voice-apis/elevenlabs/credits")
    assert response.status_code == 502
    assert response.json() == {"detail": "elevenlabs_balance_permission"}
