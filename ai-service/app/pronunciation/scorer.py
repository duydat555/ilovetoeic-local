"""Pronunciation scoring with a wav2vec2 phoneme recognizer (facebook/wav2vec2-lv-60-espeak-cv-ft).

1. The reference sentence is turned into the phonemes an English speaker should produce (espeak, en-us).
2. The recognizer listens to the learner's audio and writes down the phonemes it actually heard.
3. app.pronunciation.align compares the two per word.

It measures how close the sounds are to the expected ones, not how "good" the voice is; treat the score as coaching.
"""
from __future__ import annotations

import asyncio
import os
import re
import threading
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np

from ..backends.audio_utils import pcm16_to_float32
from .align import normalize, score_words

SAMPLE_RATE = 16000
MAX_SECONDS = 30
MIN_SECONDS = 0.4


class PronunciationError(ValueError):
    pass


def _configure_espeak() -> None:
    """phonemizer needs libespeak-ng; the pip package `espeakng-loader` ships one (Homebrew's also works)."""
    if os.environ.get("PHONEMIZER_ESPEAK_LIBRARY"):
        return
    try:
        import espeakng_loader

        os.environ["PHONEMIZER_ESPEAK_LIBRARY"] = espeakng_loader.get_library_path()
        os.environ.setdefault("ESPEAK_DATA_PATH", espeakng_loader.get_data_path())
    except Exception:
        pass


def split_words(text: str) -> List[str]:
    return re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", text)


class PhonemeScorer:
    def __init__(self, model_dir: str, device: Optional[str] = None):
        self.model_dir = model_dir
        self.device = device
        self._lock = threading.Lock()
        self._infer_lock = threading.Lock()          # one forward pass at a time: voice scoring and shadowing share the model
        self._model = None
        self._tokenizer = None
        self._extractor = None
        self._blank_ids: set = set()

    # ------------------------------------------------------------------ loading
    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            if not Path(self.model_dir).exists():
                raise PronunciationError(f"phoneme model not found at {self.model_dir}; run scripts/download_models.py")
            _configure_espeak()
            import torch
            from transformers import Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC, Wav2Vec2PhonemeCTCTokenizer

            device = self.device or ("mps" if torch.backends.mps.is_available() else "cpu")
            self._tokenizer = Wav2Vec2PhonemeCTCTokenizer.from_pretrained(self.model_dir)
            self._extractor = Wav2Vec2FeatureExtractor.from_pretrained(self.model_dir)
            self._model = Wav2Vec2ForCTC.from_pretrained(self.model_dir).to(device).eval()
            self._device = device
            tok = self._tokenizer
            self._blank_ids = {i for i in (tok.pad_token_id, tok.unk_token_id, tok.bos_token_id, tok.eos_token_id) if i is not None}
            delimiter = getattr(tok, "word_delimiter_token", None)
            if delimiter:
                self._blank_ids.add(tok.convert_tokens_to_ids(delimiter))

    # ------------------------------------------------------------------ expected phonemes
    def expected(self, words: List[str]) -> List[Tuple[str, List[str]]]:
        out = []
        for word in words:
            phones = self._tokenizer.phonemize(word.lower(), phonemizer_lang="en-us")
            tokens = [normalize(t) for t in phones.split()]
            out.append((word, [t for t in tokens if t]))
        return out

    # ------------------------------------------------------------------ recognition
    def recognize(self, samples: np.ndarray) -> List[str]:
        import torch

        inputs = self._extractor(samples, sampling_rate=SAMPLE_RATE, return_tensors="pt")
        with self._infer_lock, torch.inference_mode():
            logits = self._model(inputs.input_values.to(self._device)).logits
        ids = logits.argmax(dim=-1)[0].cpu().tolist()
        phones: List[str] = []
        previous = None
        for token_id in ids:                         # CTC greedy decode: collapse repeats, drop blanks
            if token_id != previous and token_id not in self._blank_ids:
                token = self._tokenizer.convert_ids_to_tokens(token_id)
                if token:
                    phones.append(token)
            previous = token_id
        return phones

    def recognise_samples(self, samples: np.ndarray) -> List[str]:
        self.load()
        peak = float(np.max(np.abs(samples))) or 1.0 if len(samples) else 1.0
        samples = samples / peak * 0.9 if peak < 0.2 else samples          # quiet recordings: bring the level up
        return self.recognize(samples)

    def recognise_phonemes_blocking(self, pcm16: bytes) -> List[str]:
        """Phonemes heard in the audio so far (used for live partial results; no length limits except a tiny minimum)."""
        samples = pcm16_to_float32(pcm16[: len(pcm16) // 2 * 2])
        if len(samples) < SAMPLE_RATE * 0.1:
            return []
        return self.recognise_samples(samples)

    async def recognise_phonemes(self, pcm16: bytes) -> List[str]:
        return await asyncio.to_thread(self.recognise_phonemes_blocking, pcm16)

    def score_blocking(self, pcm16: bytes, reference: str) -> dict:
        words = split_words(reference)
        if not words:
            raise PronunciationError("reference text has no English words")
        samples = pcm16_to_float32(pcm16)
        seconds = len(samples) / SAMPLE_RATE
        if seconds < MIN_SECONDS:
            raise PronunciationError("audio is too short")
        if seconds > MAX_SECONDS:
            raise PronunciationError(f"audio is longer than {MAX_SECONDS}s")
        heard = self.recognise_samples(samples)
        overall, results = score_words(self.expected(words), heard)
        return {
            "score": overall,
            "duration": round(seconds, 2),
            "heard": " ".join(heard),
            "words": [{"word": r.word, "score": r.score, "tip": r.tip,
                       "phonemes": [{"expected": p.expected, "heard": p.heard, "ok": p.ok} for p in r.phonemes]}
                      for r in results],
        }

    async def score(self, pcm16: bytes, reference: str) -> dict:
        return await asyncio.to_thread(self.score_blocking, pcm16, reference)
