import asyncio
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402

from app.routers import ai_learning, ai_text, community_chat  # noqa: E402
from app.security import get_current_user  # noqa: E402
from app.services import grammar_index, learning, moderation  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402


class ScheduleTests(unittest.TestCase):
    def test_again_resets_and_returns_in_ten_minutes(self):
        out = learning.schedule(2.5, 12, 4, 0, "again")
        self.assertEqual((out["reps"], out["interval_days"], out["lapses"], out["due_minutes"]), (0, 0, 1, 10))
        self.assertAlmostEqual(out["ease"], 2.3)

    def test_good_grows_intervals(self):
        a = learning.schedule(2.5, 0, 0, 0, "good")
        b = learning.schedule(a["ease"], a["interval_days"], a["reps"], 0, "good")
        c = learning.schedule(b["ease"], b["interval_days"], b["reps"], 0, "good")
        self.assertEqual([a["interval_days"], b["interval_days"], c["interval_days"]], [1, 3, 8])

    def test_ease_never_below_floor_and_easy_beats_good(self):
        low = 1.3
        for _ in range(5):
            low = learning.schedule(low, 3, 3, 0, "hard")["ease"]
        self.assertEqual(low, 1.3)
        self.assertGreater(learning.schedule(2.5, 6, 3, 0, "easy")["interval_days"], learning.schedule(2.5, 6, 3, 0, "good")["interval_days"])

    def test_unknown_grade(self):
        with self.assertRaises(ValueError):
            learning.schedule(2.5, 1, 1, 0, "meh")


class TracingTests(unittest.TestCase):
    def test_mastery_rises_with_right_answers_and_falls_with_wrong(self):
        self.assertGreater(learning.bkt_mastery([True] * 8), 0.8)
        self.assertLess(learning.bkt_mastery([False] * 8), 0.3)
        self.assertGreater(learning.bkt_mastery([False, False, True, True, True, True]), learning.bkt_mastery([True, True, False, False, False, False]))

    def test_new_part_starts_at_level_one_and_is_the_focus(self):
        items = learning.recommend({(5, 1): [True] * 10})
        by = {i["part"]: i for i in items}
        self.assertIsNone(by[6]["mastery"])
        self.assertEqual(by[6]["level"], 1)
        self.assertEqual(learning.pick_focus(items)["part"], 1)

    def test_moves_up_when_level_is_mastered(self):
        items = {i["part"]: i for i in learning.recommend({(5, 1): [True] * 10, (5, 2): [True] * 3})}
        self.assertEqual(items[5]["level"], 2)
        self.assertEqual({i["part"]: i for i in learning.recommend({(5, 1): [True] * 10})}[5]["level"], 2)

    def test_stays_when_struggling_and_picks_weakest_part(self):
        hist = {(5, 1): [True] * 10, (6, 1): [False, True, False, False, True, False, False]}
        items = {i["part"]: i for i in learning.recommend(hist)}
        self.assertEqual(items[6]["level"], 1)
        self.assertLess(items[6]["mastery"], items[5]["mastery"])
        self.assertEqual(learning.pick_focus([items[5], items[6]])["part"], 6)


class VectorTests(unittest.TestCase):
    def test_pack_round_trip_and_rank(self):
        self.assertEqual([round(v, 3) for v in learning.unpack(learning.pack([0.5, -1.0, 2.0]))], [0.5, -1.0, 2.0])
        matrix = np.array([learning.normalise(v) for v in ([1, 0, 0], [0, 1, 0], [1, 1, 0])], dtype=np.float32)
        hits = grammar_index.rank(matrix, ["a", "b", "c"], [1, 0.1, 0], k=2)
        self.assertEqual([h[0] for h in hits], ["a", "c"])
        self.assertEqual(grammar_index.rank(matrix, ["a", "b", "c"], [0, 0, 1]), [])   # nothing similar enough

    def test_passage_text_strips_html_and_includes_answer(self):
        text = grammar_index.passage_text({"question_text": "She <b>___</b> here.", "option_a": "work", "option_b": "works",
                                           "correct_answer": "B", "explanation_vi": "Chủ ngữ số ít."})
        self.assertEqual(text, "She ___ here. Đáp án: works Chủ ngữ số ít.")


