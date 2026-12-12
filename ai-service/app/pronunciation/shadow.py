"""Realtime shadowing: score the learner's voice against a sentence while they are still speaking.

Transport-agnostic (the WebSocket glue is in app.main). Contract: docs/agents/shadowing.md section 1.

- Audio is PCM16 mono 16 kHz. All timing is AUDIO time (bytes received), never the wall clock, so a client that
  streams faster or slower than real time behaves the same.
- A `partial` is computed in a worker thread from the audio so far (only the last WINDOW_SECONDS when the turn is
  long) and delivered through `emit`. While one is running new ones are skipped, never queued.
- `final` uses the full PhonemeScorer.score on the whole turn, so it equals POST /pronunciation/score.
"""
from __future__ import annotations

import asyncio
import os
import time
from typing import Awaitable, Callable, Dict, List, Optional

from ..backends.base import INPUT_SAMPLE_RATE, VADBackend
from .align import PASS_SCORE, align_prefix
from .scorer import MAX_SECONDS, MIN_SECONDS, PronunciationError, split_words

BYTES_PER_SECOND = INPUT_SAMPLE_RATE * 2
PARTIAL_INTERVAL = 0.35      # seconds of audio between partial results
WINDOW_SECONDS = 10.0        # a partial looks at no more than the last 10 s
TIMEOUT_SECONDS = 12.0       # no speech start within this much audio -> timeout
MAX_TEXT_CHARS = 400
DEBUG = bool(os.environ.get("SHADOW_DEBUG"))   # log how long each partial pass takes

Emit = Callable[[dict], Awaitable[None]]


class ShadowSession:
    def __init__(self, scorer, vad_factory: Callable[[], VADBackend], emit: Optional[Emit] = None, *,
                 partial_interval: float = PARTIAL_INTERVAL, window_seconds: float = WINDOW_SECONDS,
                 timeout_seconds: float = TIMEOUT_SECONDS, max_seconds: float = MAX_SECONDS):
        self.scorer = scorer
        self.emit = emit
        self.partial_interval = partial_interval
        self.window_seconds = window_seconds
        self.timeout_seconds = timeout_seconds
        self.max_seconds = max_seconds
        self._vad = vad_factory()
        self._turn = 0
        self._reset()

    def _reset(self) -> None:
        self.active = False
        self.text = ""
        self.words: List[str] = []
        self.expected: List[List[str]] = []
        self.buffer = bytearray()
        self.started = False                 # the VAD has heard speech in this turn
        self._last_partial_at = -1e9         # audio seconds when the last partial pass began
        self._inflight: Optional[asyncio.Task] = None
        self._last_words: Dict[int, dict] = {}
        self._vad.reset()

    @property
    def audio_seconds(self) -> float:
        return len(self.buffer) / BYTES_PER_SECOND

    # ------------------------------------------------------------------ control
    async def start(self, text: str) -> dict:
        self.cancel()
        text = (text or "").strip()
        words = split_words(text)
        if not words or len(text) > MAX_TEXT_CHARS:
            return {"type": "error", "message": f"text must be 1-{MAX_TEXT_CHARS} characters with English words"}
        try:
            expected = await asyncio.to_thread(self.scorer.expected, words)
        except Exception as exc:  # noqa: BLE001  espeak/tokenizer problems must not kill the connection
            return {"type": "error", "message": f"cannot prepare the sentence: {exc}"[:200]}
        self.text, self.words, self.expected = text, words, [list(phones) for _, phones in expected]
        self.active = True
        return {"type": "ready"}

    def cancel(self) -> None:
        self._turn += 1                      # a partial still running is now stale and will not be emitted
        self._reset()

    async def on_audio(self, pcm: bytes) -> List[dict]:
        """Feed one binary frame. Returns the events that are ready now (`final` or `timeout`); partials go to `emit`."""
        if not self.active or not pcm:
            return []
        room = int(self.max_seconds * BYTES_PER_SECOND) - len(self.buffer)
        pcm = pcm[: max(0, room)]
        pcm = pcm[: len(pcm) // 2 * 2]
        if pcm:
            self.buffer.extend(pcm)
            for event in self._vad.process(pcm):
                if event == "speech_start":
                    self.started = True
                elif event == "speech_end" and self.started:
                    return [await self._finish()]
        seconds = self.audio_seconds
        if seconds >= self.max_seconds - 1e-9:
            return [await self._finish()]
        if not self.started:
            if seconds >= self.timeout_seconds:
                self.cancel()
                return [{"type": "timeout"}]
            return []
        if seconds - self._last_partial_at >= self.partial_interval and self._inflight is None:
            self._last_partial_at = seconds
            self._inflight = asyncio.create_task(self._partial(self._turn, bytes(self.buffer)))
        return []

    async def stop(self) -> dict:
        if not self.active:
            return {"type": "error", "message": "no active turn"}
        return await self._finish()

    # ------------------------------------------------------------------ results
    async def _partial(self, turn: int, pcm: bytes) -> None:
        try:
            windowed = len(pcm) > self.window_seconds * BYTES_PER_SECOND
            if windowed:
                pcm = pcm[-int(self.window_seconds * BYTES_PER_SECOND):]
            began = time.perf_counter()
            heard = await self.scorer.recognise_phonemes(pcm)
            if DEBUG:
                print(f"[shadow] partial pass over {len(pcm) / BYTES_PER_SECOND:.2f}s of audio took {(time.perf_counter() - began) * 1000:.0f} ms")
            if turn != self._turn:
                return
            cursor, words = align_prefix(self.words, self.expected, heard, free_head=windowed)
            out = []
            for i, w in enumerate(words):
                if w.state == "skipped":                       # outside the window: keep what we knew
                    out.append(self._last_words.get(i) or {"i": i, "word": w.word, "state": "ok", "score": None})
                else:
                    out.append({"i": i, "word": w.word, "state": w.state, "score": w.score})
            self._last_words = {w["i"]: w for w in out}
            event = {"type": "partial", "cursor": cursor, "heard": " ".join(heard), "words": out}
            if self.emit is not None and turn == self._turn:
                await self.emit(event)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001  a failed partial is skipped; the final still works
            print(f"[shadow] partial failed: {type(exc).__name__}: {exc}")
        finally:
            if turn == self._turn:
                self._inflight = None

    async def _finish(self) -> dict:
        pcm, words, text = bytes(self.buffer), self.words, self.text
        self.cancel()                                          # the turn is over: late partials are dropped
        seconds = len(pcm) / BYTES_PER_SECOND
        try:
            if seconds < MIN_SECONDS:
                raise PronunciationError("audio is too short")
            result = await self.scorer.score(pcm, text)
        except PronunciationError:
            return {"type": "final", "score": 0, "duration": round(seconds, 2), "heard": "",
                    "words": [{"i": i, "word": w, "state": "bad", "score": 0, "tip": "", "phonemes": []}
                              for i, w in enumerate(words)]}
        except Exception as exc:  # noqa: BLE001
            return {"type": "error", "message": f"scoring failed: {exc}"[:200]}
        scored = result.get("words") or []
        out = []
        for i, w in enumerate(words):
            r = scored[i] if i < len(scored) else {}
            score = int(r.get("score") or 0)
            out.append({"i": i, "word": r.get("word", w), "state": "ok" if score >= PASS_SCORE else "bad", "score": score,
                        "tip": r.get("tip", ""), "phonemes": r.get("phonemes", [])})
        return {"type": "final", "score": int(result.get("score") or 0), "duration": result.get("duration", round(seconds, 2)),
                "heard": result.get("heard", ""), "words": out}
