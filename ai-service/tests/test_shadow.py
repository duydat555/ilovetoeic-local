import asyncio
import math
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from starlette.websockets import WebSocketDisconnect  # noqa: E402

from app.backends.energy_vad import EnergyVAD  # noqa: E402
from app.backends.factory import Backends  # noqa: E402
from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.main import create_app  # noqa: E402
from app.pronunciation.scorer import PronunciationError  # noqa: E402
from app.pronunciation.shadow import ShadowSession  # noqa: E402
from app.settings import load_settings  # noqa: E402

TEXT = "you think cat now"
PHONES = {"you": ["j", "u"], "think": ["θ", "ɪ", "ŋ", "k"], "cat": ["k", "æ", "t"], "now": ["n", "aʊ"]}
FULL = [p for w in TEXT.split() for p in PHONES[w]]
FRAME = 640                                    # 40 ms of 16 kHz samples


def tone(seconds: float, amp: float = 0.3) -> bytes:
    n = int(16000 * seconds)
    return struct.pack(f"<{n}h", *(int(amp * 32767 * math.sin(2 * math.pi * 220 * i / 16000)) for i in range(n)))


def silence(seconds: float) -> bytes:
    return b"\x00\x00" * int(16000 * seconds)


def frames(pcm: bytes):
    step = FRAME * 2
    return [pcm[i:i + step] for i in range(0, len(pcm), step)]


class FakeScorer:
    """Hears the first part of FULL, growing with the audio (2 s = the whole sentence)."""

    def __init__(self, gate: "asyncio.Event" = None):
        self.heard_calls = []
        self.score_calls = []
        self.gate = gate

    def load(self):
        pass

    def expected(self, words):
        return [(w, list(PHONES[w.lower()])) for w in words]

    def _heard(self, seconds):
        return FULL[: int(len(FULL) * min(1.0, seconds / 2.0))]

    async def recognise_phonemes(self, pcm):
        self.heard_calls.append(len(pcm) / 32000)
        if self.gate is not None:
            await self.gate.wait()
        return self._heard(len(pcm) / 32000)

    async def score(self, pcm, reference):
        self.score_calls.append((len(pcm), reference))
        if len(pcm) < 12800:
            raise PronunciationError("audio is too short")
        return {"score": 91, "duration": round(len(pcm) / 32000, 2), "heard": "j u",
                "words": [{"word": w, "score": 100 if w != "cat" else 40, "tip": "", "phonemes": [{"expected": "k", "heard": "k", "ok": True}]}
                          for w in reference.split()]}


def vad():
    return EnergyVAD(threshold=0.015, min_silence_ms=800, min_speech_ms=160)


def make_client(token="", scorer="default"):
    settings = load_settings("win-lite")
    settings.token = token
    backends = Backends(FakeLLM("x"), FakeSTT("x"), FakeTTS(), ScriptedVAD)
    client = TestClient(create_app(settings, backends, FakeScorer() if scorer == "default" else scorer))
    client.__enter__()
    return client


