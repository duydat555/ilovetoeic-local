import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.voice.fluency import count_fillers, fluency_stats  # noqa: E402
from app.voice.missions import Missions, matched_phrases  # noqa: E402
from app.voice.prompts import build_system_prompt  # noqa: E402
from app.voice.report import build_report  # noqa: E402
from app.voice.session import VoiceSession  # noqa: E402
from app.voice.sounds import aggregate_weak_sounds, pronunciation_score_0_5  # noqa: E402
from tests.test_session import SPEECH_END, SPEECH_START, VOICED, Harness  # noqa: E402

GOALS = [
    {"id": "g1", "text": "Xin đổi sang phòng yên tĩnh hơn", "hidden": False, "phrases": ["could I possibly", "would it be possible"]},
    {"id": "g2", "text": "Hỏi giờ ăn sáng", "hidden": False},
    {"id": "g3", "text": "Xin giảm giá vì sự bất tiện", "hidden": True},
]
PLAN = {
    "level": 2, "scene": "Bạn đang ở quầy lễ tân khách sạn.",
    "character": {"name": "Linda", "role": "Receptionist", "personality": "lịch sự", "wants": "giữ phòng cho khách"},
    "goals": GOALS, "target_phrases": ["in the meantime", "as soon as possible"],
    "memory": ["Người học thích marketing"], "opening": "Good evening, how can I help you?",
}
SUGGESTIONS = {"suggestions": [{"en": f"Could you repeat that, please {n}?", "vi": f"Bạn nhắc lại được không {n}?"} for n in range(3)]}
REPORT = {"scores": {"fluency": 3, "grammar": 9, "vocabulary": 4, "pronunciation": 5, "argument": 4},
          "mistakes": [{"original": "I am agree", "better": "I agree", "note": "Không dùng am"},
                       {"original": "never said this", "better": "I never said this", "note": "x"}],
          "phrases": [{"en": "in the meantime", "vi": "trong lúc đó"}], "tips": ["Hãy nói chậm lại một chút."]}


class HubLLM(FakeLLM):
    """FakeLLM that answers each JSON task with its own canned payload (identified by the schema's first field)."""

    def __init__(self, *a, answers=None, task_delay=0.0, **kw):
        super().__init__(*a, **kw)
        self.answers = answers or {}
        self.task_delay = task_delay
        self.tasks = []

    async def complete(self, messages, json_schema=None, **options):
        key = (json_schema or {}).get("required", ["?"])[0]
        self.tasks.append(key)
        if self.task_delay and key in ("done", "suggestions"):
            await asyncio.sleep(self.task_delay)
        if key in self.answers:
            answer = self.answers[key]
            if isinstance(answer, Exception):
                raise answer
            return json.dumps(answer)
        return await super().complete(messages, json_schema, **options)


class FakeScorer:
    def __init__(self):
        self.calls = []

    async def score(self, pcm16, text):
        self.calls.append(text)
        return {"score": 55, "words": [
            {"word": "think", "score": 40, "tip": "tip", "phonemes": [{"expected": "θ", "heard": "s", "ok": False},
                                                                      {"expected": "ɪ", "heard": "ɪ", "ok": True}]},
            {"word": "fine", "score": 90, "tip": "", "phonemes": [{"expected": "f", "heard": "f", "ok": True}]}]}


async def side_done(h):
    for _ in range(400):
        task = h.session._side_task
        if task is None or task.done():
            return
        await asyncio.sleep(0.005)
    raise AssertionError("side task did not finish")


def events(h, kind):
    return [e for e in h.events if e["type"] == kind]


