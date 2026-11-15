import asyncio
import json
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.voice.session import BYTES_PER_SECOND, VoiceSession  # noqa: E402

SPEECH_START = b"S" + b"\x01" * 3199   # 100 ms
SPEECH_END = b"E" + b"\x01" * 3199
VOICED = b"\x01" * 3200


class Harness:
    def __init__(self, llm=None, stt=None, tts=None, **kw):
        self.events, self.audio = [], []
        self.llm, self.stt, self.tts = llm or FakeLLM(), stt or FakeSTT(), tts or FakeTTS()
        self.session = VoiceSession(self.llm, self.stt, self.tts, ScriptedVAD(), self._json, self._bytes, **kw)

    async def _json(self, payload):
        self.events.append(payload)

    async def _bytes(self, payload):
        self.audio.append(payload)

    def types(self):
        return [e["type"] for e in self.events]

    def states(self):
        return [e["value"] for e in self.events if e["type"] == "state"]

    async def start(self, **settings):
        await self.session.handle_json({"type": "start", "settings": settings})

    async def say(self, seconds=1.0):
        """Send one utterance: start marker, body, end marker."""
        await self.session.handle_audio(SPEECH_START)
        for _ in range(int(seconds * 10)):
            await self.session.handle_audio(VOICED)
        await self.session.handle_audio(SPEECH_END)

    async def settle(self):
        for _ in range(400):
            task = self.session._turn_task
            if task is None or task.done():
                return
            await asyncio.sleep(0.005)
        raise AssertionError("turn did not finish")


