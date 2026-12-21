"""StreamVox local voice service and manual cloud previews."""
import asyncio
from collections import OrderedDict
from contextlib import contextmanager
import hashlib
import hmac
import io
import os
from pathlib import Path
from typing import Literal
import sqlite3
import threading
from time import perf_counter
import urllib.request
import wave
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
import kick_relay
import character_voices
import desktop_instance
import obs
import tikfinity
import tiktok_alerts
import twitch
from piper_models import PiperModels, available as piper_available
from voice_apis import LocalVoice, VoiceApis
from voice_catalog import SAMPLE_TEXTS, VOICES, kokoro_voices
from voice_lab import MAX_BODY as VOICE_LAB_BODY, Recording, VoiceDevice, VoiceLab

DATA = Path(os.getenv("STREAMVOX_DATA", Path(__file__).resolve().parents[2] / ".runtime" / "data"))
BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
FILES = {
    "kokoro-v1.0.int8.onnx": (114119327, "ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c"),
    "voices-v1.0.bin": (28214398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
}
FAST_MODEL = "kokoro-v1.0.onnx"
FAST_SIZE = 325505369
FAST_DIGEST = "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a"
piper = PiperModels(DATA / "piper")
voice_apis = VoiceApis(DATA / "tts-apis.json")
voice_lab = VoiceLab(DATA.parent / "voice-lab")
TOTAL = sum(size for size, _ in FILES.values())
ORIGINS = {"http://127.0.0.1:5173", "http://localhost:5173", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"}
DESKTOP_WEB = os.getenv("STREAMVOX_WEB_DIST")
DESKTOP_SESSION = os.getenv("STREAMVOX_DESKTOP_SESSION", "")
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
obs.bridge.configure_storage(DATA / "obs-link")
tiktok_alerts.configure(DATA / "tiktok-alerts")
app.include_router(obs.router)
app.include_router(twitch.router)
app.include_router(kick_relay.router)
app.include_router(tikfinity.router)
app.include_router(tiktok_alerts.router)
app.include_router(desktop_instance.router)
if DESKTOP_WEB:
    ORIGINS = {"http://127.0.0.1:4783"}
    app.mount("/app", StaticFiles(directory=DESKTOP_WEB, html=True))
app.add_middleware(CORSMiddleware, allow_origins=list(ORIGINS), allow_methods=["GET", "POST", "DELETE"],
                   allow_headers=["Content-Type", "X-StreamVox"], expose_headers=["Server-Timing"])
lock = threading.Lock()
job = {"downloading": False, "received": 0, "error": None}
engine = None
verified_signature = None
fast_check = None
fast_job = {"downloading": False, "received": 0, "total": FAST_SIZE, "error": None}
fast_download = threading.Lock()
sample_cache = OrderedDict()
sample_lock = threading.Lock()
prefetch_lock = threading.Lock()
prefetch_engine = None


@app.middleware("http")
async def local_boundary(request: Request, call_next):
    host = request.headers.get("host")
    origin = request.headers.get("origin", "")
    callback = request.method == "GET" and request.url.path == "/v1/twitch/callback"
    source = request.url.path in {"/obs", "/obs.js", "/obs.css", "/obs/receiver"} or request.url.path.startswith(("/obs/audio/", "/obs/platforms/", "/obs/alert-media/"))
    studio_page = DESKTOP_WEB and request.method in {"GET", "HEAD"} and request.url.path.startswith("/app/")
    if host != "127.0.0.1:4783" and not (callback and host == "localhost:4783"):
        return JSONResponse({"detail": "local_only"}, 403)
    if source or studio_page:
        if origin not in {"", "http://127.0.0.1:4783"}:
            return JSONResponse({"detail": "local_only"}, 403)
    elif not callback:
        if origin not in ORIGINS | {""}:
            return JSONResponse({"detail": "local_only"}, 403)
        if request.method != "OPTIONS" and request.headers.get("x-streamvox") != "local":
            return JSONResponse({"detail": "client_required"}, 403)
    if request.method == "POST":
        length = request.headers.get("content-length", "0")
        if request.url.path == "/v1/voice-lab/profiles":
            limit = VOICE_LAB_BODY
        elif request.url.path.startswith("/v1/obs/stage/"):
            limit = obs.CLIP_LIMIT
        elif request.url.path in {f"/v1/tiktok/alerts/{kind}/media/{slot}" for kind in tiktok_alerts.DEFAULT_TEXT for slot in tiktok_alerts.SLOTS}:
            limit = tiktok_alerts.MEDIA_LIMIT
        else:
            limit = 8192
        if request.headers.get("transfer-encoding") or not length.isdecimal() or int(length) > limit:
            return JSONResponse({"detail": "body_too_large"}, 413)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    if studio_page:
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; frame-src 'none'"
        )
        response.headers["Permissions-Policy"] = "microphone=(self), camera=()"
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/v1/desktop/ready", status_code=204)
def desktop_ready(request: Request):
    supplied = request.headers.get("x-streamvox-desktop", "").encode("utf-8")
    if not DESKTOP_SESSION or not hmac.compare_digest(supplied, DESKTOP_SESSION.encode("utf-8")):
        raise HTTPException(404)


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
    return {"installed": installed(), "total": TOTAL, **job,
            "fast": {**fast_job, "installed": fast_signature() is not None},
            "piperAvailable": piper_available(), "piperJob": piper.job,
            "azureConfigured": voice_apis.azure_settings() is not None}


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
        if fast_download.locked():
            raise HTTPException(409, "busy")
        engine = verified_signature = None
        (DATA / FAST_MODEL).unlink(missing_ok=True)
        with registry() as db:
            db.execute("DELETE FROM models")
        for name in FILES:
            (DATA / name).unlink(missing_ok=True)
        job.update(received=0, error=None)
        fast_job.update(received=0, error=None)
    finally:
        lock.release()


@app.get("/v1/voice-catalog")
def catalog():
    kokoro_ready = installed()
    return (kokoro_voices(kokoro_ready) + piper.catalog() + voice_apis.catalog()
            + voice_lab.catalog() + character_voices.catalog(kokoro_ready))


@app.get("/v1/voice-lab/status")
def voice_lab_status():
    return voice_lab.status()


@app.post("/v1/voice-lab/model", status_code=202)
def voice_lab_setup():
    return voice_lab.install()


@app.post("/v1/voice-lab/acceleration", status_code=202)
def install_voice_lab_acceleration():
    return voice_lab.install_cuda()


class VoiceLabDevice(BaseModel):
    device: VoiceDevice


@app.post("/v1/voice-lab/device")
def voice_lab_device(config: VoiceLabDevice):
    return voice_lab.configure_device(config.device)


class VoiceLabWarm(BaseModel):
    voice: UUID | None = None


@app.post("/v1/voice-lab/warm", status_code=202)
def voice_lab_warm(config: VoiceLabWarm | None = None):
    return voice_lab.warm(config.voice if config else None)


@app.post("/v1/voice-lab/profiles", status_code=201)
def save_voice_profile(recording: Recording):
    return voice_lab.save(recording)


@app.delete("/v1/voice-lab/profiles/{voice}", status_code=204)
def remove_voice_profile(voice: UUID):
    voice_lab.remove(voice)


@app.post("/v1/voice-models/piper/{voice}", status_code=202)
def install_piper(voice: str):
    return piper.install(voice)


@app.delete("/v1/voice-models/piper/{voice}", status_code=204)
def remove_piper(voice: str):
    piper.remove(voice)


@app.post("/v1/voice-apis/local")
def save_local_api(config: LocalVoice):
    return voice_apis.save_local(config)


@app.delete("/v1/voice-apis/local/{voice}", status_code=204)
def remove_local_api(voice: str):
    voice_apis.remove_local(voice)


@app.post("/v1/voice-apis/azure/catalog")
def load_azure_catalog():
    return voice_apis.load_azure()


def fetch_fast_model():
    file = DATA / FAST_MODEL
    part = file.with_suffix(".part")
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        with urllib.request.urlopen(BASE + FAST_MODEL, timeout=30) as remote, part.open("wb") as output:
            while block := remote.read(256 * 1024):
                fast_job["received"] += len(block)
                if fast_job["received"] > FAST_SIZE:
                    raise ValueError("size")
                digest.update(block)
                output.write(block)
        if fast_job["received"] != FAST_SIZE or digest.hexdigest() != FAST_DIGEST:
            raise ValueError("integrity")
        part.replace(file)
    except Exception as error:
        fast_job["error"] = "integrity_failed" if isinstance(error, ValueError) else "download_failed"
    finally:
        try:
            part.unlink(missing_ok=True)
        finally:
            fast_job["downloading"] = False
            fast_download.release()


@app.post("/v1/model/fast", status_code=202)
def download_fast():
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    try:
        if not installed():
            raise HTTPException(409, "model_missing")
        if selected_kokoro_model()[1] is not None:
            return {"started": False}
        if not fast_download.acquire(blocking=False):
            raise HTTPException(409, "busy")
        fast_job.update(downloading=True, received=0, error=None)
        threading.Thread(target=fetch_fast_model, daemon=True).start()
    finally:
        lock.release()
    return {"started": True}


def fast_signature():
    try:
        stat = (DATA / FAST_MODEL).stat()
        return (stat.st_size, stat.st_mtime_ns) if stat.st_size == FAST_SIZE else None
    except FileNotFoundError:
        return None


def selected_kokoro_model():
    global fast_check
    file = DATA / FAST_MODEL
    signature = fast_signature()
    if signature is not None:
        if fast_check is None or signature != fast_check[0]:
            try:
                with file.open("rb") as source:
                    fast_check = (signature, hashlib.file_digest(source, "sha256").hexdigest() == FAST_DIGEST)
            except FileNotFoundError:
                return DATA / next(iter(FILES)), None
        if fast_check[1]:
            return file, signature
    return DATA / next(iter(FILES)), None


class Synthesis(BaseModel):
    text: str = Field(min_length=1, max_length=562)
    voice: str = Field(max_length=120)
    speed: float = Field(ge=0.5, le=2)
    engine: Literal["kokoro", "piper", "api-local", "azure", "personal", "character"] = "kokoro"
    sample: bool = False
    speaker: int = Field(default=0, ge=0, le=10000)


def kokoro_wave(payload):
    global engine, verified_signature
    if payload.voice not in VOICES:
        raise HTTPException(422, "invalid_voice_or_text")
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    try:
        if not installed():
            raise HTTPException(409, "model_missing")
        model_path, fast_signature = selected_kokoro_model()
        signature = (signatures(), fast_signature)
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
            options.add_session_config_entry("session.intra_op.allow_spinning", "0")
            session = ort.InferenceSession(str(model_path), sess_options=options, providers=["CPUExecutionProvider"])
            engine = StreamVoxKokoro.from_session(session, str(DATA / "voices-v1.0.bin"))
        audio, rate = engine.create(payload.text, voice=payload.voice, speed=payload.speed, lang=VOICES[payload.voice][2])
        if len(audio) == 0:
            raise HTTPException(422, "no_audio")
        pcm = (audio.clip(-1, 1) * 32767).astype("<i2")
        output = io.BytesIO()
        with wave.open(output, "wb") as wav:
            wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            wav.writeframes(pcm.tobytes())
        return output.getvalue()
    finally:
        lock.release()


@app.post("/v1/speech")
async def synthesize_http(request: Request, payload: Synthesis, clip: UUID | None = None, prefetch: bool = False):
    global prefetch_engine
    uses_kokoro = payload.engine == "character" and payload.voice in character_voices.KOKORO_CHARACTERS
    synth_engine = "kokoro" if uses_kokoro else payload.engine
    if prefetch and (clip or payload.sample or payload.engine not in {"personal", "kokoro", "piper", "character"}):
        raise HTTPException(422, "invalid_voice_or_text")
    if not prefetch:
        while prefetch_engine == synth_engine:
            if await request.is_disconnected():
                raise HTTPException(499, "voice_lab_cancelled")
            await asyncio.sleep(.05)
    if not prefetch and payload.engine != "personal":
        return await run_in_threadpool(synthesize, payload, clip)
    if prefetch and not prefetch_lock.acquire(blocking=False):
        raise HTTPException(409, "busy")
    if prefetch:
        prefetch_engine = synth_engine
    cancel = threading.Event()

    async def watch_disconnect():
        while not await request.is_disconnected():
            await asyncio.sleep(.1)
        cancel.set()

    watcher = asyncio.create_task(watch_disconnect())
    try:
        if prefetch:
            return await run_in_threadpool(synthesize, payload, clip, cancel, True)
        return await run_in_threadpool(synthesize, payload, clip, cancel)
    finally:
        cancel.set()
        watcher.cancel()
        if prefetch:
            prefetch_engine = None
            prefetch_lock.release()


def synthesize(payload: Synthesis, clip: UUID | None = None, cancel=None, prefetch=False):
    started = perf_counter()
    if cancel is not None and cancel.is_set():
        raise HTTPException(499, "voice_lab_cancelled")
    if not payload.text.strip() or (payload.engine == "kokoro" and payload.voice not in VOICES):
        raise HTTPException(422, "invalid_voice_or_text")
    if payload.engine == "azure" and (clip or not payload.sample or payload.text not in SAMPLE_TEXTS):
        raise HTTPException(403, "azure_samples_only")
    if clip and not obs.bridge.studio_status()["attached"]:
        raise HTTPException(409, "obs_unavailable")
    shaped = character_voices.KOKORO_CHARACTERS.get(payload.voice) if payload.engine == "character" else None
    cacheable = payload.sample and payload.text in SAMPLE_TEXTS and (payload.engine in {"kokoro", "piper"} or shaped is not None)
    if payload.engine == "piper" and not piper.installed(payload.voice):
        raise HTTPException(409, "model_missing")
    if payload.engine == "kokoro" and not installed():
        raise HTTPException(409, "model_missing")
    cache_key = (payload.engine, payload.voice, payload.speaker, payload.text, payload.speed)
    timings = {}
    try:
        if (payload.engine == "kokoro" or shaped) and cacheable:
            cache_key += (selected_kokoro_model()[1], signatures())
        with sample_lock:
            wav_bytes = sample_cache.get(cache_key) if cacheable else None
            if wav_bytes:
                sample_cache.move_to_end(cache_key)
                timings["cache"] = 0
        if not wav_bytes:
            if payload.engine == "kokoro":
                wav_bytes = kokoro_wave(payload)
            elif shaped:
                base, style = shaped
                wav_bytes = character_voices.shape_kokoro(kokoro_wave(payload.model_copy(update={"voice": base})), style)
            elif payload.engine == "character":
                wav_bytes = character_voices.espeak_wave(payload.voice, payload.text, payload.speed)
            elif payload.engine == "piper":
                wav_bytes = piper.synthesize(payload.voice, payload.text, payload.speed, payload.speaker)
            elif payload.engine == "api-local":
                wav_bytes = voice_apis.synthesize_local(payload.voice, payload.text, payload.speed)
            elif payload.engine == "personal":
                options = {"prefetch": True} if prefetch else {}
                wav_bytes, timings = voice_lab.synthesize_measured(payload.voice, payload.text, payload.speed, cancel, **options)
            else:
                wav_bytes = voice_apis.preview_azure(payload.voice, payload.text, payload.speed)
            if cacheable and len(wav_bytes) <= 1024 * 1024:
                with sample_lock:
                    sample_cache[cache_key] = wav_bytes
                    if len(sample_cache) > 48:
                        sample_cache.popitem(last=False)
        if cancel is not None and cancel.is_set():
            raise HTTPException(499, "voice_lab_cancelled")
        timings["synthesis"] = (perf_counter() - started) * 1000
        header = ", ".join(f"{name};dur={value:.1f}" for name, value in timings.items()
                           if name in {"synthesis", "startup", "load", "prompt", "generate", "encode", "cache"})
        if clip:
            obs.bridge.stage(clip, wav_bytes)
            return Response(status_code=204, headers={"Server-Timing": header})
        return Response(wav_bytes, media_type="audio/wav", headers={"Server-Timing": header})
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(503, "synthesis_failed") from error



if __name__ == "__main__":
    def busy():
        return (obs.bridge.studio_status()["attached"] or
                any(item.state in {"authorizing", "connecting", "connected", "reconnecting"}
                    for item in (twitch.session, kick_relay.session, tikfinity.session)) or
                voice_lab.lock.locked() or voice_lab.cuda_install_lock.locked() or
                job["downloading"] or fast_job["downloading"] or (piper.job or {}).get("downloading", False))

    desktop_instance.run(app, busy, voice_lab._stop_worker)