class PromptTests(unittest.TestCase):
    def test_plan_is_woven_in_but_goals_never_leak(self):
        text = build_system_prompt("roleplay", kind="mission", plan=PLAN)
        for needle in ("quầy lễ tân", "Linda", "Receptionist", "lịch sự", "giữ phòng", "in the meantime", "marketing",
                       "simple everyday", "Stay in character"):
            self.assertIn(needle, text)
        for goal in GOALS:
            self.assertNotIn(goal["text"], text)
        self.assertNotIn("could I possibly", text)

    def test_debate_stance_is_the_opposite_side(self):
        topic = {"topic": "Remote work is better", "side": "user_for", "max_rounds": 4}
        self.assertIn("AGAINST", build_system_prompt(kind="debate", plan={"stance": topic}))
        self.assertIn("FOR it", build_system_prompt(kind="debate", plan={"stance": {**topic, "side": "user_against"}}))

    def test_rescue_and_wrap_up_rules(self):
        self.assertIn("stuck", build_system_prompt(rescue=True))
        self.assertIn("last turn", build_system_prompt(wrap_up=True))

    def test_without_plan_prompt_is_unchanged(self):
        base = build_system_prompt("speaking", "friendly", "summary", "A scene", "A brief")
        self.assertEqual(base, build_system_prompt("speaking", "friendly", "summary", "A scene", "A brief", kind="talk", plan={}))
        self.assertEqual(base, build_system_prompt("speaking", "friendly", "summary", "A scene", "A brief", kind=None, plan=None))


class FluencyTests(unittest.TestCase):
    def test_fillers(self):
        self.assertEqual(count_fillers("Um, I think, uh, you know, I mean it, erm. Umm yes"),
                         {"you know": 1, "i mean": 1, "um": 2, "uh": 1, "er": 1})
        self.assertEqual(count_fillers("I like pizza and I would like tea"), {})
        self.assertEqual(count_fillers("It was, like, huge. Like, really huge"), {"like": 2})
        self.assertEqual(count_fillers("The umbrella is under the summer sun"), {})

    def test_stats_words_time_pauses(self):
        words = [{"word": "a", "start": 0.0, "end": 0.4}, {"word": "b", "start": 0.5, "end": 0.9},
                 {"word": "c", "start": 2.2, "end": 2.6}]       # 1.3 s gap = a pause; 0.1 s is not
        stats = fluency_stats([{"text": "um one two", "lang": "en", "seconds": 2.6, "words": words},
                               {"text": "three four five six", "lang": "en", "seconds": 3.4, "words": None},
                               {"text": "tôi bị kẹt", "lang": "vi", "seconds": 5.0, "words": None}])
        self.assertEqual(stats["words"], 7)
        self.assertEqual(stats["speaking_seconds"], 6.0)
        self.assertEqual(stats["wpm"], 70)
        self.assertEqual(stats["pauses"], 1)
        self.assertEqual((stats["fillers"], stats["filler_total"]), ({"um": 1}, 1))

    def test_no_time_and_no_timings(self):
        stats = fluency_stats([{"text": "hello there", "lang": "en", "seconds": None, "words": None}])
        self.assertEqual((stats["wpm"], stats["pauses"], stats["speaking_seconds"]), (0, None, 0.0))
        self.assertEqual(fluency_stats([])["words"], 0)

    def test_pause_boundary_is_strictly_more_than_one_second(self):
        words = [{"word": "a", "start": 0, "end": 1.0}, {"word": "b", "start": 2.0, "end": 2.5}]
        self.assertEqual(fluency_stats([{"text": "a b", "lang": "en", "seconds": 2.5, "words": words}])["pauses"], 0)


class SoundTests(unittest.TestCase):
    def test_aggregation(self):
        words = [
            {"word": "Think", "score": 40, "tip": "x", "phonemes": [{"expected": "θ", "heard": "s", "ok": False}]},
            {"word": "thank", "score": 30, "tip": "x", "phonemes": [{"expected": "θ", "heard": "t", "ok": False},
                                                                      {"expected": "k", "heard": "k", "ok": True}]},
            {"word": "very", "score": 60, "tip": "", "phonemes": [{"expected": "v", "heard": "w", "ok": False}]},
            {"word": "fine", "score": 85, "tip": "", "phonemes": [{"expected": "f", "heard": "s", "ok": False}]},  # strong word: ignored
            {"word": "ship", "score": 50, "tip": "", "phonemes": [{"expected": "ʃ", "heard": None, "ok": False}]},
        ]
        out = aggregate_weak_sounds(words)
        self.assertEqual(out[0]["phoneme"], "θ")
        self.assertEqual(len(out), 3)
        self.assertEqual(out[0], {"phoneme": "θ", "example": "thank", "tip": out[0]["tip"]})
        self.assertIn("θ", out[0]["tip"])
        self.assertNotIn("f", [o["phoneme"] for o in out])
        self.assertLessEqual(len(aggregate_weak_sounds(words, limit=2)), 2)
        self.assertEqual(aggregate_weak_sounds([]), [])

    def test_score_conversion(self):
        self.assertEqual(pronunciation_score_0_5([{"score": 90}, {"score": 100}]), 5)
        self.assertEqual(pronunciation_score_0_5([{"score": 50}]), 2)
        self.assertIsNone(pronunciation_score_0_5([]))


