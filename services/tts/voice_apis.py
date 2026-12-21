"""Loopback TTS integrations and opt-in Azure Speech previews."""
import io
import json
import os
import re
import threading
from time import perf_counter
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
import wave
from xml.etree.ElementTree import Element, SubElement, tostring

from fastapi import HTTPException
from pydantic import BaseModel, Field

from character_voices import STYLES

ORIGIN = "https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech"
MAX_AUDIO = 12 * 1024 * 1024
LOCALE = re.compile(r"^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{2,8})*$")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


http = build_opener(ProxyHandler({}), NoRedirect())


class LocalVoice(BaseModel):
    endpoint: str = Field(max_length=100)
    name: str = Field(min_length=1, max_length=70)
    model: str = Field(min_length=1, max_length=80)
    voice: str = Field(min_length=1, max_length=100)
    locale: str = Field(pattern=LOCALE.pattern, max_length=20)
    provider: Literal["compatible", "qwen", "chatterbox", "voxcpm"] = "compatible"
    style: Literal["goblin", "cartoon", "horror"] = "goblin"
    chat: bool = True


PROVIDERS = {"qwen": "Qwen3-TTS VoiceDesign", "chatterbox": "Chatterbox", "voxcpm": "VoxCPM2"}
CHARACTER_PROBES = {"es": "Hola, comunidad.", "en": "Hello, everyone."}


def local_address(value):
    try:
        url = urlsplit(value)
        port = url.port
        if (url.scheme != "http" or url.hostname not in {"127.0.0.1", "localhost"}
                or not port or port in {4793, 5183} or url.username is not None or url.password is not None
                or url.query or url.fragment or url.path.rstrip("/") not in {"/v1", "/v1/audio/speech"}):
            raise ValueError()
        return f"http://127.0.0.1:{port}/v1/audio/speech"
    except ValueError:
        raise HTTPException(422, "voice_api_endpoint") from None


def call(url, headers, body=None, maximum=MAX_AUDIO, error_detail=None):
    try:
        with http.open(Request(url, data=body, headers=headers), timeout=30) as response:
            data = response.read(maximum + 1)
            if len(data) > maximum:
                raise HTTPException(502, "voice_api_response")
            return data
    except HTTPError as error:
        detail = "voice_api_credentials" if error.code in {401, 403} else "voice_api_quota" if error.code == 429 else "voice_api_response"
        if error_detail is not None:
            detail = error_detail(error, detail)
        raise HTTPException(502, detail) from None
    except (URLError, OSError):
        raise HTTPException(503, "voice_api_offline") from None


def validate_wave(data):
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            if (reader.getsampwidth() != 2 or reader.getnchannels() not in (1, 2)
                    or not 8000 <= reader.getframerate() <= 48000 or reader.getnframes() <= 0
                    or reader.getnframes() > reader.getframerate() * 120):
                raise ValueError()
            expected = reader.getnframes() * reader.getnchannels() * reader.getsampwidth()
            if len(reader.readframes(reader.getnframes())) != expected:
                raise ValueError()
    except (wave.Error, EOFError, ValueError):
        raise HTTPException(502, "voice_api_response") from None
    return data


def entry(key, name, locale, engine, origin):
    return {"id": key, "name": name, "engine": engine, "language": locale.split("-")[0].lower(),
            "locale": locale, "origin": origin, "installed": True, "license": None, "commercial": "unknown"}


def local_entry(key, spec):
    voice = entry(key, spec["name"], spec["locale"], "api-local", spec["endpoint"])
    provider = PROVIDERS.get(spec.get("provider"))
    if provider:
        voice.update(provider=provider, character=True)
        if not spec.get("chat", True):
            voice["previewOnly"] = True
    return voice


