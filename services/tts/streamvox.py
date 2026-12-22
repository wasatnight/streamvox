"""StreamVox local voice service and authorized cloud synthesis."""
import asyncio
from collections import OrderedDict
import hmac
import os
from pathlib import Path
from typing import Literal
import threading
from time import perf_counter
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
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
from elevenlabs_api import Credentials, ElevenLabs, LiveConsent
from piper_models import PiperModels, available as piper_available
from voice_apis import LocalVoice, VoiceApis
from voice_catalog import SAMPLE_TEXTS
from voice_lab import MAX_BODY as VOICE_LAB_BODY, Recording, VoiceDevice, VoiceLab

DATA = Path(os.getenv("STREAMVOX_DATA", Path(__file__).resolve().parents[2] / ".runtime" / "data"))
piper = PiperModels(DATA / "piper")
voice_apis = VoiceApis(DATA / "tts-apis.json")
elevenlabs = ElevenLabs()
voice_lab = VoiceLab(DATA.parent / "voice-lab")
ORIGINS = {"http://127.0.0.1:5183", "http://localhost:5183", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"}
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
    ORIGINS = {"http://127.0.0.1:4793"}
    app.mount("/app", StaticFiles(directory=DESKTOP_WEB, html=True))
app.add_middleware(CORSMiddleware, allow_origins=list(ORIGINS), allow_methods=["GET", "POST", "DELETE"],
                   allow_headers=["Content-Type", "X-StreamVox"], expose_headers=["Server-Timing"])
sample_cache = OrderedDict()
sample_lock = threading.Lock()
prefetch_lock = threading.Lock()
prefetch_engine = None


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    if request.url.path == "/v1/voice-apis/elevenlabs/session":
        return JSONResponse({"detail": "voice_api_credentials"}, 422)
    if request.url.path in {"/v1/speech", "/v1/voice-apis/elevenlabs/live"}:
        return JSONResponse({"detail": "invalid_voice_or_text"}, 422)
    return await request_validation_exception_handler(request, error)


@app.middleware("http")
async def local_boundary(request: Request, call_next):
    host = request.headers.get("host")
    origin = request.headers.get("origin", "")
    callback = request.method == "GET" and request.url.path == "/v1/twitch/callback"
    source = request.url.path in {"/obs", "/obs.js", "/obs.css", "/obs/receiver"} or request.url.path.startswith(("/obs/audio/", "/obs/platforms/", "/obs/alert-media/"))
    studio_page = DESKTOP_WEB and request.method in {"GET", "HEAD"} and request.url.path.startswith("/app/")
    if host != "127.0.0.1:4793" and not (callback and host == "localhost:4793"):
        return JSONResponse({"detail": "local_only"}, 403)
    if source or studio_page:
        if origin not in {"", "http://127.0.0.1:4793"}:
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


@app.get("/v1/status")
def status():
    return {"installed": any(voice["installed"] for voice in piper.catalog()),
            "downloading": False, "received": 0, "total": 0, "error": None,
            "piperAvailable": piper_available(), "piperJob": piper.job,
            "azureConfigured": voice_apis.azure_settings() is not None,
            "elevenlabsConfigured": elevenlabs.configured}


@app.get("/v1/voice-catalog")
def catalog():
    return piper.catalog() + voice_apis.catalog() + voice_lab.catalog() + character_voices.catalog()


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


@app.post("/v1/voice-apis/elevenlabs/session")
def elevenlabs_session(config: Credentials):
    elevenlabs.configure(config.key.get_secret_value().strip())
    return {"configured": elevenlabs.configured}


@app.get("/v1/voice-apis/elevenlabs/credits")
def elevenlabs_credits():
    return elevenlabs.credits()


class StopElevenLabs(BaseModel):
    authorization: UUID


@app.get("/v1/voice-apis/elevenlabs/live")
def elevenlabs_live_status():
    return elevenlabs.live_status()


@app.post("/v1/voice-apis/elevenlabs/live")
def enable_elevenlabs_live(consent: LiveConsent):
    return elevenlabs.enable_live(consent)


@app.post("/v1/voice-apis/elevenlabs/live/stop")
def stop_elevenlabs_live(config: StopElevenLabs):
    elevenlabs.stop_live(config.authorization)
    return elevenlabs.live_status()


@app.get("/v1/voice-apis/elevenlabs/catalog")
def elevenlabs_catalog(language: str = Query(default="", pattern=r"^(?:[a-z]{2,3})?$"),
                       search: str = Query(default="", max_length=100),
                       category: Literal["", "characters_animation", "narrative_story", "conversational"] = "",
                       cursor: str = Query(default="", max_length=512)):
    return elevenlabs.catalog(language, search.strip(), category, cursor)


class Synthesis(BaseModel):
    text: str = Field(min_length=1, max_length=562)
    voice: str = Field(max_length=120)
    speed: float = Field(ge=0.5, le=2)
    engine: Literal["piper", "api-local", "azure", "personal", "character", "elevenlabs"] = "piper"
    sample: bool = False
    speaker: int = Field(default=0, ge=0, le=10000)
    authorization: UUID | None = None
    messageId: str | None = Field(default=None, min_length=1, max_length=300)


@app.post("/v1/speech")
async def synthesize_http(request: Request, payload: Synthesis, clip: UUID | None = None, prefetch: bool = False):
    global prefetch_engine
    synth_engine = payload.engine
    if prefetch and (clip or payload.sample or payload.engine not in {"personal", "piper", "character"}):
        raise HTTPException(422, "invalid_voice_or_text")
    if not prefetch:
        while prefetch_engine == synth_engine:
            if await request.is_disconnected():
                raise HTTPException(499, "voice_lab_cancelled")
            await asyncio.sleep(.05)
    if not prefetch and payload.engine not in {"personal", "elevenlabs"}:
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
    if not payload.text.strip():
        raise HTTPException(422, "invalid_voice_or_text")
    if payload.engine == "azure" and (clip or not payload.sample or payload.text not in SAMPLE_TEXTS):
        raise HTTPException(403, "azure_samples_only")
    if payload.engine == "elevenlabs":
        if payload.sample and (payload.text not in SAMPLE_TEXTS or payload.authorization or payload.messageId):
            raise HTTPException(403, "elevenlabs_samples_only")
        if not payload.sample and (not payload.authorization or not payload.messageId):
            raise HTTPException(403, "elevenlabs_live_consent")
        if not elevenlabs.configured:
            raise HTTPException(409, "voice_api_credentials")
    if clip and not obs.bridge.studio_status()["attached"]:
        raise HTTPException(409, "obs_unavailable")
    cacheable = payload.sample and payload.text in SAMPLE_TEXTS and payload.engine == "piper"
    if payload.engine == "piper" and not piper.installed(payload.voice):
        raise HTTPException(409, "model_missing")
    cache_key = (payload.engine, payload.voice, payload.speaker, payload.text, payload.speed)
    timings = {}
    try:
        with sample_lock:
            wav_bytes = sample_cache.get(cache_key) if cacheable else None
            if wav_bytes:
                sample_cache.move_to_end(cache_key)
                timings["cache"] = 0
        if not wav_bytes:
            if payload.engine == "character":
                wav_bytes = character_voices.espeak_wave(payload.voice, payload.text, payload.speed)
            elif payload.engine == "piper":
                wav_bytes = piper.synthesize(payload.voice, payload.text, payload.speed, payload.speaker)
            elif payload.engine == "api-local":
                wav_bytes = voice_apis.synthesize_local(payload.voice, payload.text, payload.speed)
            elif payload.engine == "personal":
                options = {"prefetch": True} if prefetch else {}
                wav_bytes, timings = voice_lab.synthesize_measured(payload.voice, payload.text, payload.speed, cancel, **options)
            elif payload.engine == "elevenlabs":
                if payload.sample:
                    wav_bytes = elevenlabs.preview(payload.voice, payload.text, payload.speed, cancel)
                else:
                    wav_bytes = elevenlabs.speak_live(payload.voice, payload.text, payload.speed,
                                                     payload.authorization, payload.messageId, cancel)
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
                voice_lab.lock.locked() or voice_lab.cuda_install_lock.locked() or elevenlabs.audio_busy or
                (piper.job or {}).get("downloading", False))

    desktop_instance.run(app, busy, voice_lab._stop_worker)
