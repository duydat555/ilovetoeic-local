"""English text-to-speech with Kokoro-82M through kokoro-onnx (same backend on Mac and Windows)."""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import AsyncIterator

from .audio_utils import chunk_pcm, float32_to_pcm16, resample
from .base import OUTPUT_SAMPLE_RATE, BackendUnavailable, TTSBackend


class KokoroTTS(TTSBackend):
    def __init__(self, model_path: str, voices_path: str, default_voice: str = "am_michael"):
        self.model_path, self.voices_path, self.default_voice = Path(model_path), Path(voices_path), default_voice
        self._engine = None
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="tts-en")

    def _load(self):
        if self._engine is None:
            try:
                from kokoro_onnx import Kokoro
            except ImportError as exc:
                raise BackendUnavailable("kokoro-onnx is not installed (pip install -r requirements-mac.txt)") from exc
            for path in (self.model_path, self.voices_path):
                if not path.is_file():
                    raise BackendUnavailable(f"Kokoro file missing: {path} (run scripts/download_models.py)")
            self._engine = Kokoro(str(self.model_path), str(self.voices_path))
        return self._engine

    def _render(self, text: str, voice: str, speed: float) -> bytes:
        engine = self._load()
        voice = voice or self.default_voice
        accent = "en-gb" if voice.startswith("b") else "en-us"   # bf_/bm_ voices are British
        samples, rate = engine.create(text, voice=voice, speed=speed, lang=accent)
        return float32_to_pcm16(resample(samples, rate, OUTPUT_SAMPLE_RATE))

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        pcm = await asyncio.get_running_loop().run_in_executor(self._pool, self._render, text, voice, speed)
        for piece in chunk_pcm(pcm):
            yield piece

    async def warmup(self) -> None:
        await asyncio.get_running_loop().run_in_executor(self._pool, self._render, "Hello.", self.default_voice, 1.0)
