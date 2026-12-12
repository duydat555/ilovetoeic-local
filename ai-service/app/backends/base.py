"""Interfaces every AI capability sits behind.

Voice code only talks to these, so Mac (MLX/Metal) and Windows (CUDA/CPU)
backends are interchangeable via the profile config.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import AsyncIterator, Dict, List, Optional

# Audio contract used end to end.
INPUT_SAMPLE_RATE = 16000   # mic -> server, PCM16 mono
OUTPUT_SAMPLE_RATE = 24000  # server -> speaker, PCM16 mono

Message = Dict[str, str]  # {"role": "system"|"user"|"assistant", "content": str}


class BackendUnavailable(RuntimeError):
    """A backend's library or model is not installed on this machine."""


@dataclass
class STTResult:
    text: str
    language: str  # "en" | "vi" | other ISO code
    duration: float = 0.0
    # Words the recognizer was unsure about, as (word, probability 0..1). Only filled when asked for.
    # A hint that a word may have been mispronounced or unclear, never proof.
    uncertain_words: List[tuple] = field(default_factory=list)
    clarity: Optional[float] = None   # mean word probability, None when not measured
    # [{'word','start','end'}] seconds, only when word_confidence was asked for (Whisper computes them anyway).
    words: List[dict] = field(default_factory=list)


class LLMBackend(ABC):
    @abstractmethod
    def stream(self, messages: List[Message], **options) -> AsyncIterator[str]:
        """Yield text deltas as the model produces them."""

    @abstractmethod
    async def complete(self, messages: List[Message], json_schema: Optional[dict] = None, **options) -> str:
        """Single non-streaming answer; json_schema constrains the output."""

    async def warmup(self) -> None:  # optional
        return None

    async def embed(self, texts: List[str]) -> List[List[float]]:
        """Text embeddings for semantic search. Optional: backends without an embedding model say so."""
        raise BackendUnavailable("this backend has no embedding model")

    async def prime(self, messages: List[Message]) -> None:
        """Optional: let the model digest a prompt prefix ahead of time (prompt caching)."""
        return None


class STTBackend(ABC):
    @abstractmethod
    async def transcribe(self, pcm16: bytes, sample_rate: int = INPUT_SAMPLE_RATE,
                         language: Optional[str] = None, word_confidence: bool = False) -> STTResult:
        """word_confidence=True also fills uncertain_words/clarity (slower: ~0.3 s extra per utterance)."""
        ...

    async def transcribe_words(self, pcm16: bytes, language: Optional[str] = None) -> dict:
        """Long-form transcription with word timings: {"language": "en", "words": [{"word", "start", "end"}]}."""
        raise BackendUnavailable("this STT backend cannot produce word timings")

    async def warmup(self) -> None:
        return None


class TTSBackend(ABC):
    @abstractmethod
    def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        """Yield PCM16 mono chunks at OUTPUT_SAMPLE_RATE."""

    def owns_voice(self, voice: str) -> bool:
        """True when this engine has a custom voice of that name (it then speaks any language in that voice)."""
        return False

    async def warmup(self) -> None:
        return None


class VADBackend(ABC):
    """Stateful, one instance per voice session."""

    @abstractmethod
    def process(self, pcm16: bytes) -> List[str]:
        """Feed audio of any length. Returns events: 'speech_start' / 'speech_end'."""

    @abstractmethod
    def reset(self) -> None:
        ...
