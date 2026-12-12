"""Deterministic in-memory backends for tests and for running the UI without any model."""
from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator, Callable, List, Optional

from .base import INPUT_SAMPLE_RATE, LLMBackend, Message, STTBackend, STTResult, TTSBackend, VADBackend


class FakeLLM(LLMBackend):
    def __init__(self, reply: str | Callable[[List[Message]], str] = "Hello there. How can I help you today?",
                 delay: float = 0.0, summary: Optional[dict] = None):
        self.reply = reply
        self.delay = delay
        self.summary = summary or {"mistakes": [], "new_words": [], "tip": ""}
        self.calls: List[List[Message]] = []
        self.primed: List[List[Message]] = []

    async def prime(self, messages: List[Message]) -> None:
        self.primed.append(messages)

    async def stream(self, messages: List[Message], **options) -> AsyncIterator[str]:
        self.calls.append(messages)
        text = self.reply(messages) if callable(self.reply) else self.reply
        for word in text.split(" "):
            if self.delay:
                await asyncio.sleep(self.delay)
            yield word + " "

    async def complete(self, messages: List[Message], json_schema: Optional[dict] = None, **options) -> str:
        return json.dumps(self.summary)

    async def embed(self, texts: List[str]) -> List[List[float]]:
        """Bag-of-words hashing: texts that share words get similar vectors, which is enough to test search."""
        import hashlib
        out = []
        for text in texts:
            vec = [0.0] * 64
            for word in text.lower().split():
                vec[int(hashlib.md5(word.encode()).hexdigest(), 16) % 64] += 1.0
            out.append(vec)
        return out


class FakeSTT(STTBackend):
    async def transcribe_words(self, pcm16: bytes, language: Optional[str] = None) -> dict:
        """Evenly spaced words over the audio: enough for tests of everything built on top."""
        words = str(self.text if isinstance(self.text, str) else "hello world").split()
        seconds = max(len(pcm16) / 32000, 0.1)
        step = seconds / max(len(words), 1)
        return {"language": self.language, "words": [
            {"word": " " + w, "start": i * step, "end": (i + 1) * step - 0.05} for i, w in enumerate(words)]}

    def __init__(self, text: str | Callable[[bytes], str] = "Hello", language: str = "en", delay: float = 0.0,
                 uncertain: Optional[List[tuple]] = None, words: Optional[List[dict]] = None):
        self.text, self.language, self.delay = text, language, delay
        self.words = words   # canned word timings returned when word_confidence is requested
        self.uncertain = uncertain or []
        self.calls: List[int] = []
        self.word_confidence_requests: List[bool] = []
        self.languages: List[Optional[str]] = []

    async def transcribe(self, pcm16: bytes, sample_rate: int = INPUT_SAMPLE_RATE,
                         language: Optional[str] = None, word_confidence: bool = False) -> STTResult:
        self.calls.append(len(pcm16))
        self.word_confidence_requests.append(word_confidence)
        self.languages.append(language)
        if self.delay:
            await asyncio.sleep(self.delay)
        text = self.text(pcm16) if callable(self.text) else self.text
        return STTResult(text=text, language=self.language, duration=len(pcm16) / (sample_rate * 2),
                         uncertain_words=list(self.uncertain) if word_confidence else [],
                         clarity=0.4 if word_confidence and self.uncertain else None,
                         words=list(self.words) if word_confidence and self.words else [])


class FakeTTS(TTSBackend):
    def __init__(self, chunk_delay: float = 0.0, chunks_per_sentence: int = 3):
        self.chunk_delay = chunk_delay
        self.chunks_per_sentence = chunks_per_sentence
        self.synthesized: List[tuple] = []

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        self.synthesized.append((text, lang, voice, speed))
        for _ in range(self.chunks_per_sentence):
            if self.chunk_delay:
                await asyncio.sleep(self.chunk_delay)
            yield b"\x01\x00" * 240


class ScriptedVAD(VADBackend):
    """Emits events when it sees marker bytes, so tests control turn-taking exactly.

    A chunk starting with b'S' means speech_start, b'E' means speech_end.
    """

    def process(self, pcm16: bytes) -> List[str]:
        if pcm16[:1] == b"S":
            return ["speech_start"]
        if pcm16[:1] == b"E":
            return ["speech_end"]
        return []

    def reset(self) -> None:
        return None
