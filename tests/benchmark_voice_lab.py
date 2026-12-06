"""Measure a synthetic Voice Lab reference using existing model files, without writing audio."""

import argparse
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
import wave

from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
from voice_lab import Recording, VoiceLab


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lab-root", type=Path, required=True, help="Existing Voice Lab directory")
    parser.add_argument("--reference", type=Path, required=True, help="Synthetic test reference in Voice Lab recording JSON format")
    parser.add_argument("--cuda-python", type=Path, help="Existing optional CUDA Python executable")
    parser.add_argument("--device", choices=("cpu", "cuda", "cuda-graphs", "both"), default="cpu")
    args = parser.parse_args()
    lab = VoiceLab(args.lab_root.resolve())
    if args.cuda_python:
        lab.cuda_python = args.cuda_python.absolute()
    recording = Recording.model_validate_json(args.reference.read_text(encoding="utf-8"))
    text = "¡Qué gusto verte por el chat!" if recording.language == "es" else "I'm glad to see you in the chat!"
    devices = ["cpu", "cuda"] if args.device == "both" else [args.device]
    with TemporaryDirectory(prefix="streamvox-benchmark-") as temp:
        lab.profiles = Path(temp)
        voice = lab.save(recording)
        try:
            for device in devices:
                try:
                    lab.configure_device(device)
                except HTTPException as error:
                    if device != "cpu" and error.detail in {"voice_lab_cuda_unavailable", "voice_lab_cuda_memory",
                                                           "voice_lab_cuda_graphs_unavailable", "voice_lab_cuda_graphs_memory"}:
                        print(json.dumps({"device": device, "skipped": error.detail, "gpu": lab.gpu}), flush=True)
                        continue
                    raise
                for label in ("cold", "warm", "cached"):
                    if label == "warm":
                        lab.audio_cache.clear()
                    start = perf_counter()
                    audio, timings = lab.synthesize_measured(voice["id"], text, 1)
                    elapsed = perf_counter() - start
                    with wave.open(io.BytesIO(audio), "rb") as output:
                        duration = output.getnframes() / output.getframerate()
                    print(json.dumps({"device": device, "run": label, "elapsed_ms": round(elapsed * 1000, 1),
                                      "audio_seconds": round(duration, 3), "rtf": round(elapsed / duration, 3),
                                      "timings_ms": timings}), flush=True)
        finally:
            lab._stop_worker()


if __name__ == "__main__":
    main()
