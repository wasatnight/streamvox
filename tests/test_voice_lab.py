import base64
import asyncio
import io
import json
from pathlib import Path
from queue import SimpleQueue
import sys
from threading import Event
from types import SimpleNamespace
import wave

from fastapi import HTTPException
from fastapi.testclient import TestClient
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import streamvox
from voice_lab import MAX_BODY, RATE, VoiceLab
import voice_lab as voice_lab_module


def test_nvidia_package_reuses_existing_cuda_python_and_never_loads_or_downloads_voice_models(tmp_path, monkeypatch):
    monkeypatch.delenv("STREAMVOX_VOICE_LAB_CUDA_PYTHON", raising=False)
    monkeypatch.delenv("STREAMVOX_VOICE_LAB_CUDA_GRAPHS_PATH", raising=False)
    lab = VoiceLab(tmp_path)
    lab.package_python.parent.mkdir(parents=True)
    lab.package_python.touch()
    monkeypatch.setattr(lab, "_uv", lambda: "uv")
    monkeypatch.setattr(voice_lab_module, "cuda_build", lambda: "cu126")
    runs = []
    def run(command, **_):
        runs.append(command)
        return SimpleNamespace(stdout=json.dumps({"supported": True, "graphs": True}))
    monkeypatch.setattr(voice_lab_module.subprocess, "run", run)
    assert not lab.graphs_installed()
    lab.cuda_install_lock.acquire()
    lab._install_cuda("cu126")
    assert lab.graphs_installed() and lab.device == "cpu" and lab.cuda_error is None
    assert len(runs) == 3 and "torch==2.8.0+cu126" in runs[0] and "--check-cuda" in runs[-1]
    assert not (tmp_path / "model").exists()


def test_explicit_processor_choice_survives_restart_and_missing_runtime_falls_back(tmp_path, monkeypatch):
    monkeypatch.delenv("STREAMVOX_VOICE_LAB_CUDA_PYTHON", raising=False)
    monkeypatch.delenv("STREAMVOX_VOICE_LAB_CUDA_GRAPHS_PATH", raising=False)
    lab = VoiceLab(tmp_path)
    for executable in (lab.python, lab.cuda_python):
        executable.parent.mkdir(parents=True)
        executable.touch()
    lab.ready.touch()
    lab.cuda_ready.touch()
    monkeypatch.setattr(voice_lab_module.subprocess, "run", lambda *_, **__: SimpleNamespace(
        stdout=json.dumps({"supported": True, "graphs": True, "freeMiB": 4900})))
    assert VoiceLab(tmp_path).device == "cpu"
    assert lab.configure_device("cuda-graphs")["device"] == "cuda-graphs"
    assert VoiceLab(tmp_path).device == "cuda-graphs"
    lab.cuda_ready.unlink()
    restarted = VoiceLab(tmp_path)
    assert restarted.device == "cpu"
    assert restarted.device_error == "voice_lab_cuda_graphs_unavailable"
    restarted.configure_device("cpu")
    lab.cuda_ready.touch()
    assert VoiceLab(tmp_path).device == "cpu"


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
    calls = []
    def worker(request, **_):
        calls.append(request)
        return {"wav": base64.b64encode(output.getvalue()).decode("ascii"), "timings": {"generate": 42}}
    monkeypatch.setattr(lab, "_call", worker)
    speech = {"text": "Saludos desde el estudio", "voice": voice["id"], "speed": 1, "engine": "personal"}
    response = client.post("/v1/speech", json=speech)
    assert response.status_code == 200 and response.content.startswith(b"RIFF")
    assert "generate;dur=42.0" in response.headers["Server-Timing"]
    replay = client.post("/v1/speech", json=speech)
    assert "cache;dur=0.0" in replay.headers["Server-Timing"] and len(calls) == 1
    path = next(lab.profiles.glob("*.json"))
    path.write_text(path.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    refreshed = client.post("/v1/speech", json=speech)
    assert "generate;dur=42.0" in refreshed.headers["Server-Timing"] and len(calls) == 2
    assert client.delete("/v1/voice-lab/profiles/" + voice["id"]).status_code == 204
    assert not list(lab.profiles.iterdir())
    assert client.post("/v1/speech", json=speech).status_code == 404


def test_cancel_terminates_the_waiting_worker(tmp_path):
    lab = VoiceLab(tmp_path)
    event = Event()
    writes = io.StringIO()
    killed = []
    process = SimpleNamespace(poll=lambda: None, kill=lambda: killed.append(True),
                              wait=lambda timeout: None, stdin=writes, stdout=io.StringIO())
    writes.flush = event.set
    lab.process = process
    lab.responses = SimpleQueue()
    lab.prompts[("old-voice", 1, 1)] = None
    with pytest.raises(HTTPException) as raised:
        lab._call({"text": "hola"}, cancel=event)
    assert raised.value.status_code == 499
    assert killed == [True] and lab.process is None and not lab.prompts


def test_cancelled_speculative_reply_keeps_the_warm_worker_and_discards_audio(tmp_path, monkeypatch):
    lab = VoiceLab(tmp_path)
    monkeypatch.setattr(lab, "installed", lambda: True)
    from voice_lab import Recording
    profile = lab.save(Recording(name="Prueba", language="es", consent=True, clips=[clip(.2)] * 3))
    event = Event()
    writes = io.StringIO()
    lab.responses = SimpleQueue()
    process = SimpleNamespace(poll=lambda: None, stdin=writes, stdout=io.StringIO())
    lab.process = process

    def finish_response():
        event.set()
        lab.responses.put(json.dumps({"wav": base64.b64encode(b"stale").decode("ascii")}))

    writes.flush = finish_response
    with pytest.raises(HTTPException) as raised:
        lab.synthesize_measured(profile["id"], "Hola", 1, cancel=event, prefetch=True)
    assert raised.value.status_code == 499
    assert lab.process is process and lab.status()["preparedVoices"] == [profile["id"]]
    assert not lab.audio_cache


def test_http_disconnect_signals_personal_synthesis(monkeypatch):
    async def disconnected():
        return True

    def synthesize(_, __, cancel):
        assert cancel.wait(2)
        raise HTTPException(499, "voice_lab_cancelled")

    monkeypatch.setattr(streamvox, "synthesize", synthesize)
    payload = streamvox.Synthesis(text="hola", voice="voice", speed=1, engine="personal")
    with pytest.raises(HTTPException) as raised:
        asyncio.run(streamvox.synthesize_http(SimpleNamespace(is_disconnected=disconnected), payload))
    assert raised.value.status_code == 499


@pytest.mark.parametrize("device", ["cuda", "cuda-graphs"])
def test_cuda_failure_returns_to_cpu_and_next_request_recovers(tmp_path, monkeypatch, device):
    lab = VoiceLab(tmp_path)
    monkeypatch.setattr(lab, "installed", lambda: True)
    from voice_lab import Recording
    voice = lab.save(Recording(name="Prueba", language="es", consent=True, clips=[clip(.2)] * 3))
    lab.device = device

    def worker(request, **_):
        assert "audio" in request
        if lab.device == device:
            raise HTTPException(503, "voice_lab_synthesis")
        return {"wav": base64.b64encode(b"cpu wave").decode("ascii")}

    monkeypatch.setattr(lab, "_call", worker)
    with pytest.raises(HTTPException) as raised:
        lab.synthesize(voice["id"], "hola", 1)
    assert raised.value.detail == "voice_lab_cuda_fallback"
    assert lab.status()["device"] == "cpu"
    assert lab.synthesize(voice["id"], "hola", 1) == b"cpu wave"
