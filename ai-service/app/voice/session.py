"""One realtime voice conversation: mic audio in, speech and events out.

Pipeline per turn:  VAD (end of speech) -> STT -> LLM stream -> sentence chunker -> TTS per sentence.
TTS of sentence N runs while the LLM is still writing sentence N+1. If the learner starts talking
while the assistant is answering (barge-in), the turn is cancelled immediately.

Wire protocol (JSON text frames unless noted):
  client -> server  {"type":"start","settings":{...}} | {"type":"text","text":"..."} |
                    {"type":"mute","value":bool} | {"type":"interrupt"} | {"type":"end"} |
                    binary frame = PCM16 mono 16 kHz
  server -> client  {"type":"state","value":...} | {"type":"transcript","final":bool,"text":..,"lang":..,"source":..} |
                    {"type":"assistant_delta","text":..,"seq":n} | {"type":"audio_start","seq":n,"lang":..} |
                    {"type":"audio_end","seq":n} | {"type":"interrupted"} | {"type":"error","code":..,"message":..} |
                    {"type":"summary",...} ; binary frame = 4-byte big-endian seq + PCM16 mono 24 kHz
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import struct
import time
from typing import Awaitable, Callable, Dict, List, Optional

from ..backends.base import (
    INPUT_SAMPLE_RATE,
    BackendUnavailable,
    LLMBackend,
    Message,
    STTBackend,
    TTSBackend,
    VADBackend,
)
from ..text.tasks import run_task
from .chunker import SentenceChunker
from .fluency import fluency_stats
from .lang import detect_lang, has_cjk, strip_cjk
from .missions import Missions, matched_phrases
from .prompts import (HUB_KINDS, SUMMARY_INSTRUCTION, SUMMARY_SCHEMA, build_system_prompt,
                      pronunciation_hint)
from .report import build_report
from .sounds import aggregate_weak_sounds, pronunciation_score_0_5

log = logging.getLogger(__name__)

SendJson = Callable[[dict], Awaitable[None]]
SendBytes = Callable[[bytes], Awaitable[None]]

BYTES_PER_SECOND = INPUT_SAMPLE_RATE * 2
PREROLL_BYTES = int(0.35 * BYTES_PER_SECOND)
MAX_UTTERANCE_BYTES = 30 * BYTES_PER_SECOND
MIN_UTTERANCE_SECONDS = 0.30
SUMMARY_TIMEOUT_SECONDS = 75
REPORT_TIMEOUT_SECONDS = 100
SIDE_TASK_TIMEOUT_SECONDS = 45
MAX_PRONUNCIATION_SAMPLES = 10   # phoneme scoring costs CPU/GPU: a long session is sampled, not scored in full
MIN_PRONUNCIATION_SECONDS = 0.8
DAILY_MAX_TURNS = 3
DAILY_MAX_SPEAKING_SECONDS = 75

# Whisper tends to invent these on silence or noise.
_HALLUCINATIONS = {
    "you", "thank you", "thanks", "thanks for watching", "thank you for watching", "bye", "okay",
    "cảm ơn các bạn đã theo dõi", "hẹn gặp lại các bạn trong những video tiếp theo",
}


def _scrub(value):
    """Remove CJK characters from every string in a parsed JSON value."""
    if isinstance(value, str):
        return strip_cjk(value).strip()
    if isinstance(value, list):
        return [_scrub(item) for item in value]
    if isinstance(value, dict):
        return {key: _scrub(item) for key, item in value.items()}
    return value


def _norm(text: str) -> str:
    return re.sub(r"[^\w\s]", "", text.lower()).strip()


class VoiceSession:
    def __init__(self, llm: LLMBackend, stt: STTBackend, tts: TTSBackend, vad: VADBackend,
                 send_json: SendJson, send_bytes: SendBytes,
                 max_history_chars: int = 6000, max_session_seconds: int = 900, tutor=None, scorer=None):
        self.llm, self.stt, self.tts, self.vad = llm, stt, tts, vad
        self._send_json, self._send_bytes = send_json, send_bytes
        self.max_history_chars = max_history_chars
        self.max_session_seconds = max_session_seconds
        self.tutor = tutor
        self.scorer = scorer

        # Speaking Hub state (all empty/off for the classic Voice modes).
        self.kind = "talk"
        self.hub = False
        self.plan: Dict = {}
        self.missions = Missions([])
        self._rescue = False
        self._learner_turns: List[dict] = []
        self._pron_words: List[dict] = []
        self._pron_started = 0
        self._pron_tasks: set = set()
        self._side_task: Optional[asyncio.Task] = None
        self._side_phase = ""
        self._help_pending = False

        self.state = "idle"
        self.started = False
        self.ended = False
        self.muted = False
        self.settings: Dict = {}
        self.history: List[Message] = []
        self.turns = 0

        self._started_at = 0.0
        self._turn_task: Optional[asyncio.Task] = None
        self._audio_started = False
        self._carry = b""
        self._in_speech = False
        self._utterance = bytearray()
        self._preroll: List[bytes] = []
        self._preroll_len = 0

    # ------------------------------------------------------------------ helpers
    async def _set_state(self, value: str) -> None:
        if value != self.state:
            self.state = value
            await self._send_json({"type": "state", "value": value})

    def _pronunciation_feedback(self) -> bool:
        """Coach pronunciation by default in the modes where the learner practises speaking English."""
        explicit = self.settings.get("pronunciation_feedback")
        if isinstance(explicit, bool):
            return explicit
        return self.settings.get("mode", "assistant") in ("speaking", "roleplay", "examiner")

    def _stt_language(self) -> Optional[str]:
        """English-practice modes listen for English. Left to guess, Whisper hears an accented learner as
        Vietnamese, and then there is nothing to coach."""
        explicit = self.settings.get("stt_language")
        if explicit:
            return explicit
        if self._rescue:
            return None   # the learner is about to speak Vietnamese: let Whisper detect it
        if self.hub and self.kind != "talk":
            return "en"
        return "en" if self.settings.get("mode", "assistant") in ("speaking", "roleplay", "examiner") else None

    def _want_words(self) -> bool:
        """Word timings (fluency) and confidences come from one Whisper pass; ask for them when they are used."""
        return self._pronunciation_feedback() or (self.hub and self.kind != "talk")

    def _system_prompt(self, rescue: bool = False, wrap_up: bool = False) -> str:
        s = self.settings
        return build_system_prompt(s.get("mode", "assistant"), s.get("persona", "friendly"),
                                   s.get("correction", "summary"), s.get("scenario"), s.get("user_brief"),
                                   kind=self.kind, plan=self.plan, rescue=rescue, wrap_up=wrap_up)

    def _turn_busy(self) -> bool:
        return self._turn_task is not None and not self._turn_task.done()

    def _should_wrap_up(self) -> bool:
        """Daily challenge and debate end by themselves: the AI gets told this is its closing turn."""
        turns = len(self._learner_turns)
        if self.kind == "daily":
            spoken = sum(t.get("seconds") or 0 for t in self._learner_turns)
            return turns >= DAILY_MAX_TURNS or spoken >= DAILY_MAX_SPEAKING_SECONDS
        if self.kind == "debate":
            stance = self.plan.get("stance") if isinstance(self.plan.get("stance"), dict) else {}
            try:
                rounds = max(1, min(12, int(stance.get("max_rounds", 6))))
            except (TypeError, ValueError):
                rounds = 6
            return turns >= rounds
        return False

    def _trimmed_history(self) -> List[Message]:
        kept: List[Message] = []
        total = 0
        for msg in reversed(self.history):
            total += len(msg["content"])
            if total > self.max_history_chars and kept:
                break
            kept.append(msg)
        return list(reversed(kept))

    def _voice_for(self, lang: str) -> str:
        voices = self.settings.get("voices") or {}
        return voices.get(lang, "")

    def _expired(self) -> bool:
        return self.started and time.monotonic() - self._started_at > self.max_session_seconds

    # ------------------------------------------------------------------ inbound
    async def handle_json(self, msg: dict) -> None:
        kind = msg.get("type")
        if kind == "start":
            await self._start(msg.get("settings") or {})
        elif not self.started or self.ended:
            return
        elif kind == "text":
            text = str(msg.get("text", "")).strip()
            if text:
                await self._cancel_turn(announce=self.state in ("thinking", "ai-speaking"))
                self._cancel_side()
                await self._send_json({"type": "transcript", "final": True, "text": text,
                                       "lang": detect_lang(text), "source": "text"})
                self._turn_task = asyncio.create_task(self._respond(text))
        elif kind == "mute":
            self.muted = bool(msg.get("value"))
            if self.muted:
                self._reset_capture()
                self.vad.reset()
            if self.state in ("listening", "user-speaking", "muted"):
                await self._set_state("muted" if self.muted else "listening")
        elif kind == "help":
            await self._request_help()
        elif kind == "rescue":
            self._rescue = bool(msg.get("on"))
            await self._send_json({"type": "rescue_ack", "on": self._rescue})
        elif kind == "interrupt":
            await self._cancel_turn(announce=True)
        elif kind == "end":
            await self.finish()

    async def handle_audio(self, data: bytes) -> None:
        if not self.started or self.ended or self.muted:
            return
        if self._expired():
            await self._send_json({"type": "error", "code": "session_limit",
                                   "message": "Phiên trò chuyện đã đạt giới hạn thời gian."})
            await self.finish()
            return

        events = self.vad.process(data)
        if self._in_speech:
            self._utterance.extend(data)
        else:
            self._preroll.append(data)
            self._preroll_len += len(data)
            while self._preroll_len > PREROLL_BYTES and len(self._preroll) > 1:
                self._preroll_len -= len(self._preroll.pop(0))

        for event in events:
            if event == "speech_start" and not self._in_speech:
                self._in_speech = True
                self._utterance = bytearray(b"".join(self._preroll))
                self._preroll, self._preroll_len = [], 0
                await self._on_speech_start()
            elif event == "speech_end" and self._in_speech:
                await self._on_speech_end()

        if self._in_speech and len(self._utterance) > MAX_UTTERANCE_BYTES:
            await self._on_speech_end()  # never buffer unbounded audio

    # ------------------------------------------------------------------ turn control
    async def _start(self, settings: dict) -> None:
        if self.started:
            return
        self.settings = settings
        kind = settings.get("kind")
        self.hub = kind in HUB_KINDS or isinstance(settings.get("plan"), dict)
        self.kind = kind if kind in HUB_KINDS else "talk"
        self.plan = settings["plan"] if isinstance(settings.get("plan"), dict) else {}
        self.missions = Missions(self.plan.get("goals"))
        # A failover reconnect replays the conversation so the new server keeps the thread.
        for item in (settings.get("history") or [])[-40:]:
            if (isinstance(item, dict) and item.get("role") in ("user", "assistant")
                    and isinstance(item.get("content"), str) and item["content"].strip()):
                self.history.append({"role": item["role"], "content": item["content"][:2000]})
        self.started = True
        self._started_at = time.monotonic()
        # Pre-load the system prompt into the model's cache so the learner's first turn is not the slow one.
        asyncio.create_task(self._prime_prompt())
        await self._set_state("listening")
        if self.missions:
            await self._send_json({"type": "mission_update", "goals": self.missions.payload(), "unlocked": []})
        opening = self.plan.get("opening")
        if isinstance(opening, str) and opening.strip() and not self.history and not self.muted:
            # The character speaks first; barge-in cancels it like any reply.
            self._turn_task = asyncio.create_task(self._respond("", opening=opening.strip()[:300]))

    async def _prime_prompt(self) -> None:
        try:
            await self.llm.prime([{"role": "system", "content": self._system_prompt()}])
        except Exception:
            pass  # purely an optimisation

    def _reset_capture(self) -> None:
        self._in_speech = False
        self._utterance = bytearray()
        self._preroll, self._preroll_len = [], 0

    async def _on_speech_start(self) -> None:
        busy = self._turn_busy()
        if busy:
            await self._cancel_turn(announce=self._audio_started)
        if self._side_phase == "check":
            self._cancel_side()   # a mission check must never hold up the learner's next reply
        await self._set_state("user-speaking")

    async def _on_speech_end(self) -> None:
        audio = self._carry + bytes(self._utterance)
        self._carry = b""
        self._reset_capture()
        if len(audio) / BYTES_PER_SECOND < MIN_UTTERANCE_SECONDS:
            await self._set_state("muted" if self.muted else "listening")
            return
        await self._set_state("thinking")
        self._cancel_side()   # a help request in flight is re-queued and runs after this reply
        self._turn_task = asyncio.create_task(self._process_utterance(audio))

    async def _cancel_turn(self, announce: bool) -> None:
        task = self._turn_task
        self._turn_task = None
        if task is not None and not task.done():
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass
        if announce:
            await self._send_json({"type": "interrupted"})
        if self.state in ("thinking", "ai-speaking"):
            await self._set_state("muted" if self.muted else "listening")

    # ------------------------------------------------------------------ the turn
    async def _process_utterance(self, audio: bytes) -> None:
        self._audio_started = False
        duration = len(audio) / BYTES_PER_SECOND
        rescue = self._rescue
        try:
            result = await self.stt.transcribe(audio, INPUT_SAMPLE_RATE, self._stt_language(),
                                               word_confidence=self._want_words())
        except asyncio.CancelledError:
            if not self._audio_started:
                self._carry = audio  # learner kept talking: merge with their next utterance
            raise
        except Exception as exc:  # STT failure must not kill the session
            await self._send_json({"type": "error", "code": "stt_failed", "message": str(exc)[:200]})
            await self._set_state("listening")
            return

        text = result.text.strip()
        if has_cjk(text):  # whatever the backend, Chinese/Korean/Japanese here is a recognition slip: treat as noise
            text = ""
        if not text or (duration < 1.6 and _norm(text) in _HALLUCINATIONS):
            await self._set_state("muted" if self.muted else "listening")
            return
        await self._send_json({"type": "transcript", "final": True, "text": text,
                               "lang": result.language or detect_lang(text), "source": "voice"})
        # Only English speech is coached; the hint reaches the model for this turn only.
        hint = (pronunciation_hint(result.uncertain_words, result.clarity,
                                   scold=self.settings.get("persona") == "hot_tempered")
                if result.language == "en" and self._pronunciation_feedback() else "")
        lang = result.language or detect_lang(text)
        words = list(getattr(result, "words", None) or [])
        seconds = (float(words[-1]["end"]) - float(words[0]["start"])) if words else duration
        capture = {"text": text, "lang": lang, "seconds": round(seconds, 2) if seconds > 0 else None,
                   "words": words or None, "source": "voice"}
        score_job = None
        if (self.scorer is not None and self._want_words() and lang == "en" and not rescue
                and duration >= MIN_PRONUNCIATION_SECONDS):
            score_job = (audio, text)
        if rescue:
            self._rescue = False   # the flag lasts exactly one learner turn
        await self._respond(text, hint, capture=capture, rescue=rescue, score_job=score_job)

    # ------------------------------------------------------------------ Speaking Hub side work
    def _launch_scoring(self, audio: bytes, text: str) -> None:
        """Score the learner's utterance against its own transcript in the background, while the AI speaks."""
        if self.scorer is None or self._pron_started >= MAX_PRONUNCIATION_SAMPLES:
            return
        self._pron_started += 1

        async def job() -> None:
            try:
                result = await self.scorer.score(audio, text)
            except asyncio.CancelledError:
                raise
            except Exception as exc:   # a scoring failure only means fewer samples
                log.info("pronunciation sample skipped: %s: %s", type(exc).__name__, exc)
                return
            self._pron_words.extend(w for w in (result.get("words") or []) if isinstance(w, dict))

        task = asyncio.create_task(job())
        self._pron_tasks.add(task)
        task.add_done_callback(self._pron_tasks.discard)

    def _cancel_side(self) -> None:
        """Stop mission check / help. A help request is not lost: it is asked again after the next reply."""
        task = self._side_task
        if task is not None and not task.done():
            if self._side_phase == "help":
                self._help_pending = True
            task.cancel()
        self._side_task = None
        self._side_phase = ""

    def _kick_side(self) -> None:
        if self.ended or self._turn_busy() or (self._side_task is not None and not self._side_task.done()):
            return
        if not (self._help_pending or self.missions.needing_llm()):
            return
        self._side_task = asyncio.create_task(self._run_side())

    async def _run_side(self) -> None:
        """Runs only in a gap (nobody is being answered); the learner starting to speak cancels it."""
        try:
            if self._help_pending:
                self._help_pending = False
                await self._do_help()
            await self._do_mission_check()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning("side task failed: %s: %s", type(exc).__name__, exc)
        finally:
            if self._side_task is asyncio.current_task():
                self._side_task, self._side_phase = None, ""

    async def _request_help(self) -> None:
        self._help_pending = True
        if self.state in ("thinking", "ai-speaking") or self._turn_busy():
            return   # runs right after the reply finishes: the LLM handles one request at a time
        self._cancel_side()          # help goes before a pending mission check
        self._help_pending = True
        self._kick_side()

    async def _do_help(self) -> None:
        self._side_phase = "help"
        history = self.history[-6:] or [{"role": "assistant", "content": "(The conversation has just started.)"}]
        data = {"history": history, "level": self.plan.get("level") or 3, "scene": self.plan.get("scene") or ""}
        try:
            result = await asyncio.wait_for(run_task(self.llm, "speak_help", data), SIDE_TASK_TIMEOUT_SECONDS)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning("speak_help failed: %s: %s", type(exc).__name__, exc)
            await self._send_json({"type": "help", "suggestions": [], "error": "help_failed"})
            return
        await self._send_json({"type": "help", "suggestions": result["suggestions"]})

    async def _do_mission_check(self) -> None:
        goals = self.missions.needing_llm()
        if not goals:
            return
        self._side_phase = "check"
        data = {"goals": [{"id": g["id"], "text": g["text"]} for g in goals], "last_turns": self.history[-4:]}
        try:
            result = await asyncio.wait_for(run_task(self.llm, "mission_check", data), SIDE_TASK_TIMEOUT_SECONDS)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.info("mission_check skipped: %s: %s", type(exc).__name__, exc)
            return
        if not self._turn_busy() and self.missions.mark_done(result["done"]):
            await self._mission_changed()

    async def _mission_changed(self) -> None:
        unlocked = self.missions.update_unlocks()
        await self._send_json({"type": "mission_update", "goals": self.missions.payload(), "unlocked": unlocked})

    async def _respond(self, user_text: str, hint: str = "", *, capture: Optional[dict] = None, rescue: bool = False,
                       score_job: Optional[tuple] = None, opening: Optional[str] = None) -> None:
        self._audio_started = False
        wrap_up = False
        if opening is None:
            self.history.append({"role": "user", "content": user_text})
            self.turns += 1
            self._learner_turns.append(capture or {"text": user_text, "lang": detect_lang(user_text), "seconds": None,
                                                   "words": None, "source": "text"})
            wrap_up = self._should_wrap_up()
            if self.missions:
                if self.missions.apply_phrases(user_text):
                    await self._mission_changed()
        await self._set_state("thinking")

        if opening is None and self.tutor is not None and self.settings.get("mode", "assistant") == "assistant":
            reference = await self.tutor.lookup(user_text)
            hint = f"{hint}\n\n{reference}".strip() if reference else hint
        history = self._trimmed_history()
        if hint and history and history[-1]["role"] == "user":
            history = history[:-1] + [{"role": "user", "content": f"{history[-1]['content']}\n\n{hint}"}]
        messages: List[Message] = [{"role": "system", "content": self._system_prompt(rescue, wrap_up)}] + history
        queue: "asyncio.Queue[Optional[str]]" = asyncio.Queue()
        spoken: List[str] = []

        async def produce() -> None:
            chunker = SentenceChunker()
            try:
                async for delta in (self._fixed_line(opening) if opening is not None else self.llm.stream(messages)):
                    # qwen can slip into Chinese mid-sentence; the learner only ever hears and reads en/vi.
                    for sentence in chunker.feed(strip_cjk(delta)):
                        await queue.put(sentence)
                for sentence in chunker.flush():
                    await queue.put(sentence)
            finally:
                await queue.put(None)

        async def consume() -> None:
            seq = 0
            speed = float(self.settings.get("speed", 1.0))
            while True:
                sentence = await queue.get()
                if sentence is None:
                    return
                lang = detect_lang(sentence)
                spoken.append(sentence)
                if not self._audio_started:
                    self._audio_started = True
                    await self._set_state("ai-speaking")
                    if score_job is not None:
                        self._launch_scoring(*score_job)
                await self._send_json({"type": "assistant_delta", "text": sentence, "seq": seq})
                await self._send_json({"type": "audio_start", "seq": seq, "lang": lang})
                header = struct.pack(">I", seq)
                async for chunk in self.tts.synthesize(sentence, lang, self._voice_for(lang), speed):
                    await self._send_bytes(header + chunk)
                await self._send_json({"type": "audio_end", "seq": seq})
                seq += 1

        producer = asyncio.create_task(produce())
        consumer = asyncio.create_task(consume())
        try:
            await asyncio.gather(producer, consumer)
        except asyncio.CancelledError:
            raise
        except BackendUnavailable as exc:
            await self._send_json({"type": "error", "code": "ai_unavailable", "message": str(exc)})
        except Exception as exc:
            await self._send_json({"type": "error", "code": "turn_failed", "message": str(exc)[:200]})
        finally:
            for task in (producer, consumer):
                if not task.done():
                    task.cancel()
            await asyncio.gather(producer, consumer, return_exceptions=True)
            if spoken:
                self.history.append({"role": "assistant", "content": " ".join(spoken)})
            elif opening is None and self.history and self.history[-1]["role"] == "user":
                self.history.pop()  # nothing was said: do not keep a dangling question
                self.turns -= 1
                if self._learner_turns:
                    self._learner_turns.pop()
            if asyncio.current_task() is self._turn_task:
                self._turn_task = None

        await self._set_state("muted" if self.muted else "listening")
        if spoken:
            self._kick_side()

    @staticmethod
    async def _fixed_line(text: str):
        yield text

    # ------------------------------------------------------------------ end of session
    async def _make_report(self, learner_turns: int) -> dict:
        """Speaking Hub report: measured numbers from code, judgement from the model, never the other way round."""
        for task in list(self._pron_tasks):   # give in-flight pronunciation samples a moment, then drop them
            try:
                await asyncio.wait_for(asyncio.shield(task), 5)
            except Exception:
                task.cancel()
        fluency = fluency_stats(self._learner_turns)
        weak = aggregate_weak_sounds(self._pron_words)
        goals = self.missions.payload()
        stars = self.missions.stars(learner_turns) if self.kind in ("mission", "story") else None
        data = {"transcript": self.history, "kind": self.kind, "level": self.plan.get("level") or 3,
                "goals": goals, "stance": self.plan.get("stance"), "fluency": fluency, "weak_sounds": weak}
        judged = None
        try:
            judged = await asyncio.wait_for(run_task(self.llm, "session_report", data), REPORT_TIMEOUT_SECONDS)
        except Exception as exc:
            log.warning("session report failed: %s: %s", type(exc).__name__, exc)
        return build_report(kind=self.kind, goals=goals, stars=stars, fluency=fluency, weak_sounds=weak,
                            pronunciation=pronunciation_score_0_5(self._pron_words), judged=judged)

    async def finish(self) -> None:
        if self.ended:
            return
        self.ended = True
        await self._cancel_turn(announce=False)
        self._help_pending = False
        self._cancel_side()
        summary: dict = {"mistakes": [], "new_words": [], "tip": ""}
        learner_turns = sum(1 for m in self.history if m["role"] == "user")
        available = learner_turns < 2   # too short to review: nothing is missing, so nothing to apologise for
        if learner_turns >= 2:
            try:
                transcript = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in self.history)
                raw = await asyncio.wait_for(
                    self.llm.complete(
                        [{"role": "system", "content": "You are an English teacher reviewing a spoken practice session."},
                         {"role": "user", "content": f"{transcript}\n\n{SUMMARY_INSTRUCTION}"}],
                        json_schema=SUMMARY_SCHEMA, temperature=0.2, num_predict=600),
                    timeout=SUMMARY_TIMEOUT_SECONDS,
                )
                parsed = _scrub(json.loads(raw))
                summary = {
                    "mistakes": list(parsed.get("mistakes", []))[:5],
                    "new_words": list(parsed.get("new_words", []))[:6],
                    "tip": str(parsed.get("tip", "")),
                }
                available = True
            except Exception as exc:  # a summary is a bonus, but say so instead of pretending the learner was perfect
                log.warning("session summary failed: %s: %s", type(exc).__name__, exc)
        if self.hub and learner_turns >= 2:
            summary["report"] = await self._make_report(learner_turns)
        for task in list(self._pron_tasks):
            task.cancel()
        await self._send_json({
            "type": "summary",
            "summary_available": available,
            "duration_seconds": int(time.monotonic() - self._started_at) if self.started else 0,
            "turns": learner_turns,
            "transcript": self.history,
            **summary,
        })
        await self._set_state("idle")