class MissionTests(unittest.TestCase):
    def test_phrase_matching_ignores_case_punctuation_apostrophes(self):
        self.assertEqual(matched_phrases("Hi! COULD I, possibly, get a quiet room?", ["could i possibly"]), ["could i possibly"])
        self.assertEqual(matched_phrases("Hi! Could I possibly get a quiet room?", ["could I possibly"]), ["could I possibly"])
        self.assertEqual(matched_phrases("I'd like to request it", ["I’d like to request"]), ["I’d like to request"])
        self.assertEqual(matched_phrases("could I possibly", ["could"]), ["could"])
        self.assertEqual(matched_phrases("recouldn't", ["could"]), [])

    def test_unlock_rule_and_visibility(self):
        m = Missions(GOALS)
        self.assertEqual([g["id"] for g in m.payload()], ["g1", "g2"])
        self.assertTrue(m.apply_phrases("Would it be possible to change rooms?"))
        self.assertEqual(m.update_unlocks(), [])               # 1 of 2 plain goals
        m.mark_done(["g2"])
        self.assertEqual(m.update_unlocks(), ["g3"])
        self.assertEqual([g["id"] for g in m.payload()], ["g1", "g2", "g3"])
        self.assertEqual(m.update_unlocks(), [])               # only once

    def test_more_than_two_visible_unlock_after_two(self):
        m = Missions([{"id": f"v{i}", "text": f"t{i}"} for i in range(3)] + [{"id": "h", "text": "h", "hidden": True}])
        m.mark_done(["v0", "v1"])
        self.assertEqual(m.update_unlocks(), ["h"])

    def test_goals_with_phrases_never_go_to_llm_and_stars(self):
        m = Missions(GOALS)
        self.assertEqual([g["id"] for g in m.needing_llm()], ["g2"])
        self.assertIsNone(m.stars(1))
        self.assertEqual(m.stars(2), 1)
        m.mark_done(["g2"])
        self.assertEqual(m.stars(2), 2)
        m.apply_phrases("would it be possible")
        self.assertEqual(m.stars(2), 3)

    def test_goals_without_text_are_rejected(self):
        self.assertFalse(Missions([{"id": "x", "text": "  "}, {"id": "y"}, "junk"]))


class ReportAssemblyTests(unittest.TestCase):
    def judged(self):
        return {"scores": {"fluency": 3, "grammar": 4, "vocabulary": 2, "pronunciation": 5, "argument": 4},
                "mistakes": [], "phrases": [], "tips": ["a", "b", "c", "d"]}

    def test_pronunciation_and_argument_rules(self):
        r = build_report(kind="mission", goals=[], stars=2, fluency={}, weak_sounds=[], pronunciation=None, judged=self.judged())
        self.assertIsNone(r["scores"]["pronunciation"])
        self.assertIsNone(r["scores"]["argument"])
        self.assertEqual((r["stars"], len(r["tips"])), (2, 3))
        d = build_report(kind="debate", goals=[], stars=2, fluency={}, weak_sounds=[], pronunciation=4, judged=self.judged())
        self.assertEqual((d["scores"]["argument"], d["scores"]["pronunciation"], d["stars"]), (4, 4, None))

    def test_failed_judge_leaves_scores_null(self):
        r = build_report(kind="talk", goals=[], stars=None, fluency={"words": 3}, weak_sounds=[], pronunciation=3, judged=None)
        self.assertIsNone(r["scores"])
        self.assertEqual(r["fluency"], {"words": 3})