class VoiceApis:
    def __init__(self, file):
        self.file = file
        self.lock = threading.RLock()
        self.cloud_voices = {}

    def local(self):
        try:
            return json.loads(self.file.read_text(encoding="utf-8"))
        except (FileNotFoundError, ValueError):
            return {}

    def save_local(self, spec):
        clean = spec.model_dump()
        clean["endpoint"] = local_address(spec.endpoint)
        if spec.provider != "compatible":
            language = spec.locale.split("-")[0].lower()
            if language not in CHARACTER_PROBES:
                raise HTTPException(422, "character_language")
            started = perf_counter()
            self.request_speech(clean, CHARACTER_PROBES[language], 1)
            probe_ms = round((perf_counter() - started) * 1000)
        with self.lock:
            data = self.local()
            identity = ("endpoint", "model", "voice", "locale", "provider", "style")
            defaults = {"provider": "compatible", "style": "goblin"}
            if spec.provider == "compatible":
                clean["style"] = defaults["style"]
            key = next((key for key, current in data.items()
                        if all(clean[name] == current.get(name, defaults.get(name)) for name in identity)), None)
            if key is None:
                if len(data) >= 200:
                    raise HTTPException(409, "voice_api_limit")
                from uuid import uuid4
                key = uuid4().hex
            data[key] = clean
            self.write_local(data)
        result = local_entry(key, clean)
        if spec.provider != "compatible":
            result["probeMs"] = probe_ms
        return result

    def remove_local(self, key):
        with self.lock:
            data = self.local()
            if data.pop(key, None) is not None:
                self.write_local(data)

    def write_local(self, data):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        temp = self.file.with_suffix(".part")
        temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        temp.replace(self.file)

    def catalog(self):
        local = [local_entry(key, item) for key, item in self.local().items()]
        return local + list(self.cloud_voices.values())

    def synthesize_local(self, key, text, speed):
        spec = self.local().get(key)
        if not spec:
            raise HTTPException(404, "voice_unavailable")
        return self.request_speech(spec, text, speed)

    @staticmethod
    def request_speech(spec, text, speed):
        headers = {"Content-Type": "application/json"}
        token = os.getenv("STREAMVOX_LOCAL_TTS_KEY", "")
        if token:
            headers["Authorization"] = "Bearer " + token
        provider = spec.get("provider", "compatible")
        payload = {"model": spec["model"], "voice": spec["voice"], "input": text, "speed": speed,
                   "response_format": "wav"}
        if provider in PROVIDERS:
            style = STYLES[spec["style"]]
            language = spec["locale"].split("-")[0].lower()
            if provider == "qwen":
                payload.pop("voice")
                payload.update(task_type="VoiceDesign", instructions=style.instruction,
                               language={"es": "Spanish", "en": "English"}[language])
            elif provider == "chatterbox":
                payload.update(language=language, exaggeration=style.exaggeration)
            elif provider == "voxcpm" and spec["voice"] == "default":
                payload["input"] = f"({style.instruction}){text}"
        return validate_wave(call(local_address(spec["endpoint"]), headers, json.dumps(payload).encode()))

    @staticmethod
    def azure_settings():
        resource = os.getenv("STREAMVOX_AZURE_SPEECH_RESOURCE", "")
        key = os.getenv("STREAMVOX_AZURE_SPEECH_KEY", "")
        if not key or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9-]{1,62}", resource):
            return None
        return f"https://{resource.lower()}.cognitiveservices.azure.com", {"Ocp-Apim-Subscription-Key": key}

    def load_azure(self):
        settings = self.azure_settings()
        if settings is None:
            raise HTTPException(409, "voice_api_credentials")
        base, headers = settings
        try:
            records = json.loads(call(base + "/tts/cognitiveservices/voices/list", headers, maximum=8 * 1024 * 1024))
            if not isinstance(records, list):
                raise ValueError()
            voices = {}
            for item in records:
                locale, key = item.get("Locale", ""), item.get("ShortName", "")
                if LOCALE.fullmatch(locale) and re.fullmatch(r"[a-zA-Z0-9:._-]{3,120}", key):
                    label = item.get("DisplayName") or key
                    voices[key] = entry(key, label[:120], locale, "azure", ORIGIN)
            self.cloud_voices = voices
        except (ValueError, TypeError, AttributeError):
            raise HTTPException(502, "voice_api_response") from None
        return list(voices.values())

    def preview_azure(self, name, text, speed):
        settings = self.azure_settings()
        voice = self.cloud_voices.get(name)
        if settings is None or voice is None:
            raise HTTPException(409, "voice_api_credentials")
        base, headers = settings
        root = Element("speak", {"version": "1.0", "xmlns": "http://www.w3.org/2001/10/synthesis", "xml:lang": voice["locale"]})
        speaking = SubElement(root, "voice", {"name": voice["id"]})
        SubElement(speaking, "prosody", {"rate": f"{(speed - 1) * 100:+.0f}%"}).text = text
        return validate_wave(call(base + "/tts/cognitiveservices/v1", {
            **headers, "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm", "User-Agent": "StreamVox",
        }, tostring(root, encoding="utf-8")))
