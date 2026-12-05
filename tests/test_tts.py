import io
from pathlib import Path
import sys
import wave
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import streamvox
from voice_apis import local_address
from voice_catalog import SAMPLES


def test_status_does_not_download(tmp_path, monkeypatch):
    monkeypatch.setattr(streamvox, "DATA", tmp_path)
    assert streamvox.status()["installed"] is False
    assert list(tmp_path.iterdir()) == []


def test_invalid_voice_is_rejected_before_inference():
    payload = streamvox.Synthesis(text="Hola", voice="unknown", speed=1)
    with pytest.raises(streamvox.HTTPException) as caught:
        streamvox.synthesize(payload)
    assert caught.value.status_code == 422


def test_synthesis_accepts_a_full_chat_message_with_an_announced_name():
    text = "a" * 60 + ". " + "Hola " * 100
    assert streamvox.Synthesis(text=text, voice="ef_dora", speed=1).text == text


@pytest.mark.parametrize(("text", "sample", "clip"), [
    (SAMPLES["es"], False, None),
    ("Mensaje privado del chat", True, None),
    (SAMPLES["es"], True, uuid4()),
])
def test_cloud_rejects_chat_text_and_obs_before_contacting_provider(text, sample, clip, monkeypatch):
    monkeypatch.setattr(streamvox.voice_apis, "preview_azure", lambda *args: pytest.fail("Unexpected Azure request"))
    payload = streamvox.Synthesis(text=text, voice="es-MX-DaliaNeural", speed=1, engine="azure", sample=sample)
    with pytest.raises(streamvox.HTTPException, match="azure_samples_only") as caught:
        streamvox.synthesize(payload, clip=clip)
    assert caught.value.status_code == 403


def test_cloud_allows_manual_presets_and_skips_cache(monkeypatch):
    calls = []
    def preview(voice, text, speed):
        calls.append((voice, text, speed))
        return b"mock wave"

    monkeypatch.setattr(streamvox.voice_apis, "preview_azure", preview)
    payload = streamvox.Synthesis(text=SAMPLES["es"], voice="es-MX-DaliaNeural", speed=1, engine="azure", sample=True)
    assert streamvox.synthesize(payload).body == b"mock wave"
    assert streamvox.synthesize(payload).body == b"mock wave"
    assert calls == [(payload.voice, payload.text, payload.speed)] * 2


@pytest.mark.parametrize("value", [
    "https://example.com:8880/v1", "http://localhost@example.com:8880/v1",
    "http://localhost:8880/v1?dst=example.com", "http://localhost:4783/v1",
])
def test_api_speech_requires_valid_loopback_address(value):
    with pytest.raises(streamvox.HTTPException, match="voice_api_endpoint"):
        local_address(value)
    assert local_address("http://localhost:8880/v1") == "http://127.0.0.1:8880/v1/audio/speech"


@pytest.mark.parametrize(("voice", "text"), [
    ("ef_dora", "Hola, comunidad. StreamVox habla en español."),
    ("af_bella", "Welcome to the StreamVox studio. Your chat has a voice."),
])
def test_real_wave_in_two_languages(voice, text):
    if not streamvox.installed():
        pytest.skip("Optional model is not installed")
    result = streamvox.synthesize(streamvox.Synthesis(text=text, voice=voice, speed=0.85))
    with wave.open(io.BytesIO(result.body)) as wav:
        assert wav.getnchannels() == 1
        assert wav.getframerate() == 24000
        assert wav.getnframes() > 12000
        assert any(wav.readframes(wav.getnframes()))
