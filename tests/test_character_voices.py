import io
import json
import os
from pathlib import Path
import sys
import wave

from fastapi import HTTPException
from fastapi.testclient import TestClient
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import character_server
import character_voices as characters
import streamvox
import voice_apis


def samples(result):
    with wave.open(io.BytesIO(result), "rb") as wav:
        return wav.getframerate(), np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")


def test_character_presets_map_to_real_voices_and_keep_peaks_below_clipping(monkeypatch):
    monkeypatch.setattr(characters, "espeak_executable", lambda: None)
    voices = characters.catalog(True)
    assert len(voices) == 12
    assert sum(voice["installed"] for voice in voices) == 6
    assert all(base in streamvox.VOICES for base, _ in characters.KOKORO_CHARACTERS.values())
    source = characters.encode_wave(np.sin(np.linspace(0, 25, 2400)), 24000)
    monkeypatch.setattr(streamvox, "kokoro_wave", lambda payload: source)
    durations = []
    for choice in ["goblin-es", "cartoon-es", "horror-es"]:
        result = streamvox.synthesize(streamvox.Synthesis(text="Hola, comunidad.", voice=choice, speed=1, engine="character"))
        rate, signed = samples(result.body)
        assert rate == 24000
        assert 1000 < np.max(np.abs(signed)) <= .70 * 32767
        durations.append(signed.size)
    assert durations[0] < durations[1] < 2400 < durations[2]


@pytest.mark.parametrize("provider", ("qwen", "chatterbox", "voxcpm"))
def test_character_api_verifies_wave_and_preserves_provider_settings(tmp_path, monkeypatch, provider):
    requests = []
    wav = characters.encode_wave(np.full(2400, .2), 24000)

    def send(url, headers, body):
        requests.append((url, json.loads(body)))
        return wav

    monkeypatch.setattr(voice_apis, "call", send)
    apis = voice_apis.VoiceApis(tmp_path / "api.json")
    config = voice_apis.LocalVoice(endpoint="http://localhost:8091/v1", model="demo", voice="default",
                                  name="Duende", locale="es-MX", provider=provider, style="goblin", chat=False)
    registered = apis.save_local(config)
    assert registered["character"] and registered["previewOnly"] and registered["probeMs"] >= 0
    assert apis.catalog()[0]["provider"] == voice_apis.PROVIDERS[provider]
    assert apis.synthesize_local(registered["id"], "¡Vamos!", 1) == wav
    address, body = requests[-1]
    assert address == "http://127.0.0.1:8091/v1/audio/speech"
    assert body["response_format"] == "wav"
    if provider == "qwen":
        assert body["language"] == "Spanish" and body["task_type"] == "VoiceDesign" and "voice" not in body
    elif provider == "chatterbox":
        assert body["language"] == "es" and body["exaggeration"] == .78
    else:
        assert body["input"].startswith("(A playful fictional goblin")
    monkeypatch.setattr(voice_apis, "call", lambda *_: b"invalid audio")
    with pytest.raises(HTTPException, match="voice_api_response"):
        apis.save_local(config.model_copy(update={"style": "horror"}))
    assert len(apis.catalog()) == 1


def test_existing_loopback_voice_can_be_resaved_without_changing_its_id(tmp_path, monkeypatch):
    data = {"endpoint": "http://127.0.0.1:8880/v1/audio/speech",
            "name": "Old voice", "model": "model", "voice": "default", "locale": "es-MX"}
    apis = voice_apis.VoiceApis(tmp_path / "api.json")
    apis.write_local({"old": data})
    monkeypatch.setattr(voice_apis, "call", lambda *_: pytest.fail("Unexpected probe for existing API"))
    assert apis.save_local(voice_apis.LocalVoice(**data))["id"] == "old"


def test_optional_server_returns_a_wav_on_loopback():
    app = character_server.create_app(lambda speech: (np.full(2400, .2), 24000), 8092, "chatterbox")
    with TestClient(app, base_url="http://127.0.0.1:8092") as client:
        payload = {"input": "Hola", "model": "chatterbox", "speed": 2}
        assert client.post("/v1/audio/speech", json=payload, headers={"Origin": "https://example.com"}).status_code == 403
        assert client.post("/v1/audio/speech", json={**payload, "model": "other"}).status_code == 404
        result = client.post("/v1/audio/speech", json=payload)
        assert result.status_code == 200 and samples(result.content)[1].size == 1200


@pytest.mark.skipif(not os.environ.get("STREAMVOX_ESPEAK_PATH"), reason="Optional eSpeak NG executable")
def test_real_espeak_character_variants():
    for key in ("robot-es", "ghost-es", "monster-es", "robot-en"):
        rate, audio = samples(characters.espeak_wave(key, "Hola, comunidad." if key.endswith("-es") else "Hello, everyone.", 1))
        assert rate > 8000 and audio.size > 8000 and audio.any()
