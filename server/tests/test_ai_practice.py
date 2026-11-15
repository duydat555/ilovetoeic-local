import json
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import ai_practice, ai_text  # noqa: E402
from app.security import get_current_user  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402
from app.services.sw_prompts import PROMPTS, get_prompt  # noqa: E402

PCM = b"\x01\x02" * 16000          # one second


class StubAi:
    enabled = True

    def __init__(self, transcript="I usually arrive at the office at eight and check my emails every morning.", error=None):
        self.transcript, self.error, self.audio_calls, self.task_calls = transcript, error, [], []

    async def post_audio(self, path, pcm, params=None, timeout=60.0):
        self.audio_calls.append((path, len(pcm), params))
        if self.error:
            raise self.error
        if path == "/stt/transcribe":
            return {"text": self.transcript, "language": "en", "seconds": 10.0}
        return {"score": 80, "words": [], "heard": "x"}

    async def post_task(self, task, payload, timeout=60.0):
        self.task_calls.append((task, payload))
        return {"content": 4, "grammar": 3, "vocabulary": 5, "fluency": 4, "organization": 4, "summary": "Ổn.", "corrections": []}


class PracticeTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(ai_practice.router)
        app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)
        self.db = MagicMock()
        self.stub = StubAi()
        for target, value in ((ai_practice, {"db": self.db, "ai_router": self.stub}), (ai_text, {"global_flags": lambda: {"ai_voice": True}, "ai_router": self.stub})):
            for name, obj in value.items():
                p = patch.object(target, name, obj)
                p.start()
                self.addCleanup(p.stop)

    def test_prompt_bank_is_consistent(self):
        ids = [p["id"] for p in PROMPTS]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(p["skill"] in ("speaking", "writing") and p["text"] for p in PROMPTS))
        self.assertIsNone(get_prompt("nope"))

    def test_completeness(self):
        self.assertEqual(ai_practice.completeness("Hello big world", "hello world"), 2 / 3)
        self.assertEqual(ai_practice.completeness("", "x"), 0.0)

    def test_rubric_overall(self):
        self.assertEqual(ai_practice.rubric_overall({"a": 5, "b": 3}, ("a", "b")), 80)

    def test_pronunciation_forwards_audio_and_saves(self):
        r = self.client.post("/api/v1/ai/practice/pronunciation", params={"text": "Hello there"}, content=PCM)
        self.assertEqual((r.status_code, r.json()["score"]), (200, 80))
        self.assertEqual(self.stub.audio_calls[0], ("/pronunciation/score", len(PCM), {"text": "Hello there"}))
        self.assertEqual(self.db.execute.call_args[0][1][2], "pronunciation")

    def test_audio_limits(self):
        self.assertEqual(self.client.post("/api/v1/ai/practice/pronunciation", params={"text": "Hello"}, content=b"\x00").status_code, 422)
        big = b"\x00" * (ai_practice.MAX_PRONUNCIATION_BYTES + 2)
        self.assertEqual(self.client.post("/api/v1/ai/practice/pronunciation", params={"text": "Hello"}, content=big).status_code, 413)
        self.assertEqual(self.client.post("/api/v1/ai/practice/pronunciation", params={"text": "12345"}, content=PCM).status_code, 422)

    def test_speaking_respond_is_graded_by_rubric(self):
        r = self.client.post("/api/v1/ai/practice/speaking", params={"prompt_id": "rs-1"}, content=PCM).json()
        self.assertEqual(r["overall"], 80)          # (4+3+5+4)/4 * 20
        self.assertEqual(self.stub.task_calls[0][0], "grade_speaking")
        self.assertEqual(self.stub.task_calls[0][1]["answer"], self.stub.transcript)
        self.assertNotIn("pronunciation", r)

    def test_speaking_read_aloud_combines_pronunciation_and_completeness(self):
        self.stub.transcript = get_prompt("ra-1")["text"]       # read perfectly
        r = self.client.post("/api/v1/ai/practice/speaking", params={"prompt_id": "ra-1"}, content=PCM).json()
        self.assertEqual((r["completeness"], r["overall"]), (100, round(0.7 * 80 + 30)))
        self.assertEqual([c[0] for c in self.stub.audio_calls], ["/stt/transcribe", "/pronunciation/score"])
        self.assertEqual(self.stub.task_calls, [])

    def test_read_aloud_still_scored_when_the_transcript_is_poor(self):
        self.stub.transcript = "uh"
        r = self.client.post("/api/v1/ai/practice/speaking", params={"prompt_id": "ra-1"}, content=PCM)
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()["completeness"], r.json()["overall"]), (0, 56))      # 0.7 * 80

    def test_speaking_rejects_unclear_audio_and_wrong_prompt(self):
        self.stub.transcript = "uh"
        self.assertEqual(self.client.post("/api/v1/ai/practice/speaking", params={"prompt_id": "rs-1"}, content=PCM).status_code, 422)
        self.assertEqual(self.client.post("/api/v1/ai/practice/speaking", params={"prompt_id": "em-1"}, content=PCM).status_code, 404)

    def test_writing_needs_enough_words_then_grades(self):
        short = self.client.post("/api/v1/ai/practice/writing", json={"prompt_id": "em-1", "text": "Dear Mr Lee, sorry."})
        self.assertEqual(short.status_code, 422)
        text = "Dear Mr Lee, " + "we are sorry about the broken lamp and will send a new one soon. " * 3
        r = self.client.post("/api/v1/ai/practice/writing", json={"prompt_id": "em-1", "text": text}).json()
        self.assertEqual((r["overall"], r["rubric"]["summary"]), (80, "Ổn."))
        self.assertEqual(self.client.post("/api/v1/ai/practice/writing", json={"prompt_id": "rs-1", "text": text}).status_code, 404)

    def test_ai_down_maps_to_503(self):
        self.stub.error = AiTaskError(503, "Máy chủ AI chưa sẵn sàng.")
        r = self.client.post("/api/v1/ai/practice/pronunciation", params={"text": "Hello there"}, content=PCM)
        self.assertEqual(r.status_code, 503)
        self.db.execute.assert_not_called()

    def test_history_is_scoped_to_the_user(self):
        self.db.fetch_all.return_value = [{"id": "a1", "kind": "writing", "task": "email", "prompt_id": "em-1", "overall": 70,
                                           "created_at": datetime(2026, 11, 9, 10, 0)}]
        r = self.client.get("/api/v1/ai/practice/attempts", params={"kind": "writing"}).json()
        self.assertEqual(r["attempts"][0]["overall"], 70)
        self.assertEqual(self.db.fetch_all.call_args[0][1], ("u1", "writing"))
        self.db.fetch_one.return_value = None
        self.assertEqual(self.client.get("/api/v1/ai/practice/attempts/zzz").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/ai/practice/attempts", params={"kind": "bad"}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
