import base64
import io
from pathlib import Path
import sys
import wave

from fastapi.testclient import TestClient
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import streamvox
from voice_lab import MAX_BODY, RATE, VoiceLab


def clip(level):
    times = np.arange(RATE * 2) / RATE
    pcm = (np.sin(times * 440 * 2 * np.pi) * level * 32767).astype("<i2")
    return base64.b64encode(pcm.tobytes()).decode("ascii")


def test_personal_voice_requires_consent_and_clean_clips_then_enters_catalog(tmp_path, monkeypatch):
    lab = VoiceLab(tmp_path / "lab")
    monkeypatch.setattr(streamvox, "voice_lab", lab)
    monkeypatch.setattr(lab, "installed", lambda: True)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4783", headers={"X-StreamVox": "local"})
    body = {"name": "Mi voz de prueba", "language": "es", "consent": True, "clips": [clip(.3)] * 3}
    assert client.post("/v1/voice-lab/profiles", json={**body, "consent": False}).status_code == 422
    quiet = client.post("/v1/voice-lab/profiles", json={**body, "clips": [clip(.3), clip(.002), clip(.3)]})
    assert quiet.status_code == 422 and quiet.json()["detail"] == "recording_quiet_2"
    loud = client.post("/v1/voice-lab/profiles", json={**body, "clips": [clip(1), clip(.3), clip(.3)]})
    assert loud.status_code == 422 and loud.json()["detail"] == "recording_clipped_1"
    assert client.post("/v1/voice-lab/profiles", content=b"x" * (MAX_BODY + 1)).status_code == 413
    assert client.post("/v1/speech", content=b"x" * 8193).status_code == 413
    assert client.post("/v1/voice-lab/profiles", json=body, headers={"Origin": "https://example.com"}).status_code == 403
    saved = client.post("/v1/voice-lab/profiles", json=body)
    assert saved.status_code == 201
    voice = saved.json()
    assert voice["engine"] == "personal" and voice["language"] == "es"
    assert voice in client.get("/v1/voice-catalog").json()
    assert all(key not in voice for key in ("audio", "clips", "transcript"))

    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes(b"\0" * 480)
    monkeypatch.setattr(lab, "_call", lambda _: {"wav": base64.b64encode(output.getvalue()).decode("ascii")})
    speech = {"text": "Saludos desde el estudio", "voice": voice["id"], "speed": 1, "engine": "personal"}
    response = client.post("/v1/speech", json=speech)
    assert response.status_code == 200 and response.content.startswith(b"RIFF")
    assert client.delete("/v1/voice-lab/profiles/" + voice["id"]).status_code == 204
    assert not list(lab.profiles.iterdir())
    assert client.post("/v1/speech", json=speech).status_code == 404
