"""Qwen inference in a separate Python runtime. Its protocol is local stdin/stdout."""

import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import sys
import traceback
from urllib.request import Request, urlopen
import wave

MODEL_ID = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
REVISION = "5d83992436eae1d760afd27aff78a71d676296fc"
LANGUAGES = {"es": "Spanish", "en": "English"}
WEIGHTS = (
    ("model.safetensors", 1829344272, "180b3b10eb1c9f1b4db7806d5475bae3071c0243c299d49926bab1da3b6946f6"),
    ("speech_tokenizer/model.safetensors", 682293092, "836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258"),
)
CHUNK_BYTES = 32 * 1024 * 1024


def download_weights(snapshot: Path, cache: Path):
    groups = []
    jobs = []

    def digest(path):
        with path.open("rb") as source:
            return hashlib.file_digest(source, "sha256").hexdigest()

    for index, (name, total, expected) in enumerate(WEIGHTS):
        target = snapshot / name
        if target.is_file() and target.stat().st_size == total and digest(target) == expected:
            continue
        folder = cache / f"weights-{REVISION}-{index}"
        folder.mkdir(parents=True, exist_ok=True)
        url = f"https://huggingface.co/{MODEL_ID}/resolve/{REVISION}/{name}"
        parts = []
        for start in range(0, total, CHUNK_BYTES):
            end = min(total, start + CHUNK_BYTES) - 1
            part = folder / f"{start}.part"
            parts.append(part)
            jobs.append((url, part, start, end, total))
        groups.append((target, parts, expected))

    def fetch(job):
        url, part, start, end, total = job
        size = end - start + 1
        if part.is_file() and part.stat().st_size == size:
            return
        temp = part.with_suffix(".tmp")
        for attempt in range(3):
            try:
                request = Request(url, headers={"Range": f"bytes={start}-{end}"})
                with urlopen(request, timeout=35) as result, temp.open("wb") as file:
                    if result.status != 206 or result.headers.get("Content-Range") != f"bytes {start}-{end}/{total}":
                        raise OSError("Wrong range returned by the model server")
                    left = size
                    while left:
                        data = result.read(min(left, 1024 * 1024))
                        if not data:
                            raise OSError("Model transfer ended early")
                        file.write(data)
                        left -= len(data)
                temp.replace(part)
                return
            except OSError:
                if attempt == 2:
                    raise
            finally:
                temp.unlink(missing_ok=True)

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(fetch, jobs))
    for target, parts, expected in groups:
        target.parent.mkdir(parents=True, exist_ok=True)
        temp = target.with_suffix(".pending")
        try:
            with temp.open("wb") as output:
                for part in parts:
                    with part.open("rb") as source:
                        shutil.copyfileobj(source, output, 1024 * 1024)
            if digest(temp) != expected:
                for part in parts:
                    part.unlink(missing_ok=True)
                raise OSError("Model weights did not match their SHA-256")
            temp.replace(target)
            for part in parts:
                part.unlink()
            parts[0].parent.rmdir()
        finally:
            temp.unlink(missing_ok=True)


def main(cache):
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
    os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "60")
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    # Keep diagnostics from the audio libraries out of the response channel.
    protocol, sys.stdout = sys.stdout, sys.stderr
    import numpy as np
    import torch
    from filelock import FileLock
    from huggingface_hub import snapshot_download
    from qwen_tts import Qwen3TTSModel

    torch.set_num_threads(max(1, min(4, (os.cpu_count() or 2) // 2)))
    torch.set_num_interop_threads(1)
    model = None
    voice_id, prompt = None, None
    for line in sys.stdin:
        try:
            job = json.loads(line)
            prepare = job.get("prepare", False)
            if model is None:
                path = Path(snapshot_download(
                    MODEL_ID, revision=REVISION, cache_dir=cache, local_files_only=not prepare,
                    allow_patterns=["*.json", "*.txt"],
                ))
                if prepare:
                    with FileLock(str(Path(cache) / "weights.lock"), timeout=1800):
                        download_weights(path, Path(cache))
                model = Qwen3TTSModel.from_pretrained(path, device_map="cpu", dtype=torch.float32,
                                                       attn_implementation="sdpa", local_files_only=True,
                                                       use_safetensors=True)
            if prepare:
                reply = {"ready": True}
            else:
                if voice_id != job["id"]:
                    pcm = np.frombuffer(base64.b64decode(job["audio"], validate=True), dtype="<i2")
                    prompt = model.create_voice_clone_prompt(ref_audio=(pcm.astype(np.float32) / 32768, 24_000),
                                                              ref_text=job["transcript"])
                    voice_id = job["id"]
                waves, rate = model.generate_voice_clone(text=job["text"], language=LANGUAGES[job["language"]],
                                                          voice_clone_prompt=prompt)
                audio = waves[0]
                if abs(job["speed"] - 1) > .01:
                    from librosa.effects import time_stretch
                    audio = time_stretch(audio, rate=job["speed"])
                if not audio.size or not np.isfinite(audio).all():
                    raise ValueError("Invalid generated audio")
                pcm = (audio.clip(-.98, .98) * 32767).astype("<i2")
                output = io.BytesIO()
                with wave.open(output, "wb") as wav:
                    wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                    wav.writeframes(pcm.tobytes())
                reply = {"wav": base64.b64encode(output.getvalue()).decode("ascii")}
        except Exception:
            traceback.print_exc()
            reply = {"error": "engine"}
        print(json.dumps(reply), file=protocol, flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
