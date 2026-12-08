"""Qwen inference in a separate Python runtime. Its protocol is local stdin/stdout."""

import base64
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
from importlib.metadata import PackageNotFoundError, version
import json
import os
from pathlib import Path
import shutil
import sys
from time import perf_counter
import traceback
from urllib.request import Request, urlopen
import wave

from voice_lab_cuda_graphs import MIN_EAGER_CUDA_MIB, MIN_FREE_MIB

MODEL_ID = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
REVISION = "5d83992436eae1d760afd27aff78a71d676296fc"
LANGUAGES = {"es": "Spanish", "en": "English"}
WEIGHTS = (
    ("model.safetensors", 1829344272, "180b3b10eb1c9f1b4db7806d5475bae3071c0243c299d49926bab1da3b6946f6"),
    ("speech_tokenizer/model.safetensors", 682293092, "836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258"),
)
CHUNK_BYTES = 32 * 1024 * 1024
DECODER_CHUNK_FRAMES = 300
DECODER_CONTEXT_FRAMES = 25


def decode_spoken_audio(tokenizer, reference, codes):
    """Decode one utterance with the pinned 12 Hz codec, skipping discarded waveform samples."""
    import torch

    ref_frames = reference.shape[0]
    joined = torch.cat((reference.to(codes.device), codes), dim=0)
    if ref_frames <= DECODER_CONTEXT_FRAMES or joined.shape[0] > DECODER_CHUNK_FRAMES:
        # Preserve the upstream decoder's boundaries for long recordings and utterances.
        waves, rate = tokenizer.decode({"audio_codes": joined})
        cut = ref_frames * waves[0].shape[0] // joined.shape[0]
        return [waves[0][cut:]], rate

    decoder = tokenizer.model.decoder
    codes = joined.clamp(min=0).to(tokenizer.device).transpose(0, 1).unsqueeze(0)
    hidden = decoder.quantizer.decode(codes)
    hidden = decoder.pre_conv(hidden).transpose(1, 2)
    hidden = decoder.pre_transformer(inputs_embeds=hidden).last_hidden_state
    # Keep all reference frames through attention. The remaining convolution stack is
    # causal and its receptive field fits within the codec's 25-frame left context.
    hidden = hidden[:, ref_frames - DECODER_CONTEXT_FRAMES:, :].transpose(1, 2).contiguous()
    for stages in decoder.upsample:
        for stage in stages:
            hidden = stage(hidden)
    for stage in decoder.decoder:
        hidden = stage(hidden)
    cut = DECODER_CONTEXT_FRAMES * decoder.total_upsample
    waveform = hidden[0, 0, cut:].clamp(-1, 1).float().cpu().numpy()
    return [waveform], tokenizer.model.config.output_sample_rate


def generate_voice(model, prompt, language, text, optimized_codec):
    import torch

    reference = prompt[0].ref_code
    if not optimized_codec or reference is None:
        return model.generate_voice_clone(text=text, language=language, voice_clone_prompt=prompt)

    # Match Qwen-TTS 0.1.1's single-utterance ICL path through code generation.
    with torch.no_grad():
        codes, _ = model.model.generate(
            input_ids=model._tokenize_texts([model._build_assistant_text(text)]),
            ref_ids=model._tokenize_texts([model._build_ref_text(prompt[0].ref_text)]),
            voice_clone_prompt=model._prompt_items_to_voice_clone_prompt(prompt),
            languages=[language],
            non_streaming_mode=False,
            **model._merge_generate_kwargs(),
        )
        return decode_spoken_audio(model.model.speech_tokenizer, reference, codes[0])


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


