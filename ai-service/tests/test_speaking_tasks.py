import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.text.tasks import SCHEMAS, TASK_OPTIONS, TaskError, build_messages, run_task, task_options  # noqa: E402


class ScriptedLLM:
    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []

    async def complete(self, messages, json_schema=None, **options):
        self.calls.append((messages, json_schema, options))
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        return json.dumps(reply) if not isinstance(reply, str) else reply


def run(task, data, *replies):
    llm = ScriptedLLM(*replies)
    return asyncio.run(run_task(llm, task, data)), llm


def sug(n=3):
    return [{"en": f"I would like option {i}.", "vi": f"Tôi muốn lựa chọn {i}."} for i in range(n)]


HISTORY = [{"role": "assistant", "content": "Would you like a table?"}, {"role": "user", "content": "Yes"}]


class SpeakHelpTests(unittest.TestCase):
    def test_returns_exactly_three(self):
        out, llm = run("speak_help", {"history": HISTORY, "level": 2, "scene": "Nhà hàng"}, {"suggestions": sug(5)})
        self.assertEqual(len(out["suggestions"]), 3)
        self.assertIn("Nhà hàng", llm.calls[0][0][1]["content"])
        self.assertEqual(llm.calls[0][2]["num_predict"], 400)

    def test_retries_then_fails_when_fewer_than_three_usable(self):
        bad = [{"en": "Tôi muốn", "vi": "Tôi muốn"}, {"en": "Sure.", "vi": "Chắc chắn."}, {"en": "No", "vi": "No"}]
        with self.assertRaises(TaskError):
            run("speak_help", {"history": HISTORY}, {"suggestions": bad})

    def test_second_attempt_can_succeed_and_cjk_is_removed(self):
        first = {"suggestions": sug(1)}
        second = {"suggestions": [{"en": "Sure 好.", "vi": "Chắc chắn 好."}] + sug(2)}
        out, llm = run("speak_help", {"history": HISTORY}, first, second)
        self.assertEqual(len(llm.calls), 2)
        self.assertEqual(out["suggestions"][0], {"en": "Sure .", "vi": "Chắc chắn ."})

    def test_requires_history_and_uses_last_six(self):
        with self.assertRaises(TaskError):
            build_messages("speak_help", {"history": []})
        many = [{"role": "user" if i % 2 else "assistant", "content": f"line{i}"} for i in range(10)]
        text = build_messages("speak_help", {"history": many})[1]["content"]
        self.assertIn("line9", text)
        self.assertIn("line4", text)
        self.assertNotIn("line3", text)


class MissionCheckTests(unittest.TestCase):
    DATA = {"goals": [{"id": "g1", "text": "Hỏi giờ ăn sáng"}, {"id": "g2", "text": "Xin giảm giá"}], "last_turns": HISTORY}

    def test_only_given_ids_and_no_duplicates(self):
        out, llm = run("mission_check", self.DATA, {"done": ["g2", "g9", "g2"]})
        self.assertEqual(out, {"done": ["g2"]})
        self.assertEqual(llm.calls[0][2]["num_predict"], 150)

    def test_empty_answer_is_valid_and_not_retried(self):
        out, llm = run("mission_check", self.DATA, {"done": []})
        self.assertEqual((out, len(llm.calls)), ({"done": []}, 1))

    def test_requires_goals_and_turns(self):
        with self.assertRaises(TaskError):
            build_messages("mission_check", {"goals": [], "last_turns": HISTORY})
        with self.assertRaises(TaskError):
            build_messages("mission_check", {"goals": self.DATA["goals"], "last_turns": []})


def scenario(**over):
    base = {
        "scene": "Bạn đang ở quầy lễ tân khách sạn và cần đổi phòng.",
        "character": {"name": "Linda", "role": "Receptionist", "personality": "lịch sự", "wants": "giữ phòng"},
        "goals": [{"text": "Xin đổi phòng", "hidden": False, "phrases": ["Could I possibly"]},
                  {"text": "Hỏi giờ ăn sáng", "hidden": False},
                  {"text": "Xin giảm giá", "hidden": True}],
        "target_phrases": ["in the meantime", "as soon as possible", "I'd like to request"],
        "opening": "Good evening, how can I help you?",
    }
    base.update(over)
    return base