class SessionTests(unittest.TestCase):
    def run_session(self, coro):
        return asyncio.run(coro)

    def test_cadence_never_more_often_than_350ms_of_audio(self):
        async def go():
            scorer, events = FakeScorer(), []

            async def emit(e):
                events.append(e)
            s = ShadowSession(scorer, vad, emit)
            await s.start(TEXT)
            for f in frames(tone(3.0)):
                await s.on_audio(f)
                await asyncio.sleep(0)
                await asyncio.sleep(0)
            starts = scorer.heard_calls
            self.assertGreaterEqual(len(starts), 4)
            self.assertTrue(all(b - a >= 0.35 - 1e-6 for a, b in zip(starts, starts[1:])), starts)
            self.assertTrue(all(e["type"] == "partial" for e in events))
        self.run_session(go())

    def test_partial_is_skipped_while_one_is_in_flight(self):
        async def go():
            gate = asyncio.Event()
            scorer, events = FakeScorer(gate), []

            async def emit(e):
                events.append(e)
            s = ShadowSession(scorer, vad, emit)
            await s.start(TEXT)
            for f in frames(tone(3.0)):
                await s.on_audio(f)
                await asyncio.sleep(0)
            self.assertEqual(len(scorer.heard_calls), 1)          # nothing queued behind the running one
            gate.set()
            await asyncio.sleep(0.05)
            self.assertEqual(len(events), 1)
            await s.on_audio(frames(tone(0.5))[0])
            await asyncio.sleep(0.05)
            self.assertEqual(len(scorer.heard_calls), 2)
        self.run_session(go())

    def test_cursor_advances_and_tail_is_pending(self):
        async def go():
            scorer, events = FakeScorer(), []

            async def emit(e):
                events.append(e)
            s = ShadowSession(scorer, vad, emit)
            await s.start(TEXT)
            for f in frames(tone(1.0)):                           # half of the sentence
                await s.on_audio(f)
                await asyncio.sleep(0.001)
            await asyncio.sleep(0.05)
            last = events[-1]
            self.assertEqual(last["type"], "partial")
            self.assertEqual([w["state"] for w in last["words"]][-1], "pending")
            self.assertGreaterEqual(last["cursor"], 1)
            cursors = [e["cursor"] for e in events]
            self.assertEqual(cursors, sorted(cursors))
        self.run_session(go())

    def test_auto_final_after_800ms_of_silence(self):
        async def go():
            s = ShadowSession(FakeScorer(), vad, None)
            await s.start(TEXT)
            out, seconds = [], 0.0
            for f in frames(tone(1.0) + silence(2.0)):
                out += await s.on_audio(f)
                seconds += 0.04
            self.assertEqual([e["type"] for e in out], ["final"])
            final = out[0]
            self.assertEqual(final["score"], 91)
            self.assertEqual([w["state"] for w in final["words"]], ["ok", "ok", "bad", "ok"])
            self.assertEqual(set(final["words"][0]), {"i", "word", "state", "score", "tip", "phonemes"})
            self.assertLess(final["duration"], 2.0)               # ended at ~1.8 s, not at the end of the input
            self.assertFalse(s.active)
        self.run_session(go())

    def test_timeout_after_12s_without_speech(self):
        async def go():
            s = ShadowSession(FakeScorer(), vad, None)
            await s.start(TEXT)
            out = []
            for f in frames(silence(13.0)):
                out += await s.on_audio(f)
            self.assertEqual(out, [{"type": "timeout"}])
        self.run_session(go())

    def test_thirty_second_cap(self):
        async def go():
            scorer = FakeScorer()
            s = ShadowSession(scorer, vad, None)
            await s.start(TEXT)
            out = []
            for f in frames(tone(31.0)):
                out += await s.on_audio(f)
            self.assertEqual([e["type"] for e in out], ["final"])
            self.assertEqual(scorer.score_calls[0][0], 30 * 32000)
        self.run_session(go())

    def test_audio_before_start_is_ignored_and_stop_without_turn_errors(self):
        async def go():
            s = ShadowSession(FakeScorer(), vad, None)
            self.assertEqual(await s.on_audio(tone(0.2)), [])
            self.assertEqual(len(s.buffer), 0)
            self.assertEqual((await s.stop())["type"], "error")
        self.run_session(go())

    def test_stop_with_too_little_audio_gives_all_bad(self):
        async def go():
            s = ShadowSession(FakeScorer(), vad, None)
            await s.start(TEXT)
            final = await s.stop()
            self.assertEqual((final["type"], final["score"]), ("final", 0))
            self.assertEqual([w["state"] for w in final["words"]], ["bad"] * 4)
        self.run_session(go())

    def test_long_turn_uses_a_window_and_keeps_known_words(self):
        async def go():
            scorer, events = FakeScorer(), []

            async def emit(e):
                events.append(e)
            s = ShadowSession(scorer, vad, emit, window_seconds=1.0)
            await s.start(TEXT)
            for f in frames(tone(3.0)):
                await s.on_audio(f)
                await asyncio.sleep(0.001)
            await asyncio.sleep(0.05)
            self.assertTrue(events)
            self.assertTrue(all(c <= 1.0 + 1e-6 for c in scorer.heard_calls))
            self.assertTrue(all(len(e["words"]) == 4 for e in events))
        self.run_session(go())

    def test_invalid_start_text(self):
        async def go():
            s = ShadowSession(FakeScorer(), vad, None)
            self.assertEqual((await s.start("1234 !!"))["type"], "error")
            self.assertEqual((await s.start("a " * 300))["type"], "error")
        self.run_session(go())


def recv_until(ws, kinds, limit=60):
    seen = []
    for _ in range(limit):
        msg = ws.receive_json()
        seen.append(msg)
        if msg["type"] in kinds:
            return seen
    raise AssertionError(f"no {kinds} in {seen}")


