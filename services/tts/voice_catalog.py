"""Catalog for the verified Kokoro v1.0 voice bank."""
ORIGIN = "https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md"
GROUPS = [
    ("a", "en", "en-US", "en-us", "af_alloy af_aoede af_bella af_heart af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa"),
    ("b", "en", "en-GB", "en-gb", "bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis"),
    ("e", "es", "es", "es", "ef_dora em_alex em_santa"),
    ("f", "fr", "fr-FR", "fr-fr", "ff_siwis"),
    ("h", "hi", "hi-IN", "hi", "hf_alpha hf_beta hm_omega hm_psi"),
    ("i", "it", "it-IT", "it", "if_sara im_nicola"),
    ("j", "ja", "ja-JP", "ja", "jf_alpha jf_gongitsune jf_nezumi jf_tebukuro jm_kumo"),
    ("p", "pt", "pt-BR", "pt-br", "pf_dora pm_alex pm_santa"),
    ("z", "zh", "zh-CN", "cmn", "zf_xiaobei zf_xiaoni zf_xiaoxiao zf_xiaoyi zm_yunjian zm_yunxi zm_yunxia zm_yunyang"),
]
VOICES = {voice: (language, locale, g2p) for _, language, locale, g2p, names in GROUPS for voice in names.split()}
FIRST_VOICES = ("ef_dora", "em_alex", "em_santa", "af_bella", "am_michael", "bf_emma")

SAMPLES = {
    "es": "Tu comunidad nunca había sonado así.",
    "en": "Your community has never sounded like this.",
    "fr": "Bonjour, bienvenue dans le direct.",
    "hi": "नमस्ते, लाइव प्रसारण में आपका स्वागत है।",
    "it": "Ciao, benvenuti nella diretta.",
    "ja": "こんにちは、配信へようこそ。",
    "pt": "Olá, boas-vindas à transmissão.",
    "zh": "大家好，欢迎来到直播间。",
}
SAMPLE_TEXTS = set(SAMPLES.values()) | {"1, 2, 3."}


def kokoro_voices(installed):
    names = dict.fromkeys((*FIRST_VOICES, *VOICES))
    return [{
        "id": name, "name": name.split("_", 1)[1].title(), "engine": "kokoro",
        "language": VOICES[name][0], "locale": VOICES[name][1], "license": "Apache-2.0", "origin": ORIGIN,
        "installed": installed, "commercial": "per-license",
    } for name in names]
