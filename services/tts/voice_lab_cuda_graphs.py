"""Opt-in FP32 Qwen inference with CUDA graphs and a CPU audio decoder."""

from importlib.metadata import version


PACKAGE_VERSION = "0.2.5"
MIN_FREE_MIB = 4400
MIN_EAGER_CUDA_MIB = 4800
RESERVE_MIB = 512
MAX_SEQUENCE_FRAMES = 768


def load_graphs(model, torch):
    from faster_qwen3_tts import FasterQwen3TTS
    from faster_qwen3_tts.predictor_graph import PredictorGraph
    from faster_qwen3_tts.talker_graph import TalkerGraph

    if version("faster-qwen3-tts") != PACKAGE_VERSION or version("qwen-tts") != "0.1.1":
        raise ValueError("Unsupported Voice Lab CUDA graph runtime")
    free, total = torch.cuda.mem_get_info(0)
    if free < MIN_FREE_MIB * 1024**2:
        raise MemoryError("Insufficient GPU memory for Voice Lab")
    torch.cuda.set_per_process_memory_fraction((free - RESERVE_MIB * 1024**2) / total, 0)
    device = torch.device("cuda:0")
    talker = model.model.talker.to(device)
    model.model.speaker_encoder.to(device)
    model.device = device
    config = model.model.config.talker_config
    predictor = talker.code_predictor
    predictor_graph = PredictorGraph(predictor, predictor.model.config, config.hidden_size,
                                     device=device, dtype=torch.float32, do_sample=True,
                                     top_k=50, temperature=0.9)
    talker_graph = TalkerGraph(talker.model, config, device=device, dtype=torch.float32,
                               max_seq_len=MAX_SEQUENCE_FRAMES)
    return FasterQwen3TTS(model, predictor_graph, talker_graph, device, torch.float32, MAX_SEQUENCE_FRAMES)


def generate_codes(graphs, prompt, language, text):
    from faster_qwen3_tts.generate import fast_generate
    import torch

    with torch.inference_mode():
        _, talker, config, inputs, mask, trailing, padding, reference = graphs._prepare_generation(
            text=text, language=language, ref_text=prompt[0].ref_text, voice_clone_prompt=prompt,
        )
        remaining_frames = MAX_SEQUENCE_FRAMES - inputs.shape[1] - 1
        if remaining_frames < 2:
            raise ValueError("Voice Lab prompt exceeds the CUDA graph context")
        codes, _ = fast_generate(
            talker=talker, talker_input_embeds=inputs, attention_mask=mask, trailing_text_hiddens=trailing,
            tts_pad_embed=padding, config=config, predictor_graph=graphs.predictor_graph,
            talker_graph=graphs.talker_graph, max_new_tokens=remaining_frames,
        )
        if codes is None or codes.shape[0] >= remaining_frames - 1:
            # Never return unfinished speech from the fixed-size graph.
            raise ValueError("Voice Lab utterance did not finish within the CUDA graph context")
        return reference, codes
