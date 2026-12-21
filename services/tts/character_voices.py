"""Original character presets using the local Kokoro model or eSpeak NG."""

from dataclasses import dataclass
import io
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import wave

from fastapi import HTTPException
import numpy as np


@dataclass(frozen=True)
class Style:
    es: str
    en: str
    instruction: str
    pitch: float
    echo_ms: int = 0
    exaggeration: float = .5


STYLES = {
    "goblin": Style("Duende bromista", "Mischievous goblin",
                    "A playful fictional goblin with a bright, nasal, nimble voice and mischievous timing.",
                    1.22, exaggeration=.78),
    "cartoon": Style("Presentadora animada", "Cartoon host",
                     "An energetic fictional cartoon host with clear diction, lively intonation and crisp consonants.",
                     1.1, exaggeration=.65),
    "horror": Style("Narrador de terror", "Horror narrator",
                     "A fictional horror narrator with a low, hushed voice and deliberate suspenseful delivery.",
                     .83, echo_ms=85, exaggeration=.45),
}
KOKORO_BASES = {
    "es": {"goblin": "em_alex", "cartoon": "ef_dora", "horror": "em_santa"},
    "en": {"goblin": "am_puck", "cartoon": "af_bella", "horror": "am_michael"},
}
KOKORO_CHARACTERS = {
    f"{style}-{language}": (base, STYLES[style])
    for language, voices in KOKORO_BASES.items() for style, base in voices.items()
}
ESPEAK_CHARACTERS = {
    f"{key}-{language}": (f"{variant}+{effect}", language, es if language == "es" else en)
    for language, variant in (("es", "es-419"), ("en", "en-us"))
    for key, effect, es, en in (
        ("robot", "klatt", "Robot retro", "Retro robot"),
        ("ghost", "whisper", "Susurro espectral", "Ghost whisper"),
        ("monster", "Demonic", "Voz monstruosa", "Monster voice"),
    )
}


def espeak_executable():
    configured = os.environ.get("STREAMVOX_ESPEAK_PATH")
    if configured:
        path = Path(configured)
        return str(path.resolve()) if path.is_absolute() and path.is_file() else None
    system = shutil.which("espeak-ng")
    if system:
        return system
    if os.name == "nt":
        for variable in ("ProgramFiles", "ProgramW6432"):
            directory = os.environ.get(variable)
            if directory:
                for folder in ("eSpeak NG", "eSpeak NG Text-to-Speech"):
                    executable = Path(directory, folder, "espeak-ng.exe")
                    if executable.is_file():
                        return str(executable)
    return None


def catalog(kokoro_ready):
    entries = []
    for key, (_, style) in KOKORO_CHARACTERS.items():
        language = key.rsplit("-", 1)[1]
        entries.append(entry(key, getattr(style, language), language, "es" if language == "es" else "en-US", "Kokoro", kokoro_ready,
                             "Apache-2.0", "https://huggingface.co/hexgrad/Kokoro-82M"))
    espeak_ready = espeak_executable() is not None
    for key, (_, language, name) in ESPEAK_CHARACTERS.items():
        entries.append(entry(key, name, language, "es-419" if language == "es" else "en-US", "eSpeak NG", espeak_ready,
                             "GPL-3.0-or-later", "https://github.com/espeak-ng/espeak-ng"))
    return entries


def entry(key, name, language, locale, provider, ready, license, origin):
    return {"id": key, "name": name, "engine": "character", "language": language,
            "locale": locale, "provider": provider,
            "character": True, "origin": origin, "license": license, "installed": ready,
            "commercial": "per-license"}


def encode_wave(samples, rate, channels=1):
    if not samples.size or not np.isfinite(samples).all():
        raise HTTPException(422, "no_audio")
    peak = float(np.max(np.abs(samples)))
    if peak <= 0:
        raise HTTPException(422, "no_audio")
    pcm = (samples * min(1.0, .70 / peak) * 32767).astype("<i2")
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())
    return output.getvalue()


def shape_kokoro(raw, style):
    with wave.open(io.BytesIO(raw), "rb") as wav:
        rate = wav.getframerate()
        audio = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
    positions = np.arange(0, len(audio), style.pitch)
    shifted = np.interp(positions, np.arange(len(audio)), audio)
    if style.echo_ms:
        delay = round(style.echo_ms * rate / 1000)
        echo = np.zeros(len(shifted) + delay)
        echo[:len(shifted)] = shifted
        echo[delay:] += .18 * shifted
        shifted = echo
    return encode_wave(shifted, rate)


def espeak_wave(key, text, speed):
    selected = ESPEAK_CHARACTERS.get(key)
    if selected is None:
        raise HTTPException(422, "invalid_voice_or_text")
    executable = espeak_executable()
    if executable is None:
        raise HTTPException(409, "espeak_missing")
    directory = Path(executable).parent
    data_args = [f"--path={directory}"] if (directory / "espeak-ng-data").is_dir() else []
    with TemporaryDirectory(prefix="streamvox-espeak-") as folder:
        output = Path(folder, "voice.wav")
        try:
            subprocess.run(
                [executable, *data_args, "-b", "1", "-v", selected[0], "-s", str(round(speed * 166)),
                 "-w", str(output), "--stdin"],
                input=text.encode("utf-8"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                timeout=10, check=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            with wave.open(str(output), "rb") as wav:
                samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
                return encode_wave(samples, wav.getframerate(), wav.getnchannels())
        except (OSError, subprocess.SubprocessError, wave.Error, EOFError, ValueError):
            raise HTTPException(503, "speech_failed") from None