class Stub:
    enabled = True

    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.calls = reply or {}, error, []

    async def post_task(self, task, payload, timeout=60.0):
        self.calls.append((task, payload))
        if self.error:
            raise self.error
        return self.reply


class RouterTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(ai_learning.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.db = patch.object(ai_learning, "db").start()
        self.flags = patch.object(ai_text, "global_flags", return_value={"ai_voice": True})
        self.flags.start()
        self.addCleanup(patch.stopall)

    def test_generate_creates_cards_for_pending_wrong_answers(self):
        rows = [{"id": "q1", "question_text": "She ___ here.", "correct_answer": "B", "option_a": "work", "option_b": "works", "option_c": "", "option_d": ""}]
        self.db.fetch_all.return_value = rows
        self.db.fetch_one.side_effect = [{"n": 0}, {"n": 1}, {"n": 0}]
        stub = Stub({"cards": [{"i": 0, "point": "S-V", "rule": "r", "example_en": "e", "example_vi": "v"}]})
        with patch.object(ai_learning, "ai_router", stub), patch.object(ai_text, "ai_router", stub):
            out = self.client.post("/api/v1/ai/flashcards/generate", json={}).json()
        self.assertEqual(out, {"created": 1, "remaining": 0})
        self.assertEqual(stub.calls[0][0], "flashcards")
        insert = self.db.execute.call_args.args
        self.assertIn("INSERT IGNORE INTO ai_flashcards", insert[0])
        self.assertEqual(insert[1][1:3], ("u1", "q1"))

    def test_generate_with_nothing_pending_does_not_call_ai(self):
        self.db.fetch_all.return_value = []
        stub = Stub()
        with patch.object(ai_learning, "ai_router", stub), patch.object(ai_text, "ai_router", stub):
            self.assertEqual(self.client.post("/api/v1/ai/flashcards/generate", json={}).json(), {"created": 0, "remaining": 0})
        self.assertEqual(stub.calls, [])

    def test_review_schedules_and_checks_ownership(self):
        self.db.fetch_one.return_value = {"id": "c1", "ease": 2.5, "interval_days": 3, "reps": 2, "lapses": 0}
        out = self.client.post("/api/v1/ai/flashcards/c1/review", json={"grade": "good"}).json()
        self.assertEqual(out["intervalDays"], 8)
        self.assertIn("user_id = ?", self.db.fetch_one.call_args.args[0])
        self.db.fetch_one.return_value = None
        self.assertEqual(self.client.post("/api/v1/ai/flashcards/zz/review", json={"grade": "good"}).status_code, 404)
        self.assertEqual(self.client.post("/api/v1/ai/flashcards/c1/review", json={"grade": "bad"}).status_code, 422)

    def test_tutor_cites_only_used_passages_and_handles_no_hits(self):
        passages = [{"id": "g1", "score": 0.8, "text": "since + mốc"}, {"id": "g2", "score": 0.6, "text": "for + khoảng"}]
        stub = Stub({"found": True, "answer": "Dùng since…", "sources": [2]})
        with patch.object(ai_learning, "ai_router", stub), patch.object(ai_text, "ai_router", stub), \
                patch.object(grammar_index, "search", AsyncMock(return_value=passages)):
            out = self.client.post("/api/v1/ai/grammar-tutor/ask", json={"question": "since và for khác nhau?"}).json()
        self.assertEqual([s["id"] for s in out["sources"]], ["g2"])
        with patch.object(ai_learning, "ai_router", Stub()), patch.object(ai_text, "ai_router", Stub()), \
                patch.object(grammar_index, "search", AsyncMock(return_value=[])):
            out = self.client.post("/api/v1/ai/grammar-tutor/ask", json={"question": "câu hỏi lạ"}).json()
        self.assertFalse(out["found"])
        self.assertEqual(out["sources"], [])

    def test_voice_search_needs_the_service_token(self):
        passages = [{"id": "g1", "score": 0.8, "text": "since + mốc"}, {"id": "g2", "score": 0.3, "text": "weak"}]
        with patch.object(ai_learning.config, "AI_SERVICE_TOKEN", "secret"), patch.object(grammar_index, "search", AsyncMock(return_value=passages)):
            body = {"question": "since và for khác nhau"}
            self.assertEqual(self.client.post("/api/v1/ai/grammar-tutor/search", json=body).status_code, 401)
            self.assertEqual(self.client.post("/api/v1/ai/grammar-tutor/search", json=body, headers={"X-AI-Token": "nope"}).status_code, 401)
            out = self.client.post("/api/v1/ai/grammar-tutor/search", json=body, headers={"X-AI-Token": "secret"}).json()
        self.assertEqual(out["passages"], [{"id": "g1", "text": "since + mốc"}])
        with patch.object(ai_learning.config, "AI_SERVICE_TOKEN", ""):
            self.assertEqual(self.client.post("/api/v1/ai/grammar-tutor/search", json=body, headers={"X-AI-Token": ""}).status_code, 401)

    def test_recommendations_use_the_learners_history(self):
        self.db.fetch_all.return_value = [{"part": 5, "level": 1, "is_correct": 1}] * 10
        out = self.client.get("/api/v1/ai/recommendations").json()
        self.assertEqual(out["answered"], 10)
        self.assertEqual({i["part"]: i for i in out["items"]}[5]["level"], 2)


class ModerationTests(unittest.TestCase):
    def run_check(self, user, text, stub, flags=None):
        with patch.object(moderation, "ai_router", stub), patch.object(moderation, "global_flags", return_value={"ai_voice": True} if flags is None else flags), \
                patch.object(moderation, "db") as db:
            return asyncio.run(moderation.check(user, text)), db

    def test_block_is_logged_and_ok_is_not(self):
        out, db = self.run_check({"id": "u", "role": "student"}, "mày ngu quá", Stub({"verdict": "block", "category": "insult", "reason": "Xúc phạm."}))
        self.assertEqual(out["verdict"], "block")
        self.assertEqual(db.execute.call_count, 1)
        out, db = self.run_check({"id": "u", "role": "student"}, "Part 5 khó quá", Stub({"verdict": "ok", "category": "none", "reason": ""}))
        self.assertEqual((out["verdict"], db.execute.call_count), ("ok", 0))

    def test_fails_open_and_skips_admins_and_trivial(self):
        user = {"id": "u", "role": "student"}
        self.assertEqual(self.run_check(user, "hello everyone", Stub(error=AiTaskError(503, "down")))[0]["verdict"], "ok")
        admin_stub = Stub({"verdict": "block", "category": "insult", "reason": "x"})
        self.assertEqual(self.run_check({"id": "a", "role": "admin"}, "hello everyone", admin_stub)[0]["verdict"], "ok")
        self.assertEqual(self.run_check(user, "👍", admin_stub)[0]["verdict"], "ok")
        self.assertEqual(self.run_check(user, "hello everyone", admin_stub, flags={})[0]["verdict"], "ok")
        self.assertEqual(admin_stub.calls, [])


class ChatTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(community_chat.router)
        app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)
        self.db = patch.object(community_chat, "db").start()
        self.addCleanup(patch.stopall)

    def test_blocked_message_is_rejected_with_the_reason_and_not_saved(self):
        verdict = {"verdict": "block", "category": "insult", "reason": "Lời lẽ xúc phạm."}
        with patch.object(community_chat.moderation, "check", AsyncMock(return_value=verdict)):
            r = self.client.post("/api/v1/community-chat/messages", json={"content": "xúc phạm"})
        self.assertEqual(r.status_code, 422)
        self.assertIn("Lời lẽ xúc phạm.", r.json()["detail"])
        self.db.execute.assert_not_called()

    def test_warned_message_is_still_sent(self):
        verdict = {"verdict": "warn", "category": "insult", "reason": "Hơi nặng lời."}
        self.db.fetch_one.return_value = {"id": "m", "user_id": "u1", "parent_id": None, "content": "hmm", "created_at": __import__("datetime").datetime.now(),
                                          "user_name": "A", "user_email": "a@x", "user_role": "student", "avatar_url": None,
                                          "parent_content": None, "parent_user_name": None}
        with patch.object(community_chat.moderation, "check", AsyncMock(return_value=verdict)), \
                patch.object(community_chat.manager, "broadcast", AsyncMock()):
            r = self.client.post("/api/v1/community-chat/messages", json={"content": "hmm"})
        self.assertEqual(r.status_code, 200)
        self.db.execute.assert_called_once()


if __name__ == "__main__":
    unittest.main()
