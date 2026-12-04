"""Adapter for the verified Kokoro graphs used by StreamVox."""
import numpy as np
from kokoro_onnx import Kokoro
from kokoro_onnx.config import MAX_PHONEME_LENGTH, SAMPLE_RATE


class StreamVoxKokoro(Kokoro):
    # kokoro-onnx 0.5.0 currently assumes int32 speed for input_ids.
    # The verified graph uses float32 and accepts fractional rates.
    def _create_audio(self, phonemes, voice, speed):
        tokens = self.tokenizer.tokenize(phonemes[:MAX_PHONEME_LENGTH])
        inputs = {
            "input_ids": np.asarray([[0, *tokens, 0]], dtype=np.int64),
            "style": np.asarray(voice[len(tokens)], dtype=np.float32),
            "speed": np.asarray([speed], dtype=np.float32),
        }
        return self.sess.run(None, inputs)[0], SAMPLE_RATE
