"""One TTSBackend that sends each sentence to the engine for its language."""
from __future__ import annotations

import asyncio
from typing import AsyncIterator, Dict

from .base import TTSBackend


class RoutingTTS(TTSBackend):
    def __init__(self, engines: Dict[str, TTSBackend], fallback: str = "en", default_voice: str = ""):
        self.engines, self.fallback, self.default_voice = engines, fallback, default_voice

    def owns_voice(self, voice: str) -> bool:
        return any(e.owns_voice(voice) for e in self.engines.values())

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        engine = self.engines.get(lang) or self.engines[self.fallback]
        # The assistant's own voice (a custom voice) speaks every language; it is the default unless the learner picks another.
        wanted = voice or self.default_voice
        for candidate in self.engines.values():
            if wanted and candidate.owns_voice(wanted):
                engine, voice = candidate, wanted
                break
        async for chunk in engine.synthesize(text, lang, voice, speed):
            yield chunk

    async def warmup(self) -> None:
        await asyncio.gather(*(e.warmup() for e in self.engines.values()), return_exceptions=True)
        if self.default_voice and self.owns_voice(self.default_voice):   # enrol the assistant's voice before the first turn
            try:
                async for _ in self.synthesize("Xin chào.", "vi", "", 1.0):
                    pass
            except Exception:  # a broken reference must not stop the service from starting
                pass