def check_cuda():
    import torch
    from voice_lab_cuda_graphs import PACKAGE_VERSION

    try:
        supported = version("qwen-tts") == "0.1.1" and torch.cuda.is_available()
    except PackageNotFoundError:
        supported = False
    result = {"supported": supported}
    if supported:
        free, total = torch.cuda.mem_get_info(0)
        result.update(name=torch.cuda.get_device_name(0), freeMiB=free // 1024 ** 2, totalMiB=total // 1024 ** 2)
        try:
            result["graphs"] = version("faster-qwen3-tts") == PACKAGE_VERSION
        except PackageNotFoundError:
            result["graphs"] = False
    print(json.dumps(result))


def main(cache, device="cpu"):
    import_started = perf_counter()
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
    optimized_codec = version("qwen-tts") == "0.1.1"
    import_ms = (perf_counter() - import_started) * 1000
    model = None
    graphs = None
    prompts = OrderedDict()
    for line in sys.stdin:
        try:
            job = json.loads(line)
            prepare = job.get("prepare", False)
            load_started = perf_counter()
            if model is None:
                if device != "cpu":
                    minimum = MIN_FREE_MIB if device == "cuda-graphs" else MIN_EAGER_CUDA_MIB
                    if not torch.cuda.is_available() or torch.cuda.mem_get_info(0)[0] < minimum * 1024**2:
                        raise RuntimeError("Voice Lab CUDA is unavailable or has insufficient free VRAM")
                path = Path(snapshot_download(
                    MODEL_ID, revision=REVISION, cache_dir=cache, local_files_only=not prepare,
                    allow_patterns=["*.json", "*.txt"],
                ))
                if prepare:
                    with FileLock(str(Path(cache) / "weights.lock"), timeout=1800):
                        download_weights(path, Path(cache))
                model = Qwen3TTSModel.from_pretrained(path, device_map="cuda:0" if device == "cuda" else "cpu", dtype=torch.float32,
                                                       attn_implementation="sdpa", local_files_only=True,
                                                       use_safetensors=True)
                if device == "cuda-graphs":
                    from voice_lab_cuda_graphs import load_graphs
                    graphs = load_graphs(model, torch)
            load_ms = (perf_counter() - load_started) * 1000
            if "id" in job:
                prompt_started = perf_counter()
                voice_id = job["id"]
                if voice_id not in prompts:
                    pcm = np.frombuffer(base64.b64decode(job["audio"], validate=True), dtype="<i2")
                    prompt = model.create_voice_clone_prompt(ref_audio=(pcm.astype(np.float32) / 32768, 24_000),
                                                              ref_text=job["transcript"])
                    prompts[voice_id] = (prompt, job["language"])
                    if len(prompts) > 3:
                        prompts.popitem(last=False)
                prompts.move_to_end(voice_id)
                prompt, language = prompts[voice_id]
                prompt_ms = (perf_counter() - prompt_started) * 1000
            if prepare or job.get("warm"):
                if graphs is not None:
                    graphs._warmup(prefill_len=100)
                    if "id" in job:
                        from voice_lab_cuda_graphs import generate_codes
                        generate_codes(graphs, prompt, LANGUAGES[language], "Hola." if language == "es" else "Hello.")
                reply = {"ready": True}
            else:
                generation_started = perf_counter()
                if graphs is None:
                    waves, rate = generate_voice(model, prompt, LANGUAGES[language], job["text"], optimized_codec)
                else:
                    from voice_lab_cuda_graphs import generate_codes
                    reference, codes = generate_codes(graphs, prompt, LANGUAGES[language], job["text"])
                    with torch.inference_mode():
                        waves, rate = decode_spoken_audio(model.model.speech_tokenizer, reference, codes)
                generation_ms = (perf_counter() - generation_started) * 1000
                encode_started = perf_counter()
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
                reply = {"wav": base64.b64encode(output.getvalue()).decode("ascii"),
                         "timings": {"startup": round(import_ms, 1), "load": round(load_ms, 1), "prompt": round(prompt_ms, 1),
                                     "generate": round(generation_ms, 1),
                                     "encode": round((perf_counter() - encode_started) * 1000, 1)}}
        except Exception:
            traceback.print_exc()
            reply = {"error": "engine"}
        print(json.dumps(reply), file=protocol, flush=True)
        import_ms = 0


if __name__ == "__main__":
    if sys.argv[1] == "--check-cuda":
        check_cuda()
    else:
        main(*sys.argv[1:])
