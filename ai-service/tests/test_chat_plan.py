import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.base import BackendUnavailable  # noqa: E402
from app.backends.fake import FakeLLM  # noqa: E402
from app.text.tasks import TaskError, run_task  # noqa: E402
from tests.test_text_tasks import client  # noqa: E402


class Reply(FakeLLM):
    def __init__(self, payload):
        super().__init__("x")
        self.payload = payload

    async def complete(self, messages, json_schema=None, **options):
        return json.dumps(self.payload)


def run(task, data, payload):
    return asyncio.run(run_task(Reply(payload), task, data))


def lines(response):
    return [json.loads(x) for x in response.text.splitlines() if x.strip()]


class ChatStreamTests(unittest.TestCase):
    def test_streams_deltas_then_done(self):
        c, llm = client("x")
        llm.reply = "Hello 你好 world again"
        r = c.post("/chat/stream", json={"messages": [{"role": "user", "content": "hi"}], "temperature": 0.3})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.headers["content-type"].startswith("application/x-ndjson"))
        out = lines(r)
        self.assertEqual(out[-1], {"done": True})
        self.assertEqual("".join(o["delta"] for o in out[:-1]).split(), ["Hello", "world", "again"])
        self.assertEqual(llm.calls[0][0]["content"], "hi")

    def test_validation(self):
        c, _ = client("x")
        bad = [{"messages": []}, {"messages": "x"}, {"messages": [{"role": "bot", "content": "x"}]},
               {"messages": [{"role": "user", "content": "a" * 24001}]},
               {"messages": [{"role": "user", "content": "x"}] * 41}, {}]
        for body in bad:
            self.assertEqual(c.post("/chat/stream", json=body).status_code, 400, body)

    def test_token_required(self):
        c, _ = client("x", token="secret")
        body = {"messages": [{"role": "user", "content": "hi"}]}
        self.assertEqual(c.post("/chat/stream", json=body).status_code, 401)
        self.assertEqual(c.post("/chat/stream", json=body, headers={"X-AI-Token": "secret"}).status_code, 200)

    def test_backend_error_is_in_band(self):
        c, llm = client("x")

        async def boom(messages, **options):
            yield "partial "
            raise BackendUnavailable("model down")
        llm.stream = boom
        out = lines(c.post("/chat/stream", json={"messages": [{"role": "user", "content": "hi"}]}))
        self.assertEqual(out[0], {"delta": "partial "})
        self.assertEqual(out[-1], {"error": "model down"})
        self.assertNotIn({"done": True}, out)


SESSION = {"weekday": 1, "start_time": "19:30", "minutes": 40, "activity": "practice_level", "part": 5, "level": 2,
           "title": "Luyện Part 5", "note": "Tập trung thì"}


class StudyPlanTests(unittest.TestCase):
    def plan(self, sessions, **extra):
        return run("study_plan", {"goal": "700", "weeks": 4, "daily_minutes": 30},
                   {"title": "Kế hoạch", "weeks": 4, "summary_vi": "Tóm tắt", "sessions": sessions, **extra})

    def test_drops_malformed_and_clamps(self):
        out = self.plan([
            SESSION,
            {**SESSION, "start_time": "7pm"},                 # bad time
            {**SESSION, "activity": "yoga"},                  # unknown activity
            {**SESSION, "weekday": 9},                        # bad weekday
            {**SESSION, "part": 0},                           # practice_level needs a part
            {**SESSION, "weekday": 2, "start_time": "7:05", "minutes": 500},
            {**SESSION, "weekday": 3, "activity": "vocabulary", "part": 0, "level": 0, "minutes": 3}])
        self.assertEqual([s["weekday"] for s in out["sessions"]], [1, 2, 3])
        self.assertEqual(out["sessions"][1]["start_time"], "07:05")
        self.assertEqual(out["sessions"][1]["minutes"], 180)
        self.assertEqual(out["sessions"][2]["minutes"], 10)

    def test_keeps_at_most_21(self):
        out = self.plan([SESSION] * 30)
        self.assertEqual(len(out["sessions"]), 21)

    def test_no_usable_sessions_is_an_error(self):
        with self.assertRaises(TaskError):
            self.plan([{**SESSION, "activity": "yoga"}])

    def test_strips_cjk_and_clamps_weeks(self):
        out = self.plan([{**SESSION, "title": "Luyện 练习 Part 5"}], weeks=20)
        self.assertEqual(out["sessions"][0]["title"], "Luyện  Part 5")
        self.assertEqual(out["weeks"], 8)


class PlanAdjustTests(unittest.TestCase):
    def adjust(self, changes):
        return run("plan_adjust", {"context": "x", "last_week": {"completion": 0.5}, "sessions": [SESSION, SESSION]},
                   {"summary_vi": "Tuần trước ổn", "changes": changes})

    def test_cleans_changes(self):
        out = self.adjust([
            {"action": "shorten", "session_index": 0, "minutes": 5, "reason_vi": "Bận"},
            {"action": "remove", "session_index": 1, "reason_vi": "Bỏ"},
            {"action": "remove", "session_index": 5, "reason_vi": "ngoài phạm vi"},
            {"action": "fly", "session_index": 0},
            {"action": "move", "session_index": 0, "reason_vi": "thiếu ngày"},
            {"action": "add", "session_index": 3, **SESSION, "reason_vi": "Thêm"},
            {"action": "add", "session_index": -1, **{**SESSION, "start_time": "bad"}}])
        self.assertEqual([c["action"] for c in out["changes"]], ["shorten", "remove", "add"])
        self.assertEqual(out["changes"][0]["minutes"], 10)
        self.assertEqual(out["changes"][2]["session_index"], -1)
        self.assertEqual(out["summary_vi"], "Tuần trước ổn")

    def test_needs_sessions(self):
        with self.assertRaises(TaskError):
            run("plan_adjust", {"sessions": []}, {"summary_vi": "x", "changes": []})


if __name__ == "__main__":
    unittest.main()