class HubSessionTests(unittest.IsolatedAsyncioTestCase):
    def harness(self, **kw):
        llm = kw.pop("llm", None) or HubLLM("Sure. Tell me more.", answers={"suggestions": SUGGESTIONS, "done": {"done": []}})
        return Harness(llm=llm, **kw)

    async def test_opening_is_spoken_first_and_initial_goals_sent(self):
        h = self.harness()
        await h.start(kind="mission", mode="roleplay", plan=PLAN)
        await h.settle()
        self.assertEqual(events(h, "mission_update")[0]["goals"],
                         [{"id": "g1", "text": GOALS[0]["text"], "done": False, "hidden": False},
                          {"id": "g2", "text": GOALS[1]["text"], "done": False, "hidden": False}])
        self.assertEqual(events(h, "mission_update")[0]["unlocked"], [])
        self.assertEqual(h.session.history, [{"role": "assistant", "content": "Good evening, how can I help you?"}])
        self.assertEqual(h.llm.calls, [])        # the opening costs no LLM call
        self.assertTrue(h.audio)
        self.assertEqual(h.session.turns, 0)

    async def test_no_opening_when_conversation_is_replayed(self):
        h = self.harness()
        await h.start(kind="mission", plan=PLAN, history=[{"role": "user", "content": "hi"}])
        await h.settle()
        self.assertEqual(h.audio, [])

    async def test_phrase_goal_completes_and_unlocks_hidden_goal(self):
        h = self.harness(stt=FakeSTT("Would it be possible to get a quiet room"))
        await h.start(kind="mission", plan={**PLAN, "opening": ""})
        await h.say()
        await h.settle()
        updates = events(h, "mission_update")
        self.assertEqual(len(updates), 2)
        self.assertTrue(updates[1]["goals"][0]["done"])
        await side_done(h)                       # g2 has no phrases: judged by the model (says nothing done)
        self.assertIn("done", h.llm.tasks)
        self.assertEqual(len(events(h, "mission_update")), 2)

    async def test_mission_check_marks_goal_and_unlocks(self):
        llm = HubLLM("Breakfast is at seven. Anything else?", answers={"done": {"done": ["g2", "zzz"]}})
        h = self.harness(llm=llm, stt=FakeSTT("What time is breakfast"))
        await h.start(kind="mission", plan={**PLAN, "opening": "", "goals": [GOALS[1], {**GOALS[0], "phrases": []}, GOALS[2]]})
        await h.say()
        await h.settle()
        await side_done(h)
        last = events(h, "mission_update")[-1]
        self.assertEqual([g["id"] for g in last["goals"] if g["done"]], ["g2"])
        self.assertNotIn("g3", last["unlocked"])      # g1 still open

    async def test_learner_speaking_cancels_mission_check(self):
        llm = HubLLM("Fine. Go on.", answers={"done": {"done": ["g2"]}}, task_delay=0.3)
        h = self.harness(llm=llm)
        await h.start(kind="mission", plan={**PLAN, "opening": ""})
        await h.say()
        await h.settle()
        await asyncio.sleep(0.02)
        self.assertIsNotNone(h.session._side_task)
        await h.session.handle_audio(SPEECH_START)       # learner begins again
        await asyncio.sleep(0.01)
        self.assertTrue(h.session._side_task is None)
        self.assertEqual(len(events(h, "mission_update")), 1)

    async def test_help_returns_three_suggestions_in_a_gap(self):
        h = self.harness()
        await h.start(kind="mission", plan={**PLAN, "goals": []})
        await h.settle()
        await h.session.handle_json({"type": "help"})
        await side_done(h)
        out = events(h, "help")
        self.assertEqual(len(out), 1)
        self.assertEqual(len(out[0]["suggestions"]), 3)
        self.assertEqual(set(out[0]["suggestions"][0]), {"en", "vi"})

    async def test_help_during_reply_waits_until_reply_is_done(self):
        h = self.harness(llm=HubLLM("One. Two. Three. Four.", delay=0.02,
                                    answers={"suggestions": SUGGESTIONS}), stt=FakeSTT("hello"))
        await h.start(kind="talk", plan={})
        await h.say()
        for _ in range(200):
            if h.session.state == "ai-speaking":
                break
            await asyncio.sleep(0.005)
        await h.session.handle_json({"type": "help"})
        self.assertEqual(events(h, "help"), [])
        await h.settle()
        await side_done(h)
        self.assertEqual(len(events(h, "help")), 1)
        order = h.types()
        self.assertGreater(order.index("help"), len(order) - 1 - order[::-1].index("audio_end"))

    async def test_help_failure_is_reported_not_silent(self):
        h = self.harness(llm=HubLLM(answers={"suggestions": RuntimeError("boom")}))
        await h.start(kind="talk", plan={})
        await h.session.handle_json({"type": "help"})
        await side_done(h)
        self.assertEqual(events(h, "help")[0]["suggestions"], [])

    async def test_rescue_flow(self):
        stt = FakeSTT("Tôi muốn đổi phòng", language="vi")
        h = self.harness(stt=stt)
        await h.start(kind="mission", mode="roleplay", plan={})
        await h.session.handle_json({"type": "rescue", "on": True})
        self.assertEqual(events(h, "rescue_ack"), [{"type": "rescue_ack", "on": True}])
        await h.say()
        await h.settle()
        self.assertEqual(stt.languages, [None])
        self.assertIn("stuck", h.llm.calls[0][0]["content"])
        await h.say()                                   # next turn is back to normal
        await h.settle()
        self.assertEqual(stt.languages, [None, "en"])
        self.assertNotIn("stuck", h.llm.calls[1][0]["content"])

    async def test_rescue_off_clears_flag(self):
        stt = FakeSTT("hello")
        h = self.harness(stt=stt)
        await h.start(kind="mission", plan={})
        await h.session.handle_json({"type": "rescue", "on": True})
        await h.session.handle_json({"type": "rescue", "on": False})
        self.assertEqual(events(h, "rescue_ack")[-1]["on"], False)
        await h.say()
        await h.settle()
        self.assertEqual(stt.languages, ["en"])

    async def test_daily_wraps_up_on_third_turn(self):
        h = self.harness(stt=FakeSTT("I like coffee"))
        await h.start(kind="daily", plan={})
        for _ in range(3):
            await h.say()
            await h.settle()
        prompts = [c[0]["content"] for c in h.llm.calls]
        self.assertNotIn("last turn", prompts[1])
        self.assertIn("last turn", prompts[2])

    async def test_debate_wraps_up_after_max_rounds(self):
        h = self.harness(stt=FakeSTT("I disagree"))
        await h.start(kind="debate", plan={"stance": {"topic": "t", "side": "user_for", "max_rounds": 2}})
        for _ in range(2):
            await h.say()
            await h.settle()
        prompts = [c[0]["content"] for c in h.llm.calls]
        self.assertIn("AGAINST", prompts[0])
        self.assertNotIn("last turn", prompts[0])
        self.assertIn("last turn", prompts[1])

    async def test_hub_sessions_use_english_stt_and_word_timings(self):
        stt = FakeSTT("one two three", words=[{"word": " one", "start": 0.0, "end": 0.3},
                                              {"word": " two", "start": 1.8, "end": 2.1},
                                              {"word": " three", "start": 2.2, "end": 2.5}])
        h = self.harness(stt=stt)
        await h.start(kind="mission", plan={})
        await h.say()
        await h.settle()
        self.assertEqual((stt.languages, stt.word_confidence_requests), (["en"], [True]))
        turn = h.session._learner_turns[0]
        self.assertEqual((turn["seconds"], len(turn["words"])), (2.5, 3))

    async def test_classic_voice_unchanged(self):
        stt = FakeSTT("I need help")
        h = self.harness(stt=stt)
        await h.start()                                  # no kind, no plan
        await h.say()
        await h.settle()
        self.assertEqual((stt.languages, stt.word_confidence_requests), ([None], [False]))
        self.assertFalse(h.session.hub)
        self.assertNotIn("mission_update", h.types())
        await h.say()
        await h.settle()
        await h.session.finish()
        summary = events(h, "summary")[0]
        self.assertNotIn("report", summary)
        self.assertEqual(h.llm.tasks, ["mistakes"])      # exactly the old single summary call

    async def test_summary_report_shape(self):
        scorer = FakeScorer()
        llm = HubLLM("Nice one. Go on.", answers={"suggestions": SUGGESTIONS, "done": {"done": []}, "scores": REPORT,
                                                   "mistakes": {"mistakes": [], "new_words": [], "tip": "ok"}})
        llm.answers["scores"] = REPORT
        h = Harness(llm=llm, stt=FakeSTT("I am agree with you um you know"), scorer=scorer)
        await h.start(kind="mission", mode="roleplay", plan={**PLAN, "opening": "", "goals": GOALS[:2] + [GOALS[2]]})
        for _ in range(2):
            await h.say(1.0)
            await h.settle()
        await side_done(h)
        await h.session.finish()
        summary = events(h, "summary")[0]
        self.assertEqual(summary["tip"], "ok")
        report = summary["report"]
        self.assertEqual(report["scores"]["grammar"], 5)                 # 9 clamped
        self.assertEqual(report["scores"]["pronunciation"], 3)           # mean of 40 and 90 = 65 -> 3
        self.assertIsNone(report["scores"]["argument"])
        self.assertEqual([m["original"] for m in report["mistakes"]], ["I am agree"])   # invented quote dropped
        self.assertEqual(report["fluency"]["words"], 16)
        self.assertEqual(report["fluency"]["filler_total"], 4)           # um+you know per turn
        self.assertEqual(report["weak_sounds"][0]["phoneme"], "θ")
        self.assertEqual(report["weak_sounds"][0]["example"], "think")
        self.assertEqual([g["id"] for g in report["goals"]], ["g1", "g2"])
        self.assertEqual(report["stars"], 1)
        self.assertEqual(report["tips"], ["Hãy nói chậm lại một chút."])
        self.assertEqual(len(scorer.calls), 2)

    async def test_report_failure_still_sends_measured_parts_and_old_fields(self):
        llm = HubLLM("Nice one.", answers={"scores": RuntimeError("model busy"),
                                           "mistakes": {"mistakes": [], "new_words": [], "tip": "ok"}})
        h = Harness(llm=llm, stt=FakeSTT("hello there my friend"))
        await h.start(kind="debate", plan={})
        for _ in range(2):
            await h.say()
            await h.settle()
        await h.session.finish()
        summary = events(h, "summary")[0]
        self.assertEqual(summary["tip"], "ok")
        report = summary["report"]
        self.assertIsNone(report["scores"])
        self.assertEqual(report["fluency"]["words"], 8)
        self.assertIsNone(report["fluency"]["pauses"])
        self.assertEqual((report["mistakes"], report["tips"], report["weak_sounds"]), ([], [], []))
        self.assertIsNone(report["stars"])

    async def test_short_session_has_no_report(self):
        h = self.harness(stt=FakeSTT("hello"))
        await h.start(kind="mission", plan={})
        await h.say()
        await h.settle()
        await h.session.finish()
        self.assertNotIn("report", events(h, "summary")[0])

    async def test_scorer_failure_is_tolerated(self):
        class Boom:
            async def score(self, pcm16, text):
                raise RuntimeError("no model")
        h = Harness(llm=HubLLM("ok. fine."), stt=FakeSTT("hello world"), scorer=Boom())
        await h.start(kind="mission", plan={})
        await h.say()
        await h.settle()
        await asyncio.sleep(0.02)
        self.assertEqual(h.session._pron_words, [])
        self.assertNotIn("error", h.types())

    async def test_vietnamese_turn_is_not_scored(self):
        scorer = FakeScorer()
        h = Harness(llm=HubLLM("ok. fine."), stt=FakeSTT("Tôi bị kẹt", language="vi"), scorer=scorer)
        await h.start(kind="mission", plan={})
        await h.say()
        await h.settle()
        self.assertEqual(scorer.calls, [])


if __name__ == "__main__":
    unittest.main()
