"""Optional loopback adapter for running one character model in its own Python environment."""

from argparse import ArgumentParser
from threading import Lock
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, Response
import numpy as np
from pydantic import BaseModel, Field

from character_voices import encode_wave


MODELS = {
    "qwen": ("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", 8091),
    "chatterbox": ("chatterbox", 8092),
    "chatterbox-turbo": ("chatterbox-turbo", 8092),
    "voxcpm": ("openbmb/VoxCPM2", 8093),
}


class Speech(BaseModel):
    input: str = Field(min_length=1, max_length=900)
    model: str = Field(min_length=1, max_length=80)
    voice: Literal["default"] = "default"
    response_format: Literal["wav"] = "wav"
    speed: float = Field(default=1, ge=.5, le=2)
    language: Literal["es", "en", "Spanish", "English"] = "en"
    instructions: str = Field(default="", max_length=300)
    exaggeration: float = Field(default=.5, ge=0, le=1.5)


def load_engine(provider, model_id, device, weights=None):
    if provider == "qwen":
        import torch
        from qwen_tts import Qwen3TTSModel

        dtype = torch.bfloat16 if device == "cuda" and torch.cuda.is_bf16_supported(including_emulation=False) else torch.float32
        model = Qwen3TTSModel.from_pretrained(weights or model_id, device_map=device, dtype=dtype, attn_implementation="sdpa")

        def generate(speech):
            language = {"es": "Spanish", "en": "English"}.get(speech.language, speech.language)
            waves, rate = model.generate_voice_design(text=speech.input, language=language, instruct=speech.instructions)
            return np.asarray(waves[0]), rate

    elif provider == "voxcpm":
        from voxcpm import VoxCPM

        model = VoxCPM.from_pretrained(weights or model_id, load_denoiser=False, optimize=False, device=device)

        def generate(speech):
            return model.generate(text=speech.input, seed=42), model.tts_model.sample_rate

    elif provider == "chatterbox":
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS

        model = (ChatterboxMultilingualTTS.from_local(weights, device, t3_model="v3") if weights else
                 ChatterboxMultilingualTTS.from_pretrained(device, t3_model="v3"))

        def generate(speech):
            language = {"Spanish": "es", "English": "en"}.get(speech.language, speech.language)
            audio = model.generate(speech.input, language_id=language, exaggeration=speech.exaggeration)
            return audio.detach().cpu().numpy(), model.sr

    else:
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        model = ChatterboxTurboTTS.from_local(weights, device) if weights else ChatterboxTurboTTS.from_pretrained(device)

        def generate(speech):
            if speech.language not in {"en", "English"}:
                raise HTTPException(422, "character_language")
            text = "[chuckle] " + speech.input if speech.exaggeration >= .75 else speech.input
            audio = model.generate(text)
            return audio.detach().cpu().numpy(), model.sr

    return generate


def create_app(generate, port, model_id):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    lock = Lock()

    @app.post("/v1/audio/speech")
    def speak(speech: Speech, request: Request):
        if request.headers.get("host") not in {f"127.0.0.1:{port}", f"localhost:{port}"} or request.headers.get("origin"):
            raise HTTPException(403, "local_only")
        if speech.model != model_id:
            raise HTTPException(404, "voice_unavailable")
        with lock:
            audio, rate = generate(speech)
        samples = np.asarray(audio, dtype=np.float32).reshape(-1)
        if samples.size and speech.speed != 1:
            samples = np.interp(np.arange(0, samples.size, speech.speed), np.arange(samples.size), samples)
        return Response(encode_wave(samples, rate), media_type="audio/wav")

    return app


if __name__ == "__main__":
    import uvicorn

    parser = ArgumentParser(description=__doc__)
    parser.add_argument("engine", choices=MODELS)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--weights", help="Optional existing local model directory")
    parser.add_argument("--port", type=int)
    args = parser.parse_args()
    model_id, default_port = MODELS[args.engine]
    port = args.port or default_port
    if not 1024 <= port <= 65535 or port in {4783, 5173}:
        parser.error("Choose an unused port other than 4783 or 5173.")
    generate = load_engine(args.engine, model_id, args.device, args.weights)
    uvicorn.run(create_app(generate, port, model_id), host="127.0.0.1", port=port, access_log=False)
