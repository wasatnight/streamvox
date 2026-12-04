"""Optional local Piper models from a pinned upstream catalog."""
from collections import OrderedDict
import hashlib
from importlib.util import find_spec
import io
import json
from pathlib import Path, PurePosixPath
import threading
from urllib.parse import quote
from urllib.request import urlopen
import wave

from fastapi import HTTPException

MANIFEST = json.loads(Path(__file__).with_name("piper-catalog.json").read_text(encoding="utf-8"))
REVISION = MANIFEST["revision"]
MODELS = MANIFEST["voices"]
BASE = "https://huggingface.co/rhasspy/piper-voices"
LICENSES = BASE + "/blob/" + REVISION + "/"


def available():
    return find_spec("piper_tts") is not None


def artifact_hash(file, algorithm, size):
    if algorithm == "git":
        digest = hashlib.sha1(usedforsecurity=False)
        digest.update(f"blob {size}\0".encode())
        while chunk := file.read(512 * 1024):
            digest.update(chunk)
        return digest.hexdigest()
    return hashlib.file_digest(file, "sha256").hexdigest()


class PiperModels:
    def __init__(self, folder):
        self.folder = folder
        self.lock = threading.Lock()
        self.download_lock = threading.Lock()
        self.sessions = OrderedDict()
        self.job = None

    def paths(self, model):
        if model not in MODELS:
            raise HTTPException(404, "voice_unavailable")
        return [(self.folder / model / PurePosixPath(path).name, path, size, algorithm, digest)
                for path, size, algorithm, digest in MODELS[model]["files"]]

    def installed(self, model):
        if model not in MODELS:
            return False
        marker = self.folder / model / ".verified"
        try:
            return marker.read_text(encoding="ascii") == REVISION and all(
                file.stat().st_size == size for file, _, size, _, _ in self.paths(model)
            )
        except (FileNotFoundError, OSError):
            return False

    def catalog(self):
        return [
            {
                "id": key, "name": meta["name"].replace("_", " ").title(), "engine": "piper",
                "language": meta["language"], "locale": meta["locale"], "quality": meta["quality"],
                "license": None, "origin": LICENSES + str(PurePosixPath(meta["files"][0][0]).parent / "MODEL_CARD"),
                "installed": self.installed(key), "commercial": "per-license",
                "bytes": sum(artifact[1] for artifact in meta["files"]), "speakerCount": meta["speakers"],
                "speakers": {value: name for name, value in meta["names"].items()},
            } for key, meta in MODELS.items()
        ]

    def install(self, model):
        files = self.paths(model)
        if not available():
            raise HTTPException(409, "piper_runtime")
        if self.installed(model):
            return {"started": False}
        if not self.download_lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        self.job = {"id": model, "downloading": True, "received": 0, "total": sum(file[2] for file in files), "error": None}
        threading.Thread(target=self._fetch, args=(model, files), daemon=True).start()
        return {"started": True}

    def _fetch(self, model, files):
        try:
            folder = self.folder / model
            folder.mkdir(parents=True, exist_ok=True)
            for file, path, size, algorithm, digest in files:
                partial = file.with_suffix(file.suffix + ".part")
                url = f"{BASE}/resolve/{REVISION}/{quote(path, safe='/')}"
                read = 0
                with urlopen(url, timeout=30) as remote, partial.open("wb") as output:
                    while chunk := remote.read(256 * 1024):
                        read += len(chunk)
                        if read > size:
                            raise ValueError("size")
                        output.write(chunk)
                        self.job["received"] += len(chunk)
                with partial.open("rb") as stream:
                    if read != size or artifact_hash(stream, algorithm, size) != digest:
                        raise ValueError("integrity")
            for file, *_ in files:
                file.with_suffix(file.suffix + ".part").replace(file)
            (folder / ".verified").write_text(REVISION, encoding="ascii")
        except Exception as error:
            self.job["error"] = "integrity_failed" if isinstance(error, ValueError) else "download_failed"
        finally:
            try:
                for file, *_ in files:
                    file.with_suffix(file.suffix + ".part").unlink(missing_ok=True)
            finally:
                self.job["downloading"] = False
                self.download_lock.release()

    def remove(self, model):
        files = self.paths(model)
        if not self.download_lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            with self.lock:
                self.sessions.pop(model, None)
                (self.folder / model / ".verified").unlink(missing_ok=True)
                for file, *_ in files:
                    file.unlink(missing_ok=True)
                if self.job and self.job["id"] == model:
                    self.job = None
        finally:
            self.download_lock.release()

    def synthesize(self, model, text, speed, speaker):
        files = self.paths(model)
        if not available() or not self.installed(model):
            raise HTTPException(409, "piper_runtime" if not available() else "model_missing")
        if speaker < 0 or speaker >= MODELS[model]["speakers"]:
            raise HTTPException(422, "invalid_voice_or_text")
        if not self.lock.acquire(blocking=False):
            raise HTTPException(409, "busy")
        try:
            from piper_tts import PiperVoice, SynthesisConfig

            if not self.installed(model):
                raise HTTPException(409, "model_missing")
            voice = self.sessions.pop(model, None)
            if voice is None:
                for file, _, size, algorithm, digest in files:
                    with file.open("rb") as source:
                        if artifact_hash(source, algorithm, size) != digest:
                            raise HTTPException(409, "integrity_failed")
                voice = PiperVoice.load(next(file for file, *_ in files if file.suffix == ".onnx"))
            self.sessions[model] = voice
            if len(self.sessions) > 2:
                self.sessions.popitem(last=False)
            buffer = io.BytesIO()
            config = SynthesisConfig(speaker_id=speaker, length_scale=1 / speed, normalize_audio=False, sentence_silence=0.08)
            with wave.open(buffer, "wb") as stream:
                voice.synthesize_wav(text, stream, config)
            return buffer.getvalue()
        finally:
            self.lock.release()
