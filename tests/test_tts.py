import io
from pathlib import Path
import sys
import wave

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import streamvox


def test_status_does_not_download(tmp_path, monkeypatch):
    monkeypatch.setattr(streamvox, "DATA", tmp_path)
    assert streamvox.status()["installed"] is False
    assert list(tmp_path.iterdir()) == []


def test_invalid_voice_is_rejected_before_inference():
    payload = streamvox.Synthesis(text="Hola", voice="unknown", speed=1)
    with pytest.raises(streamvox.HTTPException) as caught:
        streamvox.synthesize(payload)
    assert caught.value.status_code == 422


@pytest.mark.parametrize(("voice", "text"), [
    ("ef_dora", "Hola, comunidad. StreamVox habla en español."),
    ("af_bella", "Welcome to the StreamVox studio. Your chat has a voice."),
])
def test_real_wave_in_two_languages(voice, text):
    if not streamvox.installed():
        pytest.skip("Optional model is not installed")
    result = streamvox.synthesize(streamvox.Synthesis(text=text, voice=voice, speed=0.85))
    with wave.open(io.BytesIO(result.body)) as wav:
        assert wav.getnchannels() == 1
        assert wav.getframerate() == 24000
        assert wav.getnframes() > 12000
        assert any(wav.readframes(wav.getnframes()))