class VoiceSessionTests(unittest.IsolatedAsyncioTestCase):
    async def test_full_turn_streams_sentences_in_order(self):
        h = Harness(llm=FakeLLM("Hello there. How can I help you today?"), stt=FakeSTT("I need help"))
        await h.start()
        await h.say(1.0)
        await h.settle()

        self.assertEqual(h.states(), ["listening", "user-speaking", "thinking", "ai-speaking", "listening"])
        transcript = [e for e in h.events if e["type"] == "transcript"][0]
        self.assertEqual((transcript["text"], transcript["final"], transcript["source"]), ("I need help", True, "voice"))

        starts = [e for e in h.events if e["type"] == "audio_start"]
        ends = [e for e in h.events if e["type"] == "audio_end"]
        self.assertEqual([e["seq"] for e in starts], [0, 1])
        self.assertEqual([e["seq"] for e in ends], [0, 1])
        seqs = [struct.unpack(">I", f[:4])[0] for f in h.audio]
        self.assertEqual(seqs, sorted(seqs))
        self.assertEqual(set(seqs), {0, 1})
        self.assertEqual([m["role"] for m in h.session.history], ["user", "assistant"])
        self.assertEqual(h.session.history[1]["content"], "Hello there. How can I help you today?")

    async def test_vietnamese_sentence_uses_vietnamese_voice(self):
        h = Harness(llm=FakeLLM("Xin chào bạn. Hello friend."), stt=FakeSTT("Chào", language="vi"))
        await h.start(voices={"vi": "vi-voice", "en": "en-voice"})
        await h.say()
        await h.settle()
        langs = [(t[1], t[2]) for t in h.tts.synthesized]
        self.assertEqual(langs, [("vi", "vi-voice"), ("en", "en-voice")])

    async def test_barge_in_cancels_assistant_and_keeps_only_spoken_text(self):
        h = Harness(llm=FakeLLM("First sentence here. Second sentence here. Third sentence here.", delay=0.01),
                    tts=FakeTTS(chunk_delay=0.05, chunks_per_sentence=4), stt=FakeSTT("tell me a story"))
        await h.start()
        await h.say()
        for _ in range(200):  # wait until the assistant is audibly speaking
            if h.audio:
                break
            await asyncio.sleep(0.005)
        self.assertTrue(h.audio, "assistant never started speaking")
        sent_before = len(h.audio)

        await h.session.handle_audio(SPEECH_START)   # learner interrupts
        self.assertIn("interrupted", h.types())
        self.assertEqual(h.session.state, "user-speaking")
        await asyncio.sleep(0.3)
        self.assertEqual(len(h.audio), sent_before, "audio kept flowing after barge-in")
        spoken = h.session.history[-1]
        self.assertEqual(spoken["role"], "assistant")
        self.assertNotIn("Third", spoken["content"])

    async def test_speaking_before_ai_audio_merges_utterances_without_interrupt_event(self):
        h = Harness(stt=FakeSTT(lambda pcm: f"len{len(pcm)}", delay=0.2))
        await h.start()
        await h.say(1.0)               # STT is slow, still "thinking"
        await asyncio.sleep(0.02)
        await h.say(1.0)               # learner keeps talking
        await h.settle()
        self.assertNotIn("interrupted", h.types())
        first_len = h.stt.calls[0]
        self.assertGreater(h.stt.calls[-1], first_len, "second STT call should include the first utterance")
        user_msgs = [m for m in h.session.history if m["role"] == "user"]
        self.assertEqual(len(user_msgs), 1)

    async def test_typed_text_gets_spoken_answer(self):
        h = Harness(llm=FakeLLM("Sure. Here you go."))
        await h.start()
        await h.session.handle_json({"type": "text", "text": "Explain 'invoice'"})
        await h.settle()
        t = [e for e in h.events if e["type"] == "transcript"][0]
        self.assertEqual(t["source"], "text")
        self.assertTrue(h.audio)

    async def test_whisper_hallucination_on_short_noise_is_dropped(self):
        h = Harness(stt=FakeSTT("Thank you."))
        await h.start()
        await h.say(0.5)
        await h.settle()
        self.assertNotIn("transcript", h.types())
        self.assertEqual(h.llm.calls, [])
        self.assertEqual(h.session.state, "listening")

    async def test_too_short_blip_never_reaches_stt(self):
        h = Harness()
        await h.start()
        await h.session.handle_audio(SPEECH_START)
        await h.session.handle_audio(SPEECH_END)
        self.assertEqual(h.stt.calls, [])
        self.assertEqual(h.session.state, "listening")

    async def test_muted_ignores_audio(self):
        h = Harness()
        await h.start()
        await h.session.handle_json({"type": "mute", "value": True})
        await h.say(1.0)
        self.assertEqual(h.stt.calls, [])
        self.assertEqual(h.session.state, "muted")
        await h.session.handle_json({"type": "mute", "value": False})
        self.assertEqual(h.session.state, "listening")

    async def test_llm_failure_reports_error_and_recovers(self):
        class Boom(FakeLLM):
            async def stream(self, messages, **options):
                from app.backends.base import BackendUnavailable
                raise BackendUnavailable("Ollama is not reachable")
                yield  # pragma: no cover

        h = Harness(llm=Boom())
        await h.start()
        await h.say()
        await h.settle()
        err = [e for e in h.events if e["type"] == "error"]
        self.assertEqual(err[0]["code"], "ai_unavailable")
        self.assertEqual(h.session.state, "listening")
        self.assertEqual(h.session.history, [], "a question nobody answered must not stay in history")

    async def test_end_sends_summary_with_corrections(self):
        summary = {"mistakes": [{"original": "I go yesterday", "better": "I went yesterday", "note": "Thì quá khứ"}],
                   "new_words": [{"word": "invoice", "meaning_vi": "hóa đơn"}], "tip": "Luyện thêm thì quá khứ."}
        h = Harness(llm=FakeLLM("Nice. Tell me more.", summary=summary))
        await h.start()
        for _ in range(2):
            await h.say()
            await h.settle()
        await h.session.handle_json({"type": "end"})
        s = [e for e in h.events if e["type"] == "summary"][0]
        self.assertEqual(s["turns"], 2)
        self.assertEqual(s["mistakes"][0]["better"], "I went yesterday")
        self.assertEqual(s["new_words"][0]["word"], "invoice")
        self.assertTrue(h.session.ended)

    async def test_failed_summary_is_reported_as_unavailable_not_as_a_perfect_session(self):
        class SlowSummary(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                raise RuntimeError("model busy")

        h = Harness(llm=SlowSummary("Nice. Tell me more."))
        await h.start()
        for _ in range(2):
            await h.say()
            await h.settle()
        await h.session.handle_json({"type": "end"})
        s = [e for e in h.events if e["type"] == "summary"][0]
        self.assertIs(s["summary_available"], False)
        self.assertEqual((s["mistakes"], s["new_words"], s["tip"]), ([], [], ""))
        self.assertEqual(s["turns"], 2, "the conversation itself is still reported")

    async def test_short_conversation_needs_no_review_and_is_not_flagged_as_failed(self):
        h = Harness()
        await h.start()
        await h.say()
        await h.settle()
        await h.session.handle_json({"type": "end"})
        s = [e for e in h.events if e["type"] == "summary"][0]
        self.assertIs(s["summary_available"], True)

    # ------------------------------------------------------------------ pronunciation coaching
    async def test_english_practice_modes_listen_for_english_and_measure_word_confidence(self):
        for mode, want_lang, want_conf in (("speaking", "en", True), ("roleplay", "en", True), ("examiner", "en", True),
                                           ("assistant", None, False)):
            h = Harness(stt=FakeSTT("hello there"))
            await h.start(mode=mode)
            await h.say()
            await h.settle()
            self.assertEqual((h.stt.languages, h.stt.word_confidence_requests), ([want_lang], [want_conf]), mode)

    async def test_explicit_settings_override_the_mode_defaults(self):
        h = Harness(stt=FakeSTT("hi"))
        await h.start(mode="assistant", stt_language="vi", pronunciation_feedback=True)
        await h.say()
        await h.settle()
        self.assertEqual((h.stt.languages, h.stt.word_confidence_requests), (["vi"], [True]))

    async def test_unclear_words_reach_the_model_for_that_turn_only_and_never_pollute_history(self):
        h = Harness(stt=FakeSTT("We check the English", uncertain=[("check", 0.15), ("English", 0.03)]))
        await h.start(mode="speaking", persona="hot_tempered")
        await h.say()
        await h.settle()
        sent = h.llm.calls[0][-1]
        self.assertEqual(sent["role"], "user")
        self.assertTrue(sent["content"].startswith("We check the English"))
        self.assertIn("'check' (0.15)", sent["content"])
        self.assertIn("never read it out", sent["content"])
        self.assertEqual(h.session.history[0], {"role": "user", "content": "We check the English"},
                         "stored history and the transcript shown to the learner stay clean")
        heard = [e for e in h.events if e["type"] == "transcript"][0]["text"]
        self.assertNotIn("Pronunciation", heard)

    async def test_only_the_hot_tempered_persona_is_told_to_scold(self):
        for persona, expect in (("hot_tempered", True), ("friendly", False), ("strict", False)):
            h = Harness(stt=FakeSTT("We check", uncertain=[("check", 0.1)]))
            await h.start(mode="speaking", persona=persona)
            await h.say()
            await h.settle()
            self.assertEqual("scolding line" in h.llm.calls[0][-1]["content"], expect, persona)

    async def test_no_hint_when_the_recognizer_was_sure_or_the_learner_spoke_vietnamese(self):
        clear = Harness(stt=FakeSTT("I would like a room"))
        await clear.start(mode="speaking")
        await clear.say()
        await clear.settle()
        self.assertEqual(clear.llm.calls[0][-1]["content"], "I would like a room")

        vi = Harness(stt=FakeSTT("Từ này nghĩa là gì", language="vi", uncertain=[("nghĩa", 0.2)]))
        await vi.start(mode="speaking")
        await vi.say()
        await vi.settle()
        self.assertNotIn("Private pronunciation note", vi.llm.calls[0][-1]["content"])

    async def test_system_prompt_never_mentions_pronunciation_coaching(self):
        h = Harness(stt=FakeSTT("hello"))
        await h.start(mode="speaking", persona="strict")
        await h.say()
        await h.settle()
        system = h.llm.calls[0][0]["content"]
        self.assertNotIn("ronunciation check", system, "priming the model made it talk about pronunciation unprompted")
        self.assertNotIn("PRONUNCIATION", system)

    async def test_prompt_prefix_is_primed_when_the_session_starts(self):
        h = Harness()
        await h.start(mode="speaking", persona="friendly")
        await asyncio.sleep(0.02)
        self.assertEqual(len(h.llm.primed), 1)
        self.assertEqual(h.llm.primed[0][0]["role"], "system")
        self.assertIn("speaking partner", h.llm.primed[0][0]["content"])

    # ------------------------------------------------------------------ Chinese must never surface
    async def test_a_chinese_transcript_is_treated_as_noise(self):
        h = Harness(stt=FakeSTT("好吧"))
        await h.start(mode="assistant")
        await h.say()
        await h.settle()
        self.assertNotIn("transcript", h.types())
        self.assertEqual(h.llm.calls, [])
        self.assertEqual(h.session.history, [])
        self.assertEqual(h.session.state, "listening")

    async def test_chinese_inside_the_assistant_reply_is_removed_everywhere(self):
        h = Harness(llm=FakeLLM("Sure 当然 thing. 我们开始 Let us start."), stt=FakeSTT("Hi"))
        await h.start()
        await h.say()
        await h.settle()
        shown = " ".join(e["text"] for e in h.events if e["type"] == "assistant_delta")
        spoken = " ".join(t[0] for t in h.tts.synthesized)
        saved = h.session.history[-1]["content"]
        for where in (shown, spoken, saved):
            self.assertNotRegex(where, r"[\u4e00-\u9fff]")
        self.assertIn("Sure", shown)
        self.assertIn("Let us start", shown)

    async def test_chinese_in_the_end_of_session_review_is_scrubbed(self):
        summary = {"mistakes": [{"original": "I go", "better": "I went", "note": "Thì quá khứ 过去式"}],
                   "new_words": [{"word": "invoice", "meaning_vi": "hóa đơn 发票"}], "tip": "Tốt lắm 加油"}
        h = Harness(llm=FakeLLM("Nice. Tell me more.", summary=summary))
        await h.start()
        for _ in range(2):
            await h.say()
            await h.settle()
        await h.session.handle_json({"type": "end"})
        s = [e for e in h.events if e["type"] == "summary"][0]
        self.assertEqual(s["mistakes"][0]["note"], "Thì quá khứ")
        self.assertEqual(s["new_words"][0]["meaning_vi"], "hóa đơn")
        self.assertEqual(s["tip"], "Tốt lắm")

    async def test_session_time_limit(self):
        h = Harness(max_session_seconds=0)
        await h.start()
        await asyncio.sleep(0.01)
        await h.session.handle_audio(VOICED)
        self.assertIn("session_limit", [e.get("code") for e in h.events])
        self.assertTrue(h.session.ended)

    async def test_history_is_trimmed_to_budget(self):
        h = Harness(max_history_chars=100)
        await h.start()
        h.session.history = [{"role": "user", "content": "x" * 80}, {"role": "assistant", "content": "y" * 80},
                             {"role": "user", "content": "z" * 80}]
        trimmed = h.session._trimmed_history()
        self.assertEqual([m["content"][0] for m in trimmed], ["z"])


if __name__ == "__main__":
    unittest.main()