class ScenarioTests(unittest.TestCase):
    DATA = {"topic": "khách sạn", "level": 3}

    def test_shape_ids_and_one_hidden(self):
        out, llm = run("scenario_generate", self.DATA, scenario())
        self.assertEqual([g["id"] for g in out["goals"]], ["g1", "g2", "g3"])
        self.assertEqual([g["hidden"] for g in out["goals"]], [False, False, True])
        self.assertEqual(out["goals"][0]["phrases"], ["could i possibly"])
        self.assertEqual(len(out["target_phrases"]), 3)
        self.assertEqual(llm.calls[0][2]["num_predict"], 900)

    def test_hidden_is_normalised_to_exactly_one(self):
        goals = [{"text": "Mục tiêu một", "hidden": True}, {"text": "Mục tiêu hai", "hidden": True}, {"text": "Mục tiêu ba"}]
        out, _ = run("scenario_generate", self.DATA, scenario(goals=goals))
        self.assertEqual([g["hidden"] for g in out["goals"]], [True, False, False])
        goals = [{"text": "Mục tiêu một"}, {"text": "Mục tiêu hai"}, {"text": "Mục tiêu ba"}]
        out, _ = run("scenario_generate", self.DATA, scenario(goals=goals))
        self.assertEqual([g["hidden"] for g in out["goals"]], [False, False, True])

    def test_goal_without_text_or_in_english_is_rejected(self):
        goals = scenario()["goals"]
        with self.assertRaises(TaskError):
            run("scenario_generate", self.DATA, scenario(goals=goals[:2] + [{"text": "", "hidden": True}]))
        with self.assertRaises(TaskError):
            run("scenario_generate", self.DATA, scenario(goals=goals[:2] + [{"text": "Ask for a discount", "hidden": True}]))

    def test_extra_goals_are_trimmed_to_three(self):
        goals = scenario()["goals"] + [{"text": "Mục tiêu thứ tư", "hidden": False}]
        out, _ = run("scenario_generate", self.DATA, scenario(goals=goals))
        self.assertEqual(len(out["goals"]), 3)

    def test_language_rules(self):
        with self.assertRaises(TaskError):
            run("scenario_generate", self.DATA, scenario(scene="You are at the hotel desk."))
        with self.assertRaises(TaskError):
            run("scenario_generate", self.DATA, scenario(opening="Xin chào, tôi giúp được gì?"))

    def test_target_phrases_filled_from_request_or_rejected(self):
        out, _ = run("scenario_generate", {**self.DATA, "phrases": ["as a result"]}, scenario(target_phrases=["in the meantime", "as soon as possible"]))
        self.assertEqual(out["target_phrases"], ["in the meantime", "as soon as possible", "as a result"])
        with self.assertRaises(TaskError):
            run("scenario_generate", self.DATA, scenario(target_phrases=["only one"]))

    def test_cjk_never_survives(self):
        out, _ = run("scenario_generate", self.DATA, scenario(opening="Good evening 你好, how can I help?",
                                                              scene="Bạn ở khách sạn 酒店 và cần đổi phòng."))
        self.assertNotIn("你", json.dumps(out, ensure_ascii=False))
        self.assertNotIn("酒", json.dumps(out, ensure_ascii=False))

    def test_opening_cut_at_leaked_json_and_commentary(self):
        dirty = 'Good afternoon! Welcome to the Grand Hotel. How can I help you today?","difficulty":3}**Note:** done'
        out, _ = run("scenario_generate", self.DATA, scenario(opening=dirty, target_phrases=["Check in...", "Single room", "per night"]))
        self.assertEqual(out["opening"], "Good afternoon! Welcome to the Grand Hotel.")
        self.assertEqual(out["target_phrases"][0], "Check in")

    def test_topic_required(self):
        with self.assertRaises(TaskError):
            build_messages("scenario_generate", {"topic": " "})


class SessionReportTests(unittest.TestCase):
    TRANSCRIPT = [{"role": "assistant", "content": "Tell me about work."}, {"role": "user", "content": "I am agree with remote work."},
                  {"role": "assistant", "content": "Why?"}, {"role": "user", "content": "Because it saves time."}]
    RESULT = {"scores": {"fluency": 7, "grammar": "3", "vocabulary": -1, "pronunciation": 4, "argument": 3},
              "mistakes": [{"original": "I am agree", "better": "I agree", "note": "Không cần am"},
                           {"original": "She go", "better": "She goes", "note": "x"}],
              "phrases": [{"en": "in the meantime", "vi": "trong lúc đó"}, {"en": "bad", "vi": "bad"}],
              "tips": ["Luyện nói chậm lại.", "English tip", "Nói thêm ví dụ.", "Thêm 1", "Thêm 2"]}

    def test_cleaning(self):
        out, llm = run("session_report", {"transcript": self.TRANSCRIPT, "kind": "talk", "level": 3}, self.RESULT)
        self.assertEqual(out["scores"], {"fluency": 5, "grammar": 3, "vocabulary": 0, "pronunciation": 4, "argument": None})
        self.assertEqual([m["original"] for m in out["mistakes"]], ["I am agree"])
        self.assertEqual(len(out["phrases"]), 1)
        self.assertEqual(out["tips"], ["Luyện nói chậm lại.", "Nói thêm ví dụ.", "Thêm 1"])
        self.assertEqual(llm.calls[0][2]["num_predict"], 1200)

    def test_argument_only_for_debate(self):
        out, llm = run("session_report", {"transcript": self.TRANSCRIPT, "kind": "debate"}, self.RESULT)
        self.assertEqual(out["scores"]["argument"], 3)
        self.assertIn("argument", llm.calls[0][0][0]["content"])

    def test_prompt_includes_measurements_and_trims_transcript(self):
        long = [{"role": "user" if i % 2 else "assistant", "content": f"{i} " + "word " * 100} for i in range(60)]
        messages = build_messages("session_report", {"transcript": long, "kind": "mission", "fluency": {"wpm": 80},
                                                      "goals": [{"text": "Hỏi giá", "done": True}],
                                                      "weak_sounds": [{"phoneme": "θ"}]})
        text = messages[1]["content"]
        self.assertIn('"wpm": 80', text)
        self.assertIn("Hỏi giá (done)", text)
        self.assertLess(len(text), 7500)
        self.assertIn("59 word", text)
        self.assertNotIn("\nAI: 0 word", text)

    def test_requires_a_learner_line(self):
        with self.assertRaises(TaskError):
            build_messages("session_report", {"transcript": [{"role": "assistant", "content": "Hi"}]})


class RegistrationTests(unittest.TestCase):
    def test_all_new_tasks_registered(self):
        for task in ("speak_help", "session_report", "mission_check", "scenario_generate"):
            self.assertIn(task, SCHEMAS)
            self.assertIn(task, TASK_OPTIONS)
        self.assertEqual(task_options("speak_help")["num_predict"], 400)


if __name__ == "__main__":
    unittest.main()
