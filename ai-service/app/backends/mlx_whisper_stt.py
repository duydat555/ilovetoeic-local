"""Speech-to-text with mlx-whisper (Apple Silicon). Multilingual: Vietnamese and English in one model."""
from __future__ import annotations

import asyncio
import importlib
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from ..voice.lang import detect_lang, has_cjk
from .audio_utils import pcm16_to_float32, resample
from .base import INPUT_SAMPLE_RATE, BackendUnavailable, STTBackend, STTResult

WHISPER_RATE = 16000


UNCERTAIN_BELOW = 0.5      # a word the model gave under 50% is worth a second look
MIN_WORD_LETTERS = 3       # skip "a", "to", "of": short function words are noisy
MAX_UNCERTAIN = 4


def weak_words(result: dict) -> tuple:
    """(lowest-probability real words, mean probability) from a word_timestamps result."""
    words = [w for segment in result.get("segments", []) for w in segment.get("words", [])]
    probabilities = [float(w.get("probability", 1.0)) for w in words]
    clarity = sum(probabilities) / len(probabilities) if probabilities else None
    weak = []
    for word in words:
        text = "".join(ch for ch in word.get("word", "") if ch.isalpha())
        probability = float(word.get("probability", 1.0))
        if len(text) >= MIN_WORD_LETTERS and probability < UNCERTAIN_BELOW:
            weak.append((text, round(probability, 2)))
    weak.sort(key=lambda item: item[1])
    return weak[:MAX_UNCERTAIN], clarity


class MlxWhisperSTT(STTBackend):
    def __init__(self, model: str = "mlx-community/whisper-large-v3-turbo"):
        self.model = model
        # MLX is not safe to drive from several threads at once: one worker, requests queue up.
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stt")

    def _restricted_language(self, audio) -> str:
        """Choose between English and Vietnamese only. Whisper's own guess is unreliable on short speech
        (measured: "Ừm." came out as Korean 0.64, which then gets transcribed as Korean/Chinese text)."""
        import mlx.core as mx
        transcribe_module = importlib.import_module("mlx_whisper.transcribe")
        audio_module = importlib.import_module("mlx_whisper.audio")
        model = transcribe_module.ModelHolder.get_model(self.model, mx.float16)
        mel = audio_module.log_mel_spectrogram(audio, n_mels=model.dims.n_mels, padding=audio_module.N_SAMPLES)
        segment = audio_module.pad_or_trim(mel[: audio_module.N_FRAMES], audio_module.N_FRAMES, axis=-2).astype(mx.float16)
        _, probabilities = model.detect_language(segment)
        probabilities = probabilities if isinstance(probabilities, dict) else probabilities[0]
        return "vi" if probabilities.get("vi", 0.0) >= probabilities.get("en", 0.0) else "en"

    def _transcribe_blocking(self, audio, language: Optional[str], word_confidence: bool) -> dict:
        result = self._run(audio, language, word_confidence)
        if language is None and (result.get("language") not in ("en", "vi") or has_cjk(result.get("text") or "")):
            # Common path stays fast; only a surprising language costs a second pass (~0.5 s).
            result = self._run(audio, self._restricted_language(audio), word_confidence)
        return result

    def _run(self, audio, language: Optional[str], word_confidence: bool) -> dict:
        try:
            import mlx_whisper
        except ImportError as exc:
            raise BackendUnavailable("mlx-whisper is not installed (pip install -r requirements-mac.txt)") from exc
        return mlx_whisper.transcribe(
            audio, path_or_hf_repo=self.model, language=language, temperature=0.0,
            condition_on_previous_text=False, no_speech_threshold=0.6, compression_ratio_threshold=2.4,
            word_timestamps=word_confidence, verbose=None,
        )

    async def transcribe(self, pcm16: bytes, sample_rate: int = INPUT_SAMPLE_RATE,
                         language: Optional[str] = None, word_confidence: bool = False) -> STTResult:
        audio = pcm16_to_float32(pcm16)
        if sample_rate != WHISPER_RATE:
            audio = resample(audio, sample_rate, WHISPER_RATE)
        result = await asyncio.get_running_loop().run_in_executor(
            self._pool, self._transcribe_blocking, audio, language, word_confidence)
        text = (result.get("text") or "").strip()
        if has_cjk(text):          # still Chinese/Korean/Japanese after the retry: treat as noise, never show it
            text = ""
        detected = result.get("language") or ""
        # The learner speaks English or Vietnamese. Noise can make Whisper guess another language.
        lang = detected if detected in ("en", "vi") else detect_lang(text)
        uncertain, clarity, timings = ([], None, [])
        if word_confidence:
            uncertain, clarity = weak_words(result)
            for segment in result.get("segments", []):
                for word in segment.get("words", []):
                    if str(word.get("word", "")).strip() and "start" in word and "end" in word:
                        timings.append({"word": word["word"], "start": float(word["start"]), "end": float(word["end"])})
        return STTResult(text=text, language=lang, duration=len(audio) / WHISPER_RATE,
                         uncertain_words=uncertain, clarity=clarity, words=timings if text else [])

    async def transcribe_words(self, pcm16: bytes, language: Optional[str] = None) -> dict:
        """Whole recording at once (podcasts, listening tests). Words carry start/end seconds."""
        audio = pcm16_to_float32(pcm16)
        result = await asyncio.get_running_loop().run_in_executor(
            self._pool, self._transcribe_blocking, audio, language, True)
        words = []
        for segment in result.get("segments", []):
            for word in segment.get("words", []):
                text = word.get("word", "")
                if text.strip() and not has_cjk(text):
                    words.append({"word": text, "start": float(word["start"]), "end": float(word["end"])})
        return {"language": result.get("language") or language or "en", "words": words}

    async def warmup(self) -> None:
        import numpy as np
        try:
            await self.transcribe((np.zeros(WHISPER_RATE, dtype="<i2")).tobytes())
        except BackendUnavailable:
            raise
        except Exception:
            pass
