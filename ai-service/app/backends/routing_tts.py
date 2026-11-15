"""One TTSBackend that sends each sentence to the engine for its language."""
from __future__ import annotations

import asyncio
from typing import AsyncIterator, Dict

from .base import TTSBackend


class RoutingTTS(TTSBackend):
    def __init__(self, engines: Dict[str, TTSBackend], fallback: str = "en"):
        self.engines, self.fallback = engines, fallback

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        engine = self.engines.get(lang) or self.engines[self.fallback]
        async for chunk in engine.synthesize(text, lang, voice, speed):
            yield chunk

    async def warmup(self) -> None:
        await asyncio.gather(*(e.warmup() for e in self.engines.values()), return_exceptions=True)
