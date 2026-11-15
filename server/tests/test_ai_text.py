"""Tests for the local-LLM text endpoints with a stub ai router and a stub database."""
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import ai_text  # noqa: E402
from app.security import get_current_user  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402


class StubAi:
    enabled = True

    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result or {"translation": "hóa đơn"}, error, []

    async def post_task(self, task, payload, timeout=60.0):
        self.calls.append((task, payload))
        if self.error:
            raise self.error
        return dict(self.result)


QUESTION = {"part": 5, "question_text": "She ___ here.", "option_a": "work", "option_b": "works", "option_c": "worked",
            "option_d": None, "correct_answer": "B", "passage_text": None}


class AiTextTests(unittest.TestCase):
    def setUp(self):
        ai_text._cache.clear()
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(ai_text.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.flags = patch.object(ai_text, "global_flags", return_value={"ai_voice": True})
        self.flags.start()
        self.addCleanup(self.flags.stop)

    def test_translate_is_cached(self):
        stub = StubAi()
        with patch.object(ai_text, "ai_router", stub):
            first = self.client.post("/api/v1/ai/translate", json={"text": "invoice"}).json()
            second = self.client.post("/api/v1/ai/translate", json={"text": "invoice"}).json()
        self.assertFalse(first["cached"])
        self.assertTrue(second["cached"])
        self.assertEqual(len(stub.calls), 1)

    def test_feature_off_blocks_students_not_admins(self):
        with patch.object(ai_text, "ai_router", StubAi()), patch.object(ai_text, "global_flags", return_value={}):
            self.assertEqual(self.client.post("/api/v1/ai/translate", json={"text": "a"}).status_code, 403)
            self.user["role"] = "admin"
            self.assertEqual(self.client.post("/api/v1/ai/translate", json={"text": "a"}).status_code, 200)

    def test_ai_errors_map_to_status(self):
        with patch.object(ai_text, "ai_router", StubAi(error=AiTaskError(503, "Máy chủ AI chưa sẵn sàng."))):
            r = self.client.post("/api/v1/ai/translate", json={"text": "a"})
        self.assertEqual((r.status_code, r.json()["detail"]), (503, "Máy chủ AI chưa sẵn sàng."))

    def test_validation(self):
        with patch.object(ai_text, "ai_router", StubAi()):
            self.assertEqual(self.client.post("/api/v1/ai/translate", json={"text": ""}).status_code, 422)
            self.assertEqual(self.client.post("/api/v1/ai/translate", json={"text": "a", "target": "fr"}).status_code, 422)

    def test_explain_builds_payload_from_database(self):
        stub = StubAi({"explanation": "Chủ ngữ số ít."})
        db = MagicMock()
        db.fetch_one.return_value = QUESTION
        with patch.object(ai_text, "ai_router", stub), patch.object(ai_text, "db", db):
            r = self.client.post("/api/v1/ai/explain", json={"question_id": "q1", "selected": "a"})
        self.assertEqual(r.status_code, 200)
        task, payload = stub.calls[0]
        self.assertEqual(task, "explain")
        self.assertEqual(payload["options"], {"A": "work", "B": "works", "C": "worked"})   # empty option D dropped
        self.assertEqual((payload["correct"], payload["selected"]), ("B", "A"))

    def test_explain_unknown_question_and_bad_choice(self):
        db = MagicMock()
        db.fetch_one.return_value = None
        with patch.object(ai_text, "ai_router", StubAi()), patch.object(ai_text, "db", db):
            self.assertEqual(self.client.post("/api/v1/ai/explain", json={"question_id": "x"}).status_code, 404)
            db.fetch_one.return_value = QUESTION
            self.assertEqual(self.client.post("/api/v1/ai/explain", json={"question_id": "x", "selected": "Z"}).status_code, 422)

    def test_review_needs_activity_then_returns_stats(self):
        stub = StubAi({"summary": "Bạn làm tốt."})
        db = MagicMock()
        db.fetch_all.return_value = []
        db.fetch_one.return_value = {"d": 0}
        with patch.object(ai_text, "ai_router", stub), patch.object(ai_text, "db", db):
            self.assertEqual(self.client.post("/api/v1/ai/review").status_code, 422)
            self.assertEqual(stub.calls, [])
        rows = {"user_question_activity": [{"part": 5, "answered": 10, "correct": 7}]}
        db.fetch_all.side_effect = lambda q, *a, **k: rows["user_question_activity"] if "user_question_activity" in q else []
        db.fetch_one.return_value = {"d": 3}
        with patch.object(ai_text, "ai_router", stub), patch.object(ai_text, "db", db):
            r = self.client.post("/api/v1/ai/review").json()
        self.assertEqual(r["stats"]["accuracy_by_part"]["Part 5"]["accuracy_percent"], 70)
        self.assertEqual(r["stats"]["active_days"], 3)


if __name__ == "__main__":
    unittest.main()
