"""Local microphone profiles and the optional, isolated Qwen voice engine."""

import base64
import binascii
import json
import logging
import os
from pathlib import Path
from queue import Empty, SimpleQueue
import shutil
import subprocess
import sys
from threading import Lock, Thread
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field

RATE = 24_000
MAX_SECONDS = 9
MAX_BODY = 1_800_000
MAX_VOICES = 8
MODEL = "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base"
PHRASES = {
    "es": [
        "Hola, qué gusto que estén aquí. Bienvenidos al directo.",
        "Julia trajo jugo de naranja, pan fresco y queso para todos.",
        "¿Listos para jugar? Respiren hondo. ¡Ya vamos a empezar!",
    ],
    "en": [
        "Hello, I'm glad you're here. Welcome to the stream.",
        "Julie brought fresh bread, orange juice, and cheese for everyone.",
        "Are you ready to play? Take a deep breath. We're about to start!",
    ],
}
logger = logging.getLogger(__name__)


class Recording(BaseModel):
    name: str = Field(min_length=1, max_length=48)
    language: Literal["es", "en"]
    consent: Literal[True]
    clips: list[str] = Field(min_length=3, max_length=3)


def reference_audio(clips: list[str]) -> str:
    import numpy as np

    parts = []
    for index, clip in enumerate(clips, 1):
        try:
            raw = base64.b64decode(clip, validate=True)
            if not RATE * 2 <= len(raw) <= RATE * 2 * MAX_SECONDS or len(raw) % 2:
                raise ValueError()
            audio = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
        except (ValueError, binascii.Error) as error:
            raise HTTPException(422, f"recording_length_{index}") from error
        frame = RATE // 50
        frames = audio[:len(audio) // frame * frame].reshape(-1, frame)
        audible = np.flatnonzero(np.sqrt(np.mean(frames ** 2, axis=1)) >= .012)
        if len(audible) < 42:
            raise HTTPException(422, f"recording_quiet_{index}")
        if np.mean(np.abs(audio) >= .985) > .008:
            raise HTTPException(422, f"recording_clipped_{index}")
        start, end = max(0, (audible[0] - 4) * frame), (audible[-1] + 5) * frame
        parts.append(audio[start:end])
    pause = np.zeros(RATE * 15 // 100, dtype=np.float32)
    joined = np.concatenate((parts[0], pause, parts[1], pause, parts[2]))
    joined *= min(3, .68 / float(np.max(np.abs(joined))))
    return base64.b64encode((joined * 32767).astype("<i2").tobytes()).decode("ascii")


class VoiceLab:
    def __init__(self, root: Path):
        self.root = root
        self.profiles = root / "profiles"
        executable = "Scripts/python.exe" if os.name == "nt" else "bin/python"
        self.python = root / "runtime" / executable
        self.ready = root / "qwen-0.1.1.ready"
        self.lock = Lock()
        self.stage = "idle"
        self.error = None
        self.process = None
        self.responses = None
        self.active_prompt = None

    def installed(self):
        return self.ready.is_file() and self.python.is_file()

    def status(self):
        return {"installed": self.installed(), "stage": self.stage, "error": self.error, "phrases": PHRASES}

    def install(self):
        if not self.lock.acquire(blocking=False):
            return self.status()
        if self.installed():
            self.lock.release()
            return self.status()
        self.stage, self.error = "dependencies", None
        Thread(target=self._install, daemon=True).start()
        return self.status()

    def _install(self):
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            bundled_uv = Path(__file__).resolve().parent.parent / "uv.exe"
            uv = os.environ.get("STREAMVOX_VOICE_LAB_UV") or (str(bundled_uv) if bundled_uv.is_file() else shutil.which("uv"))
            cpu_packages = ["torch==2.8.0+cpu", "torchaudio==2.8.0+cpu"]
            # uv and pip use distinct flags for the official CPU wheel index.
            cpu_index = "https://download.pytorch.org/whl/cpu"
            if uv:
                subprocess.run([uv, "--no-config", "venv", "--allow-existing", "--python", sys.executable,
                                str(self.root / "runtime")], check=True, timeout=180)
                install = [uv, "--no-config", "pip", "install", "--python", str(self.python)]
                index_option = "--index"
            else:
                subprocess.run([sys.executable, "-m", "venv", str(self.root / "runtime")], check=True, timeout=180)
                install = [str(self.python), "-m", "pip", "--isolated", "install"]
                index_option = "--extra-index-url"
            subprocess.run(install + [index_option, cpu_index] + cpu_packages, check=True, timeout=1800)
            subprocess.run(install + ["qwen-tts==0.1.1"], check=True, timeout=1800)
            self.stage = "model"
            self._call({"prepare": True}, timeout=1800)
            self.ready.touch()
        except (OSError, subprocess.SubprocessError, ValueError, HTTPException):
            logger.exception("Voice Lab preparation failed")
            self.error = "voice_lab_setup"
        finally:
            self.stage = "idle"
            self.lock.release()

    def _stop_worker(self):
        process, self.process = self.process, None
        self.active_prompt = None
        if process:
            if process.poll() is None:
                process.kill()
            process.wait(timeout=5)
            process.stdin.close()
            process.stdout.close()

    def _call(self, payload, timeout=120):
        if not self.process or self.process.poll() is not None:
            self._stop_worker()
            self.process = subprocess.Popen(
                [str(self.python), "-u", str(Path(__file__).with_name("voice_lab_worker.py")), str(self.root / "model")],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            source, responses = self.process.stdout, SimpleQueue()
            self.responses = responses

            def read():
                try:
                    for line in source:
                        responses.put(line)
                finally:
                    responses.put(None)

            Thread(target=read, daemon=True).start()
        try:
            self.process.stdin.write(json.dumps(payload) + "\n")
            self.process.stdin.flush()
            result = self.responses.get(timeout=timeout)
            if result is None:
                raise ValueError("voice worker exited")
            response = json.loads(result)
            if "error" in response:
                raise ValueError("voice worker request failed")
            return response
        except (Empty, OSError, ValueError) as error:
            self._stop_worker()
            raise HTTPException(503, "voice_lab_synthesis") from error

    def _profile_files(self):
        return self.profiles.glob("*.json")

    def _voice(self, profile):
        return {
            "id": profile["id"], "name": profile["name"], "engine": "personal",
            "language": profile["language"], "locale": profile["language"],
            "installed": self.installed(), "origin": MODEL, "license": "Apache-2.0",
            "commercial": "per-license",
        }

    def catalog(self):
        voices = []
        for path in self._profile_files():
            try:
                voices.append(self._voice(json.loads(path.read_text(encoding="utf-8"))))
            except (OSError, ValueError, KeyError):
                continue
        return voices

    def save(self, recording: Recording):
        if not self.installed():
            raise HTTPException(409, "voice_lab_model")
        name = recording.name.strip()
        if not name:
            raise HTTPException(422, "voice_lab_name")
        audio = reference_audio(recording.clips)
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            if len(list(self._profile_files())) >= MAX_VOICES:
                raise HTTPException(409, "voice_lab_limit")
            profile = {"id": uuid4().hex, "name": name, "language": recording.language, "audio": audio}
            self.profiles.mkdir(parents=True, exist_ok=True)
            final = self.profiles / f"{profile['id']}.json"
            part = final.with_suffix(".part")
            try:
                part.write_text(json.dumps(profile), encoding="utf-8")
                part.replace(final)
            finally:
                part.unlink(missing_ok=True)
            return self._voice(profile)
        finally:
            self.lock.release()

    def remove(self, voice: UUID):
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            (self.profiles / f"{voice.hex}.json").unlink(missing_ok=True)
            if self.active_prompt == voice.hex:
                self._stop_worker()
        finally:
            self.lock.release()

    def synthesize(self, voice: str, text: str, speed: float):
        if not self.installed():
            raise HTTPException(409, "voice_lab_model")
        try:
            voice = UUID(voice).hex
        except ValueError as error:
            raise HTTPException(422, "invalid_voice_or_text") from error
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            try:
                profile = json.loads((self.profiles / f"{voice}.json").read_text(encoding="utf-8"))
            except FileNotFoundError as error:
                raise HTTPException(404, "voice_unavailable") from error
            request = {"id": voice, "text": text, "speed": speed, "language": profile["language"]}
            if self.active_prompt != voice or not self.process or self.process.poll() is not None:
                request["audio"] = profile["audio"]
                request["transcript"] = " ".join(PHRASES[profile["language"]])
            reply = self._call(request)
            self.active_prompt = voice
            return base64.b64decode(reply["wav"], validate=True)
        finally:
            self.lock.release()
