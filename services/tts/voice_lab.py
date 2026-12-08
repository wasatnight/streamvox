"""Local microphone profiles and the optional, isolated Qwen voice engine."""

import base64
import binascii
from collections import OrderedDict
from functools import lru_cache
import json
import logging
import os
from pathlib import Path
from queue import Empty, SimpleQueue
import shutil
import subprocess
import sys
from threading import Lock, Thread
from time import monotonic
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field
from voice_lab_cuda_graphs import MIN_EAGER_CUDA_MIB, MIN_FREE_MIB as MIN_CUDA_GRAPHS_MIB, PACKAGE_VERSION

RATE = 24_000
MAX_SECONDS = 9
MAX_BODY = 1_800_000
MAX_VOICES = 8
MAX_PROMPTS = 3
CACHE_LIFETIME = 300
MAX_CACHED_CLIPS = 24
MAX_CACHED_BYTES = 512 * 1024
VoiceDevice = Literal["cpu", "cuda", "cuda-graphs"]
MODEL = "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base"


@lru_cache(maxsize=1)
def cuda_build():
    if os.name != "nt":
        return None
    executable = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvidia-smi.exe"
    if not executable.is_file():
        return None
    try:
        probe = subprocess.run([str(executable), "--query-gpu=driver_version,memory.total,compute_cap",
                                "--format=csv,noheader,nounits"], capture_output=True, text=True,
                               timeout=3, check=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for line in probe.stdout.splitlines():
            driver, memory, capability = [value.strip() for value in line.split(",")]
            if int(memory) >= MIN_CUDA_GRAPHS_MIB:
                if float(capability) >= 10 and tuple(map(int, driver.split("."))) >= (572, 16):
                    return "cu128"
                if 7.5 <= float(capability) < 10 and tuple(map(int, driver.split("."))) >= (560, 76):
                    return "cu126"
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return None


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
        self.package_python = root / "runtime-cuda" / executable
        self.cuda_python = Path(os.getenv("STREAMVOX_VOICE_LAB_CUDA_PYTHON", str(self.package_python)))
        self.cuda_graphs_path = Path(os.getenv("STREAMVOX_VOICE_LAB_CUDA_GRAPHS_PATH", str(root / "cuda-graphs")))
        self.cuda_ready = root / f"cuda-graphs-{PACKAGE_VERSION}.ready"
        self.cuda_install_lock = Lock()
        self.cuda_stage = "idle"
        self.cuda_error = None
        self.ready = root / "qwen-0.1.1.ready"
        self.lock = Lock()
        self.stage = "idle"
        self.error = None
        self.process = None
        self.responses = None
        self.prompts = OrderedDict()
        self.audio_cache = OrderedDict()
        self.device_file = root / "processor"
        self.device = "cpu"
        self.gpu = None
        self.device_error = None
        self._load_preferred_device()

    def _load_preferred_device(self):
        try:
            previous = self.device_file.read_text(encoding="ascii").strip()
        except (OSError, UnicodeError):
            return
        if previous not in {"cuda", "cuda-graphs"} or not self.installed():
            return
        if not self.cuda_python.is_file():
            self.device_error = "voice_lab_cuda_unavailable"
        elif previous == "cuda-graphs" and not self.graphs_installed():
            self.device_error = "voice_lab_cuda_graphs_unavailable"
        else:
            # The worker checks the current driver and VRAM again before making any GPU allocations.
            self.device = previous

    def installed(self):
        return self.ready.is_file() and self.python.is_file()

    def graphs_installed(self):
        return self.cuda_python.is_file() and (self.cuda_graphs_path.is_dir() or self.cuda_ready.is_file())

    def status(self):
        return {"installed": self.installed(), "stage": self.stage, "error": self.error, "phrases": PHRASES,
                "device": self.device, "cudaRuntime": self.cuda_python.is_file(),
                "cudaGraphsRuntime": self.graphs_installed(),
                "cudaPackage": {"available": self.cuda_python == self.package_python and cuda_build() is not None,
                                "stage": self.cuda_stage, "error": self.cuda_error},
                "preparedVoices": list(dict.fromkeys(key[0] for key in self.prompts.copy())),
                "gpu": self.gpu, "deviceError": self.device_error,
                "warm": bool(self.stage == "idle" and self.process and self.process.poll() is None)}

    def configure_device(self, device: VoiceDevice):
        if not self.installed():
            raise HTTPException(409, "voice_lab_model")
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            if device != "cpu" and self.device != device:
                if not self.cuda_python.is_file():
                    raise HTTPException(409, "voice_lab_cuda_unavailable")
                if device == "cuda-graphs" and not self.graphs_installed():
                    raise HTTPException(409, "voice_lab_cuda_graphs_unavailable")
                if self.device != "cpu":
                    self._stop_worker()
                try:
                    result = subprocess.run([str(self.cuda_python), str(Path(__file__).with_name("voice_lab_worker.py")),
                                             "--check-cuda"], capture_output=True, text=True, encoding="utf-8",
                                            timeout=45, check=True, env=self._worker_env(device),
                                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                    self.gpu = json.loads(result.stdout)
                except (OSError, subprocess.SubprocessError, ValueError) as error:
                    raise HTTPException(409, "voice_lab_cuda_unavailable") from error
                if not self.gpu.get("supported"):
                    raise HTTPException(409, "voice_lab_cuda_unavailable")
                if device == "cuda-graphs":
                    if not self.gpu.get("graphs"):
                        raise HTTPException(409, "voice_lab_cuda_graphs_unavailable")
                    if self.gpu["freeMiB"] < MIN_CUDA_GRAPHS_MIB:
                        raise HTTPException(409, "voice_lab_cuda_graphs_memory")
                elif self.gpu["freeMiB"] < MIN_EAGER_CUDA_MIB:
                    raise HTTPException(409, "voice_lab_cuda_memory")
            if self.device != device:
                self._stop_worker()
                self.audio_cache.clear()
                self.device = device
            self.device_error = None
            pending = self.device_file.with_suffix(".pending")
            try:
                pending.write_text(device + "\n", encoding="ascii")
                pending.replace(self.device_file)
            except OSError:
                logger.exception("Could not save the selected Voice Lab processor")
                self.device_error = "voice_lab_device_save"
            return self.status()
        finally:
            self.lock.release()

    def warm(self, voice: UUID | None = None):
        if not self.installed():
            raise HTTPException(409, "voice_lab_model")
        if not self.lock.acquire(blocking=False):
            return self.status()
        self.stage, self.error = "warming", None
        Thread(target=self._warm, args=(voice,), daemon=True).start()
        return self.status()

    def _warm(self, voice=None):
        try:
            request = {"warm": True}
            key = None
            if voice:
                path, key = self._profile_key(voice.hex)
                request.update(self._prompt_request(path, key))
            self._call(request, timeout=180)
            if key:
                self._remember_prompt(key)
        except (OSError, HTTPException, subprocess.SubprocessError):
            if self.device != "cpu" and self.process is None:
                self._restore_cpu()
            else:
                self.error = "voice_lab_synthesis"
        finally:
            self.stage = "idle"
            self.lock.release()

    def _restore_cpu(self):
        self._stop_worker()
        self.audio_cache.clear()
        self.device = "cpu"
        self.device_error = "voice_lab_cuda_fallback"

    def install(self):
        if not self.lock.acquire(blocking=False):
            return self.status()
        if self.installed():
            self.lock.release()
            return self.status()
        self.stage, self.error = "dependencies", None
        Thread(target=self._install, daemon=True).start()
        return self.status()

    def install_cuda(self):
        if self.graphs_installed():
            return self.status()
        build = cuda_build()
        if not build or self.cuda_python != self.package_python:
            raise HTTPException(409, "voice_lab_package_unavailable")
        if not self.cuda_install_lock.acquire(blocking=False):
            return self.status()
        self.cuda_stage, self.cuda_error = "downloading", None
        Thread(target=self._install_cuda, args=(build,), daemon=True).start()
        return self.status()

    def _uv(self):
        bundled = Path(__file__).resolve().parent.parent / "uv.exe"
        return os.environ.get("STREAMVOX_VOICE_LAB_UV") or (str(bundled) if bundled.is_file() else shutil.which("uv"))

    def _install_cuda(self, build):
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            uv = self._uv()
            runtime = self.root / "runtime-cuda"
            if not self.package_python.is_file():
                venv = [uv, "--no-config", "venv", "--allow-existing", "--python", sys.executable] if uv else [sys.executable, "-m", "venv"]
                subprocess.run(venv + [str(runtime)], check=True, timeout=180)
            if uv:
                install = [uv, "--no-config", "pip", "install", "--python", str(self.package_python)]
                index_flag = "--index"
            else:
                install = [str(self.package_python), "-m", "pip", "--isolated", "install"]
                index_flag = "--extra-index-url"
            torch = f"torch==2.8.0+{build}"
            audio = f"torchaudio==2.8.0+{build}"
            subprocess.run(install + [index_flag, f"https://download.pytorch.org/whl/{build}", torch, audio,
                                      "qwen-tts==0.1.1", "transformers==4.57.3"], check=True, timeout=3600)
            subprocess.run(install + ["--no-deps", f"faster-qwen3-tts=={PACKAGE_VERSION}"], check=True, timeout=180)
            self.cuda_stage = "verifying"
            result = subprocess.run([str(self.package_python), str(Path(__file__).with_name("voice_lab_worker.py")),
                                     "--check-cuda"], capture_output=True, text=True, encoding="utf-8", check=True,
                                    timeout=60, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            capabilities = json.loads(result.stdout)
            if not (capabilities.get("supported") and capabilities.get("graphs")):
                raise ValueError("CUDA package verification failed")
            self.cuda_ready.touch()
        except (OSError, subprocess.SubprocessError, ValueError):
            logger.exception("Voice Lab acceleration package installation failed")
            self.cuda_error = "voice_lab_package_failed"
        finally:
            self.cuda_stage = "idle"
            self.cuda_install_lock.release()

    def _install(self):
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            uv = self._uv()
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
        self.prompts.clear()
        if process:
            if process.poll() is None:
                process.kill()
            process.wait(timeout=5)
            process.stdin.close()
            process.stdout.close()

    def _worker_env(self, device):
        if device != "cuda-graphs" or not self.cuda_graphs_path.is_dir():
            return None
        env = os.environ.copy()
        paths = [str(self.cuda_graphs_path)]
        if env.get("PYTHONPATH"):
            paths.append(env["PYTHONPATH"])
        env["PYTHONPATH"] = os.pathsep.join(paths)
        return env

    def _call(self, payload, timeout=120, cancel=None, cancel_grace=0):
        deadline = monotonic() + timeout
        if cancel is not None and cancel.is_set():
            raise HTTPException(499, "voice_lab_cancelled")
        if not self.process or self.process.poll() is not None:
            self._stop_worker()
            self.process = subprocess.Popen(
                [str(self.cuda_python if self.device != "cpu" else self.python), "-u",
                 str(Path(__file__).with_name("voice_lab_worker.py")), str(self.root / "model"), self.device],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
                env=self._worker_env(self.device),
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
        process, responses = self.process, self.responses

        def send():
            try:
                process.stdin.write(json.dumps(payload) + "\n")
                process.stdin.flush()
            except (OSError, ValueError):
                responses.put(None)

        # An importing worker may not read its pipe yet. Keep cancellation independent of the write.
        Thread(target=send, daemon=True).start()
        cancel_deadline = None
        try:
            while True:
                if cancel is not None and cancel.is_set():
                    if cancel_deadline is None:
                        cancel_deadline = min(deadline, monotonic() + cancel_grace)
                    if monotonic() >= cancel_deadline:
                        self._stop_worker()
                        raise HTTPException(499, "voice_lab_cancelled")
                remaining = deadline - monotonic()
                if remaining <= 0:
                    raise Empty()
                try:
                    result = responses.get(timeout=min(remaining, .1) if cancel is not None else remaining)
                    break
                except Empty:
                    if cancel is None:
                        raise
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
            for key in list(self.audio_cache):
                if key[0] == voice.hex:
                    del self.audio_cache[key]
            if any(key[0] == voice.hex for key in self.prompts):
                self._stop_worker()
        finally:
            self.lock.release()

    def synthesize(self, voice: str, text: str, speed: float):
        wav, _ = self.synthesize_measured(voice, text, speed)
        return wav

    def _profile_key(self, voice):
        path = self.profiles / f"{voice}.json"
        try:
            stamp = path.stat()
        except FileNotFoundError as error:
            raise HTTPException(404, "voice_unavailable") from error
        return path, (voice, stamp.st_mtime_ns, stamp.st_size)

    def _prompt_request(self, path, key):
        request = {"id": ":".join(map(str, key))}
        if key not in self.prompts or not self.process or self.process.poll() is not None:
            try:
                profile = json.loads(path.read_text(encoding="utf-8"))
            except FileNotFoundError as error:
                raise HTTPException(404, "voice_unavailable") from error
            request.update(audio=profile["audio"], transcript=" ".join(PHRASES[profile["language"]]), language=profile["language"])
        return request

    def _remember_prompt(self, key):
        self.prompts[key] = None
        self.prompts.move_to_end(key)
        if len(self.prompts) > MAX_PROMPTS:
            self.prompts.popitem(last=False)

    def synthesize_measured(self, voice: str, text: str, speed: float, cancel=None, prefetch=False):
        if not self.installed():
            raise HTTPException(409, "voice_lab_model")
        try:
            voice = UUID(voice).hex
        except ValueError as error:
            raise HTTPException(422, "invalid_voice_or_text") from error
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            if cancel is not None and cancel.is_set():
                raise HTTPException(499, "voice_lab_cancelled")
            path, prompt_key = self._profile_key(voice)
            cache_key = (*prompt_key, text, speed)
            now = monotonic()
            for key, (expiry, _) in list(self.audio_cache.items()):
                if now >= expiry or (key[0] == voice and key[:3] != prompt_key):
                    del self.audio_cache[key]
            cached = self.audio_cache.get(cache_key)
            if cached is not None:
                self.audio_cache.move_to_end(cache_key)
                return cached[1], {"cache": 0}

            request = dict(self._prompt_request(path, prompt_key), text=text, speed=speed)
            try:
                warm = self.process and self.process.poll() is None
                options = {"cancel_grace": 4} if prefetch and warm else {}
                reply = self._call(request, timeout=120 if warm else 180, cancel=cancel, **options)
            except (OSError, HTTPException, subprocess.SubprocessError) as error:
                if self.device == "cpu" or (isinstance(error, HTTPException) and error.status_code == 499):
                    raise
                self._restore_cpu()
                raise HTTPException(503, "voice_lab_cuda_fallback") from error
            self._remember_prompt(prompt_key)
            if cancel is not None and cancel.is_set():
                raise HTTPException(499, "voice_lab_cancelled")
            wav = base64.b64decode(reply["wav"], validate=True)
            if len(wav) <= MAX_CACHED_BYTES:
                self.audio_cache[cache_key] = (monotonic() + CACHE_LIFETIME, wav)
                if len(self.audio_cache) > MAX_CACHED_CLIPS:
                    self.audio_cache.popitem(last=False)
            return wav, reply.get("timings", {})
        finally:
            self.lock.release()