class WebSocketTests(unittest.TestCase):
    def test_full_turn_ready_partials_final(self):
        c = make_client()
        with c.websocket_connect("/shadow/ws") as ws:
            ws.send_json({"type": "start", "text": TEXT})
            self.assertEqual(ws.receive_json(), {"type": "ready"})
            audio = frames(tone(1.0))
            for f in audio[:15]:
                ws.send_bytes(f)
            first = recv_until(ws, {"partial"})[-1]
            for f in audio[15:]:
                ws.send_bytes(f)
            ws.send_json({"type": "stop"})
            rest = recv_until(ws, {"final"})
            final = rest[-1]
            self.assertEqual(first["type"], "partial")
            self.assertEqual(set(first["words"][0]), {"i", "word", "state", "score"})
            self.assertEqual(final["type"], "final")
            self.assertEqual(len(final["words"]), 4)
            # the session is reused: a second turn on the same connection
            ws.send_json({"type": "start", "text": "now cat"})
            self.assertEqual(ws.receive_json(), {"type": "ready"})

    def test_auto_final_on_silence(self):
        c = make_client()
        with c.websocket_connect("/shadow/ws") as ws:
            ws.send_json({"type": "start", "text": TEXT})
            ws.receive_json()
            for f in frames(tone(1.0) + silence(1.5)):
                ws.send_bytes(f)
            self.assertEqual(recv_until(ws, {"final"})[-1]["type"], "final")

    def test_timeout(self):
        c = make_client()
        with c.websocket_connect("/shadow/ws") as ws:
            ws.send_json({"type": "start", "text": TEXT})
            ws.receive_json()
            for f in frames(silence(12.5)):
                ws.send_bytes(f)
            self.assertEqual(ws.receive_json(), {"type": "timeout"})

    def test_cancel_sends_nothing_and_next_turn_works(self):
        scorer = FakeScorer()
        c = make_client(scorer=scorer)
        with c.websocket_connect("/shadow/ws") as ws:
            ws.send_json({"type": "start", "text": TEXT})
            ws.receive_json()
            for f in frames(tone(0.5)):
                ws.send_bytes(f)
            ws.send_json({"type": "cancel"})
            ws.send_json({"type": "stop"})                      # no turn any more
            msgs = recv_until(ws, {"error"})
            self.assertEqual(msgs[-1]["message"], "no active turn")
            self.assertFalse([m for m in msgs if m["type"] == "final"])
            self.assertEqual(scorer.score_calls, [])

    def test_bad_frames_do_not_kill_the_connection(self):
        c = make_client()
        with c.websocket_connect("/shadow/ws") as ws:
            ws.send_bytes(tone(0.1))                            # audio before start: ignored silently
            ws.send_text("{not json")
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_text("[1,2]")
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_json({"type": "dance"})
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_json({"type": "start", "text": 5})
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_json({"type": "start", "text": "x" * 500})
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_text(" " * 5000)
            self.assertEqual(ws.receive_json()["type"], "error")
            ws.send_json({"type": "start", "text": TEXT})
            self.assertEqual(ws.receive_json(), {"type": "ready"})
            ws.send_bytes(b"\x00" * (64 * 1024 + 2))
            self.assertIn("64 KB", ws.receive_json()["message"])
            ws.send_bytes(b"\x01")                              # odd, tiny frame is harmless
            ws.send_json({"type": "stop"})
            self.assertEqual(ws.receive_json()["type"], "final")

    def test_token_is_required(self):
        c = make_client(token="secret")
        with self.assertRaises(WebSocketDisconnect):
            with c.websocket_connect("/shadow/ws"):
                pass
        with self.assertRaises(WebSocketDisconnect):
            with c.websocket_connect("/shadow/ws?token=nope"):
                pass
        with c.websocket_connect("/shadow/ws?token=secret") as ws:
            ws.send_json({"type": "start", "text": TEXT})
            self.assertEqual(ws.receive_json(), {"type": "ready"})
        with c.websocket_connect("/shadow/ws", headers={"X-AI-Token": "secret"}) as ws:
            ws.send_json({"type": "start", "text": TEXT})
            self.assertEqual(ws.receive_json(), {"type": "ready"})

    def test_error_when_the_scorer_is_unavailable(self):
        c = make_client(scorer=None)
        with c.websocket_connect("/shadow/ws") as ws:
            self.assertEqual(ws.receive_json()["type"], "error")
            with self.assertRaises(WebSocketDisconnect):
                ws.receive_json()


if __name__ == "__main__":
    unittest.main()
