"""Listening QA regressions: progress idempotency, mix-random top-up, reset keeps notes, admin-only recalculation."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import listening  # noqa: E402
from app.security import get_current_user, get_optional_current_user  # noqa: E402


def make_client(user):
    app = FastAPI()
    app.include_router(listening.router)
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_optional_current_user] = lambda: user
    return TestClient(app)


class ProgressIdempotencyTests(unittest.TestCase):
    def setUp(self):
        self.client = make_client({"id": "u1", "role": "student"})
        self.db = patch.object(listening, "db").start()
        self.db.fetch_one.side_effect = self.fetch_one
        self.existing = None
        self.addCleanup(patch.stopall)

    def fetch_one(self, sql, params=(), *a, **k):
        return {"sentence_count": 10} if "listening_sets" in sql else self.existing

    def post(self, score, hints=0, mode="dictation", sid="s1"):
        return self.client.post("/api/v1/listening/progress", json={
            "set_id": "set1", "mode": mode, "sentence_id": sid, "score": score, "hint_count": hints, "completed": True})

    def test_resubmitting_a_sentence_replaces_its_score(self):
        self.existing = {"id": "x", "completed_sentences": json.dumps(["s1"]),
                         "sentence_scores": json.dumps({"s1": {"score": 8, "hints": 2}}),
                         "total_score": 8, "total_hints_used": 2}
        data = self.post(10, hints=0).json()
        self.assertEqual((data["totalScore"], data["totalHintsUsed"], data["completedCount"]), (10, 0, 1))
        data = self.post(8, hints=2).json()
        self.assertEqual((data["totalScore"], data["totalHintsUsed"]), (8, 2))

    def test_a_new_sentence_still_adds_up(self):
        self.existing = {"id": "x", "completed_sentences": json.dumps(["s1"]),
                         "sentence_scores": json.dumps({"s1": {"score": 8, "hints": 2}}),
                         "total_score": 8, "total_hints_used": 2}
        data = self.post(9, hints=1, sid="s2").json()
        self.assertEqual((data["totalScore"], data["totalHintsUsed"], data["completedCount"]), (17, 3, 2))


class ResetKeepsNotesTests(unittest.TestCase):
    def setUp(self):
        self.client = make_client({"id": "u1", "role": "student"})
        self.db = patch.object(listening, "db").start()
        self.addCleanup(patch.stopall)

    def sqls(self):
        return [c[0][0] for c in self.db.execute.call_args_list]

    def test_dictation_reset_never_deletes_the_notes_row(self):
        self.assertEqual(self.client.delete("/api/v1/listening/sets/set1/progress?mode=dictation").status_code, 200)
        sqls = self.sqls()
        self.assertIn("JSON_LENGTH(notes) > 0", sqls[0])
        self.assertTrue(sqls[0].lstrip().startswith("DELETE"))
        self.assertTrue(any(s.lstrip().startswith("UPDATE") and "completed_sentences = '[]'" in s for s in sqls))

    def test_other_modes_are_plain_deletes(self):
        self.client.delete("/api/v1/listening/sets/set1/progress?mode=shadowing")
        self.assertEqual(len(self.sqls()), 1)
        self.assertTrue(self.sqls()[0].lstrip().startswith("DELETE"))


class MixRandomTests(unittest.TestCase):
    def setUp(self):
        self.client = make_client(None)
        self.db = patch.object(listening, "db").start()
        self.addCleanup(patch.stopall)
        self.rows = [self.row(f"s{i}", 0) for i in range(10)]
        self.db.fetch_all.side_effect = self.fetch_all

    @staticmethod
    def row(set_id, has_video):
        return {"id": set_id, "category_id": "c", "title": set_id, "description": "", "part": "Part 1",
                "difficulty": "easy", "difficulty_level": 1, "audio_url": "", "is_pro": 0, "has_video": has_video,
                "video_source_type": "audio_only", "cover_image": "", "sentence_count": 5, "order_index": 1,
                "category_name": "C"}

    def fetch_all(self, sql, params=(), *a, **k):
        params = list(params)
        limit = params.pop()
        if "s.has_video = ?" in sql:
            wanted = params.pop(0)
            pool = [r for r in self.rows if r["has_video"] == wanted]
        else:
            pool = list(self.rows)
        if "NOT IN" in sql:
            pool = [r for r in pool if r["id"] not in params]
        return pool[:limit]

    def test_fills_the_requested_count_when_one_pool_is_empty(self):
        data = self.client.get("/api/v1/listening/mix-random?count=4&video_ratio=0.5").json()
        self.assertEqual(data["total"], 4)
        self.assertEqual(len({s["id"] for s in data["sets"]}), 4)

    def test_exclude_ids_are_avoided_when_enough_sets_remain(self):
        data = self.client.get("/api/v1/listening/mix-random?count=4&exclude_ids=s0,s1,s2").json()
        self.assertEqual(data["total"], 4)
        self.assertFalse({"s0", "s1", "s2"} & {s["id"] for s in data["sets"]})


class RecalculateAccessTests(unittest.TestCase):
    def test_students_cannot_trigger_the_recalculation(self):
        r = make_client({"id": "u1", "role": "student"}).post("/api/v1/listening/recalculate-difficulty")
        self.assertEqual(r.status_code, 403)


if __name__ == "__main__":
    unittest.main()
