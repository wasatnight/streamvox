import asyncio
import io
from pathlib import Path
import sys
from threading import Event
from types import SimpleNamespace
from uuid import uuid4
import wave

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import obs
import streamvox


def audio(value):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as pcm:
        pcm.setparams((1, 2, 24_000, 0, "NONE", "not compressed"))
        pcm.writeframes(int(value).to_bytes(2, "little", signed=True) * 240)
    return buffer.getvalue()


def test_prepared_audio_stays_inactive_and_a_late_stage_preserves_the_playing_clip(monkeypatch):
    monkeypatch.setattr(obs, "bridge", obs.Bridge())
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4783", headers={"X-StreamVox": "local"})
    token = client.post("/v1/obs/link").json()["url"].split("#")[1]
    authorized = {"Authorization": "Bearer " + token}
    receiver = str(uuid4())
    assert client.post("/obs/receiver", json={"id": receiver}, headers=authorized).json()["active"]
    first, obsolete, next_clip = (str(uuid4()) for _ in range(3))

    def stage(clip, data, headers=None):
        return client.post("/v1/obs/stage/" + clip, content=data, headers=headers)

    def publish(clip, state="playing"):
        return client.post("/v1/obs/playback", json={
            "id": clip, "route": "obs", "state": state, "title": "Luna", "text": "Saludos", "source": "Simulador", "gain": 1,
        })

    def get_audio(clip):
        return client.get("/obs/audio/" + clip, params={"consumer": receiver}, headers=authorized)

    assert stage(first, b"not a WAV").status_code == 502
    assert stage(first, audio(10), {"Origin": "https://example.com"}).status_code == 403
    assert stage(first, audio(10)).status_code == 204
    assert publish(first).status_code == 200
    assert stage(obsolete, audio(20)).status_code == 204
    assert stage(next_clip, audio(30)).status_code == 204
    assert get_audio(first).content == audio(10)
    assert get_audio(next_clip).status_code == 404
    assert publish(obsolete).status_code == 409
    assert publish(next_clip).status_code == 200
    assert publish(first, "stopped").status_code == 200
    assert get_audio(next_clip).content == audio(30)


def test_preparation_limit_keeps_other_speculative_requests_out(monkeypatch):
    def synthesize(*_):
        raise AssertionError("Rejected preparation reached the synthesizer")

    monkeypatch.setattr(streamvox, "synthesize", synthesize)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4783", headers={"X-StreamVox": "local"})
    speech = {"text": "Siguiente mensaje", "voice": "ef_dora", "speed": 1, "engine": "kokoro"}
    assert client.post("/v1/speech?prefetch=true", json={**speech, "engine": "azure"}).status_code == 422
    with streamvox.prefetch_lock:
        response = client.post("/v1/speech?prefetch=true", json=speech)
        assert response.status_code == 409 and response.json()["detail"] == "busy"


def test_foreground_voice_waits_for_a_finishing_preparation_of_the_same_engine(monkeypatch):
    started, release, foreground = Event(), Event(), Event()

    def generate(_payload, _clip, _cancel=None, prefetch=False):
        if prefetch:
            started.set()
            assert release.wait(2)
        else:
            foreground.set()

    monkeypatch.setattr(streamvox, "synthesize", generate)

    async def run():
        async def connected():
            return False

        client = SimpleNamespace(is_disconnected=connected)
        payload = streamvox.Synthesis(text="Hola", voice="ef_dora", speed=1)
        prepared = asyncio.create_task(streamvox.synthesize_http(client, payload, prefetch=True))
        try:
            assert await asyncio.to_thread(started.wait, 2)
            requested = asyncio.create_task(streamvox.synthesize_http(client, payload))
            await asyncio.sleep(.12)
            assert not foreground.is_set()
        finally:
            release.set()
        await asyncio.wait_for(asyncio.gather(requested, prepared), 2)
        assert foreground.is_set()

    asyncio.run(run())
