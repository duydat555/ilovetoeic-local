import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import placement  # noqa: E402
from app.security import get_current_user  # noqa: E402

QUESTIONS = {f"q{i}": {"id": f"q{i}", "difficulty_level": lvl, "correct_answer": "B"}
             for i, lvl in enumerate([3, 4, 5, 5, 5, 5, 5, 5, 1])}


class StaircaseTests(unittest.TestCase):
    def test_moves_one_level_and_stays_in_bounds(self):
        self.assertEqual(placement.replay([]), (3, 0))
        self.assertEqual(placement.replay([(3, True), (4, True)]), (5, 2))
        self.assertEqual(placement.replay([(3, True)] * 6), (5, 6))
        self.assertEqual(placement.replay([(3, False)] * 6), (1, 0))
        self.assertEqual(placement.replay([(3, True), (4, False), (3, True)]), (4, 2))


class EndpointTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(placement.router)
        app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)
        self.db = MagicMock()
        self.db.fetch_all.side_effect = lambda q, params, **k: [QUESTIONS[i] for i in params[1:] if i in QUESTIONS]
        self.db.fetch_one.return_value = {"id": "qn", "part": 5, "question_text": "She ___ here.",
                                          "option_a": "work", "option_b": "works", "option_c": "worked", "option_d": None}
        patcher = patch.object(placement, "db", self.db)
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, history, part=5):
        return self.client.post("/api/v1/placement/next", json={"part": part, "history": history})

    def test_first_question_starts_at_level_three_without_the_answer(self):
        body = self.post([]).json()
        self.assertFalse(body["done"])
        self.assertEqual((body["index"], body["total"]), (1, 8))
        self.assertNotIn("correct_answer", body["question"])
        self.assertEqual(body["question"]["options"], {"A": "work", "B": "works", "C": "worked"})
        self.assertEqual(self.db.fetch_one.call_args[0][1][1], 3)

    def test_next_level_follows_the_verified_answer(self):
        body = self.post([{"question_id": "q0", "selected": "b"}]).json()      # right: serve level 4
        self.assertEqual(self.db.fetch_one.call_args[0][1][1], 4)
        self.assertEqual(body["last"], {"correct": True, "correct_answer": "B"})
        self.post([{"question_id": "q0", "selected": "A"}])                     # wrong: serve level 2
        self.assertEqual(self.db.fetch_one.call_args[0][1][1], 2)

    def test_finishes_after_eight_with_recommendation(self):
        history = [{"question_id": f"q{i}", "selected": "B"} for i in range(8)]
        body = self.post(history).json()
        self.assertTrue(body["done"])
        self.assertEqual((body["recommended_level"], body["correct"], body["total"]), (5, 8, 8))

    def test_rejects_bad_input(self):
        self.assertEqual(self.post([], part=3).status_code, 422)
        dup = [{"question_id": "q0", "selected": "A"}] * 2
        self.assertEqual(self.post(dup).status_code, 422)
        self.assertEqual(self.post([{"question_id": "nope", "selected": "A"}]).status_code, 422)
        self.assertEqual(self.post([{"question_id": "q0", "selected": "Z"}]).status_code, 422)
        too_many = [{"question_id": f"x{i}", "selected": "A"} for i in range(9)]
        self.assertEqual(self.post(too_many).status_code, 422)

    def test_no_question_available(self):
        self.db.fetch_one.return_value = None
        self.assertEqual(self.post([]).status_code, 404)


if __name__ == "__main__":
    unittest.main()
