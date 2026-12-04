"""Local-only Kokoro synthesis and verified model management."""
from contextlib import contextmanager
import hashlib
import io
import os
from pathlib import Path
import sqlite3
import threading
import urllib.request
import wave
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
import obs
import twitch

DATA = Path(os.getenv("STREAMVOX_DATA", Path(__file__).resolve().parents[2] / ".runtime" / "data"))
BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
FILES = {
    "kokoro-v1.0.int8.onnx": (114119327, "ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c"),
    "voices-v1.0.bin": (28214398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
}
VOICES = {"ef_dora": "es", "em_alex": "es", "em_santa": "es", "am_michael": "en-us", "af_bella": "en-us", "bf_emma": "en-gb"}
TOTAL = sum(size for size, _ in FILES.values())
ORIGINS = {"http://127.0.0.1:5173", "http://localhost:5173", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"}
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
obs.bridge.configure_storage(DATA / "obs-link")
app.include_router(obs.router)
app.include_router(twitch.router)
app.add_middleware(CORSMiddleware, allow_origins=list(ORIGINS), allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type", "X-StreamVox"])
lock = threading.Lock()
job = {"downloading": False, "received": 0, "error": None}
engine = None
verified_signature = None


@app.middleware("http")
async def local_boundary(request: Request, call_next):
    host = request.headers.get("host")
    origin = request.headers.get("origin", "")
    callback = request.method == "GET" and request.url.path == "/v1/twitch/callback"
    source = request.url.path in {"/obs", "/obs.js", "/obs.css", "/obs/receiver"} or request.url.path.startswith("/obs/audio/")
    if host != "127.0.0.1:4783" and not (callback and host == "localhost:4783"):
        return JSONResponse({"detail": "local_only"}, 403)
    if source:
        if origin not in {"", "http://127.0.0.1:4783"}:
            return JSONResponse({"detail": "local_only"}, 403)
    elif not callback:
        if origin not in ORIGINS | {""}:
            return JSONResponse({"detail": "local_only"}, 403)
        if request.method != "OPTIONS" and request.headers.get("x-streamvox") != "local":
            return JSONResponse({"detail": "client_required"}, 403)
    if request.method == "POST":
        length = request.headers.get("content-length", "0")
        if request.headers.get("transfer-encoding") or not length.isdecimal() or int(length) > 8192:
            return JSONResponse({"detail": "body_too_large"}, 413)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@contextmanager
def registry():
    DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / "models.sqlite3")
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS models (name TEXT PRIMARY KEY, digest TEXT NOT NULL)")
            yield db
    finally:
        db.close()


def install():
    global verified_signature
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        for name, (size, expected) in FILES.items():
            path = DATA / name
            partial = path.with_suffix(path.suffix + ".part")
            digest = hashlib.sha256()
            length = 0
            with urllib.request.urlopen(BASE + name, timeout=30) as source, partial.open("wb") as output:
                while chunk := source.read(256 * 1024):
                    length += len(chunk)
                    if length > size:
                        raise ValueError("size")
                    digest.update(chunk)
                    output.write(chunk)
                    job["received"] += len(chunk)
            if length != size or digest.hexdigest() != expected:
                raise ValueError("integrity")
        for name in FILES:
            path = DATA / name
            path.with_suffix(path.suffix + ".part").replace(path)
        with registry() as db:
            db.executemany("INSERT OR REPLACE INTO models VALUES (?, ?)", [(name, sha) for name, (_, sha) in FILES.items()])
        verified_signature = signatures()
    except Exception as exc:
        job["error"] = "integrity_failed" if isinstance(exc, ValueError) else "download_failed"
    finally:
        for name in FILES:
            path = DATA / name
            path.with_suffix(path.suffix + ".part").unlink(missing_ok=True)
        job["downloading"] = False
        lock.release()


def signatures():
    try:
        return tuple((file.stat().st_size, file.stat().st_mtime_ns) for file in (DATA / name for name in FILES))
    except FileNotFoundError:
        return None


def installed():
    signature = signatures()
    if signature is None or any(actual != size for (actual, _), (size, _) in zip(signature, FILES.values())):
        return False
    with registry() as db:
        return dict(db.execute("SELECT name, digest FROM models")) == {name: sha for name, (_, sha) in FILES.items()}


@app.get("/v1/status")
def status():
    return {"installed": installed(), "total": TOTAL, **job}


@app.post("/v1/model", status_code=202)
def download():
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    job.update(downloading=True, received=0, error=None)
    threading.Thread(target=install, daemon=True).start()
    return {"started": True}


@app.delete("/v1/model", status_code=204)
def remove():
    global engine, verified_signature
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    try:
        engine = verified_signature = None
        with registry() as db:
            db.execute("DELETE FROM models")
        for name in FILES:
            (DATA / name).unlink(missing_ok=True)
        job.update(received=0, error=None)
    finally:
        lock.release()


class Synthesis(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    voice: str
    speed: float = Field(ge=0.5, le=2)


@app.post("/v1/speech")
def synthesize(payload: Synthesis, clip: UUID | None = None):
    global engine, verified_signature
    if payload.voice not in VOICES or not payload.text.strip():
        raise HTTPException(422, "invalid_voice_or_text")
    if clip and not obs.bridge.studio_status()["attached"]:
        raise HTTPException(409, "obs_unavailable")
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    try:
        if not installed():
            raise HTTPException(409, "model_missing")
        signature = signatures()
        if signature != verified_signature:
            for name, (_, expected) in FILES.items():
                with (DATA / name).open("rb") as file:
                    if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                        raise HTTPException(409, "integrity_failed")
            engine = None
            verified_signature = signature
        if engine is None:
            import onnxruntime as ort
            from inference import StreamVoxKokoro

            options = ort.SessionOptions()
            options.intra_op_num_threads = max(1, min(4, (os.cpu_count() or 2) // 2))
            options.inter_op_num_threads = 1
            session = ort.InferenceSession(str(DATA / next(iter(FILES))), sess_options=options, providers=["CPUExecutionProvider"])
            engine = StreamVoxKokoro.from_session(session, str(DATA / "voices-v1.0.bin"))
        audio, rate = engine.create(payload.text, voice=payload.voice, speed=payload.speed, lang=VOICES[payload.voice])
        if len(audio) == 0:
            raise HTTPException(422, "no_audio")
        pcm = (audio.clip(-1, 1) * 32767).astype("<i2")
        output = io.BytesIO()
        with wave.open(output, "wb") as wav:
            wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            wav.writeframes(pcm.tobytes())
        wav_bytes = output.getvalue()
        if clip:
            obs.bridge.stage(clip, wav_bytes)
            return Response(status_code=204)
        return Response(wav_bytes, media_type="audio/wav")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "synthesis_failed") from exc
    finally:
        lock.release()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=4783, access_log=False, limit_concurrency=16)
