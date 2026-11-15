"""Vietnamese text-to-speech with Piper (small, fast, runs on CPU on both machines)."""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import AsyncIterator

import numpy as np

from .audio_utils import chunk_pcm, float32_to_pcm16, pcm16_to_float32, resample
from .base import OUTPUT_SAMPLE_RATE, BackendUnavailable, TTSBackend


class PiperTTS(TTSBackend):
    def __init__(self, model_path: str):
        self.model_path = Path(model_path)
        self._voice = None
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="tts-vi")

    def _load(self):
        if self._voice is None:
            try:
                from piper import PiperVoice
            except ImportError as exc:
                raise BackendUnavailable("piper-tts is not installed (pip install -r requirements-mac.txt)") from exc
            if not self.model_path.is_file():
                raise BackendUnavailable(f"Piper voice missing: {self.model_path} (run scripts/download_models.py)")
            self._voice = PiperVoice.load(str(self.model_path))
        return self._voice

    def _render(self, text: str, speed: float) -> bytes:
        from piper import SynthesisConfig
        voice = self._load()
        config = SynthesisConfig(length_scale=1.0 / max(0.5, speed))
        parts = [chunk.audio_int16_bytes for chunk in voice.synthesize(text, syn_config=config)]
        rate = voice.config.sample_rate
        audio = pcm16_to_float32(b"".join(parts)) if parts else np.zeros(0, dtype=np.float32)
        return float32_to_pcm16(resample(audio, rate, OUTPUT_SAMPLE_RATE))

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        pcm = await asyncio.get_running_loop().run_in_executor(self._pool, self._render, text, speed)
        for piece in chunk_pcm(pcm):
            yield piece

    async def warmup(self) -> None:
        await asyncio.get_running_loop().run_in_executor(self._pool, self._render, "Xin chào.", 1.0)
