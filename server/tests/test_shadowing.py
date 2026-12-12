"""Shadowing server layer: WS relay, listening progress + XP, sentence vocab, schedule auto-complete."""
import datetime as dt
import json
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import ai_text, listening, shadowing  # noqa: E402
from app.security import get_current_user  # noqa: E402
from app.services import schedule as sch  # noqa: E402
from app.services.ai_client import AiEndpoint, AiTaskError  # noqa: E402
from tests.test_ai_voice_relay import FakeUpstream, StubRouter  # noqa: E402

URL = "/api/v1/listening/shadow/ws"


class RelayTests(unittest.TestCase):
    def setUp(self):
        self.primary = AiEndpoint("primary", "Mac", "http://mac:8100")
        self.fallback = AiEndpoint("fallback", "Laptop", "https://laptop:8100")
        self.stub = StubRouter([self.primary, self.fallback])
        self.user = {"id": "u1", "role": "student"}
        self.upstreams, self.connects = {}, []
        self.flags = {"ai_voice": True}
        shadowing._active_users.clear()

        def auth(token):
            if token != "good":
                raise HTTPException(status_code=401, detail="Hết phiên")
            return self.user

        async def connect(endpoint):
            self.connects.append(endpoint.key)
            up = self.upstreams.get(endpoint.key)
            if up is None:
                raise OSError("down")
            return up

        for p in (patch.object(shadowing, "ai_router", self.stub), patch.object(shadowing, "_authenticate", auth),
                  patch.object(shadowing, "connect_upstream", connect),
                  patch.object(shadowing, "global_flags", lambda: self.flags)):
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI()
        app.include_router(shadowing.router)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def start(self, **over):
        return json.dumps({"type": "start", "token": "good", "text": "  Hello   world. ", **over})

    def wait_sent(self, up, n):
        for _ in range(200):
            if len(up.sent) >= n:
                return
            time.sleep(0.01)

    def test_url_conversion(self):
        self.assertEqual(shadowing.shadow_url(self.primary), "ws://mac:8100/shadow/ws")
        self.assertEqual(shadowing.shadow_url(self.fallback), "wss://laptop:8100/shadow/ws")

    def test_gatekeeping(self):
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(json.dumps({"type": "hello"}))
            with self.assertRaises(WebSocketDisconnect) as ctx:
                ws.receive_text()
            self.assertEqual(ctx.exception.code, 4400)
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start(token="bad"))
            self.assertEqual(json.loads(ws.receive_text())["code"], "auth")
        self.flags["ai_voice"] = False
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            self.assertEqual(json.loads(ws.receive_text())["code"], "feature_off")
        self.flags["ai_voice"] = True
        for bad in ("", "   ", "x" * 401, 5):
            with self.client.websocket_connect(URL) as ws:
                ws.send_text(self.start(text=bad))
                self.assertEqual(json.loads(ws.receive_text())["code"], "bad_text")

    def test_relays_both_ways_and_drops_extra_token(self):
        up = FakeUpstream([{"type": "ready"}, {"type": "partial", "cursor": 1}, b"bin", {"type": "final", "score": 80}],
                          hold=True)
        self.upstreams["primary"] = up
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            ws.send_bytes(b"\x01" * 640)
            ws.send_text(json.dumps({"type": "start", "token": "again", "text": "Second one"}))
            ws.send_text(json.dumps({"type": "stop"}))
            ws.send_text(json.dumps({"type": "evil", "x": 1}))
            got = []
            for _ in range(4):
                m = ws.receive()
                got.append(m["bytes"] if m.get("bytes") is not None else json.loads(m["text"])["type"])
            self.assertEqual(got, ["ready", "partial", b"bin", "final"])
            self.wait_sent(up, 4)
        sent = [json.loads(s) if isinstance(s, str) else s for s in up.sent]
        self.assertEqual(sent[0], {"type": "start", "text": "Hello world."})
        self.assertEqual(sent[1], b"\x01" * 640)
        self.assertEqual(sent[2], {"type": "start", "text": "Second one"})
        self.assertEqual(sent[3], {"type": "stop"})
        self.assertEqual(len(sent), 4)
        for _ in range(100):
            if up.closed:
                break
            time.sleep(0.01)
        self.assertTrue(up.closed)

    def test_failed_connect_tries_other_endpoint(self):
        self.upstreams["fallback"] = FakeUpstream([{"type": "ready"}], hold=True)
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            self.assertEqual(json.loads(ws.receive_text())["type"], "ready")
        self.assertEqual(self.connects, ["primary", "fallback"])

    def test_no_server(self):
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            self.assertEqual(json.loads(ws.receive_text())["code"], "ai_unavailable")
        self.assertEqual(shadowing._active_users, set())

    def test_second_socket_refused(self):
        self.upstreams["primary"] = FakeUpstream([{"type": "ready"}], hold=True)
        with self.client.websocket_connect(URL) as a:
            a.send_text(self.start())
            self.assertEqual(json.loads(a.receive_text())["type"], "ready")
            with self.client.websocket_connect(URL) as b:
                b.send_text(self.start())
                self.assertEqual(json.loads(b.receive_text())["code"], "already_active")

    def test_oversized_frame_closes(self):
        up = FakeUpstream([], hold=True)
        self.upstreams["primary"] = up
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            ws.send_bytes(b"\x00" * (64 * 1024 + 1))
            self.assertEqual(json.loads(ws.receive_text())["code"], "frame_too_large")

    def test_turn_audio_cap_then_new_turn_resets(self):
        up = FakeUpstream([], hold=True)
        self.upstreams["primary"] = up
        chunk = b"\x00" * 60000
        with self.client.websocket_connect(URL) as ws:
            ws.send_text(self.start())
            for _ in range(17):                     # 1,020,000 bytes > 960,000
                ws.send_bytes(chunk)
            self.assertEqual(json.loads(ws.receive_text())["code"], "audio_too_long")
            ws.send_text(json.dumps({"type": "start", "text": "Next"}))
            ws.send_bytes(b"\x01" * 100)
            self.wait_sent(up, 1 + 16 + 1 + 1 + 1)
        sent = up.sent
        self.assertEqual(sum(1 for s in sent if isinstance(s, bytes)), 16 + 1)
        self.assertIn(json.dumps({"type": "stop"}), sent)
        self.assertEqual(sent[-1], b"\x01" * 100)


class ProgressTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(listening.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.db = patch.object(listening, "db").start()
        self.db.fetch_one.side_effect = self.fetch_one
        self.existing = None
        self.xp = patch.object(listening, "award_xp", return_value={"awarded": True, "xp_added": 3}).start()
        self.addCleanup(patch.stopall)

    def fetch_one(self, sql, params=(), *a, **k):
        if "listening_sets" in sql:
            return {"sentence_count": 4}
        return self.existing

    def post(self, score, mode="shadowing", sid="s1", completed=False):
        return self.client.post("/api/v1/listening/progress", json={
            "set_id": "set1", "mode": mode, "sentence_id": sid, "score": score, "completed": completed})

    def saved(self):
        args = self.db.execute.call_args[0][1]
        return {"completed": json.loads(args[5]), "scores": json.loads(args[6]), "rate": args[7], "total": args[8]}

    def test_pass_awards_xp_and_marks_completed(self):
        r = self.post(85)
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual((data["xp"], data["completedCount"], data["completionRate"], data["totalScore"]), (3, 1, 25.0, 85))
        key = self.xp.call_args.kwargs["dedupe_key"]
        day = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).strftime("%Y-%m-%d")
        self.assertEqual(key, f"shadow:u1:s1:{day}")
        self.assertEqual(self.xp.call_args[0][:3], ("u1", 3, "shadowing"))

    def test_client_completed_flag_is_ignored(self):
        r = self.post(40, completed=True)
        self.assertEqual((r.json()["xp"], r.json()["completedCount"]), (0, 0))
        self.xp.assert_not_called()
        self.assertEqual(self.saved()["scores"]["s1"]["score"], 40)
        self.assertEqual(self.saved()["completed"], [])

    def test_keeps_best_score_and_aggregates(self):
        self.existing = {"id": "x", "completed_sentences": json.dumps(["s1"]),
                         "sentence_scores": json.dumps({"s1": {"score": 90, "attempts": 1}, "s2": {"score": 50}}),
                         "total_score": 140, "total_hints_used": 0}
        self.post(60, sid="s1")
        saved = self.saved()
        self.assertEqual(saved["scores"]["s1"]["score"], 90)
        self.assertEqual(saved["scores"]["s1"]["lastScore"], 60)
        self.assertEqual(saved["scores"]["s1"]["attempts"], 2)
        self.assertEqual((saved["total"], saved["completed"]), (140, ["s1"]))
        self.xp.assert_not_called()           # 60 now: no XP even though best was 90
        self.post(75, sid="s2")
        saved = self.saved()
        self.assertEqual((saved["total"], saved["completed"], saved["rate"]), (165, ["s1", "s2"], 50.0))

    def test_xp_failure_never_loses_progress(self):
        self.xp.side_effect = RuntimeError("db")
        r = self.post(95)
        self.assertEqual((r.status_code, r.json()["xp"], r.json()["completedCount"]), (200, 0, 1))
        self.db.execute.assert_called_once()

    def test_duplicate_xp_is_zero_and_score_clamped(self):
        self.xp.return_value = {"awarded": False, "reason": "duplicate_event"}
        self.assertEqual(self.post(999).json()["xp"], 0)
        self.assertEqual(self.saved()["scores"]["s1"]["score"], 100)

    def test_old_modes_unchanged(self):
        r = self.post(10, mode="dictation", completed=True)
        self.assertEqual((r.json()["xp"], r.json()["completedCount"], r.json()["totalScore"]), (0, 1, 10))
        self.xp.assert_not_called()
        self.assertEqual(self.post(1, mode="Bad Mode!").status_code, 422)


class SentenceVocabTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(shadowing.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.db = patch.object(shadowing, "db").start()
        self.router = MagicMock(enabled=True)
        self.router.post_task = AsyncMock(return_value={"items": [
            {"term": "nurtured", "ipa": "/x/", "pos": "adj", "meaning_vi": "được nuôi dưỡng", "kind": "word"},
            {"term": "", "meaning_vi": "x"}]})
        patch.object(shadowing, "ai_router", self.router).start()
        patch.object(ai_text, "ai_router", self.router).start()
        patch.object(ai_text, "global_flags", return_value={"ai_voice": True}).start()
        self.addCleanup(patch.stopall)
        self.cache = None
        self.db.fetch_one.side_effect = lambda sql, p=(), **k: (
            self.cache if "listening_sentence_vocab" in sql else {"text": "And you deserve to be nurtured.", "level": "easy"})

    def call(self):
        return self.client.post("/api/v1/listening/sentence-vocab", json={"sentenceId": "s1"})

    def test_miss_calls_ai_and_caches(self):
        r = self.call()
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["items"], [{"term": "nurtured", "ipa": "/x/", "pos": "adj",
                                              "meaningVi": "được nuôi dưỡng", "kind": "word"}])
        self.assertEqual(self.router.post_task.call_args[0][0], "sentence_vocab")
        self.assertIn("INSERT IGNORE INTO listening_sentence_vocab", self.db.execute.call_args[0][0])

    def test_cache_hit_skips_ai(self):
        self.cache = {"items": json.dumps([{"term": "a", "ipa": "", "pos": "", "meaningVi": "b", "kind": "word"}])}
        r = self.call()
        self.assertEqual(r.json()["items"][0]["term"], "a")
        self.router.post_task.assert_not_called()

    def test_ai_error_not_cached(self):
        self.router.post_task.side_effect = AiTaskError(503, "AI đang bận")
        r = self.call()
        self.assertEqual((r.status_code, r.json()["detail"]), (503, "AI đang bận"))
        self.db.execute.assert_not_called()

    def test_empty_result_not_cached_and_unknown_sentence(self):
        self.router.post_task.return_value = {"items": []}
        self.assertEqual(self.call().status_code, 503)
        self.db.execute.assert_not_called()
        self.db.fetch_one.side_effect = lambda sql, p=(), **k: None
        self.assertEqual(self.call().status_code, 404)

    def test_gating(self):
        ai_text.global_flags.return_value = {"ai_voice": False}
        self.assertEqual(self.call().status_code, 403)


class ScheduleListeningTests(unittest.TestCase):
    def test_listening_sessions_complete_on_their_day(self):
        today = dt.date(2026, 11, 10)
        sessions = [
            {"id": "a", "date": "2026-11-09", "activity": "listening", "part": None, "status": "planned"},
            {"id": "b", "date": "2026-11-10", "activity": "listening", "part": None, "status": "planned"},
            {"id": "c", "date": "2026-11-09", "activity": "listening", "part": None, "status": "done"},
            {"id": "d", "date": "2026-11-12", "activity": "listening", "part": None, "status": "planned"},
            {"id": "e", "date": "2026-11-09", "activity": "grammar", "part": None, "status": "planned"},
        ]
        out = sch.auto_complete(sessions, {}, [], today, [], [dt.date(2026, 11, 9), "2026-11-12"])
        self.assertEqual(out, ["a"])

    def test_default_has_no_listening_effect(self):
        s = [{"id": "a", "date": "2026-11-09", "activity": "listening", "status": "planned"}]
        self.assertEqual(sch.auto_complete(s, {}, [], dt.date(2026, 11, 10)), [])


if __name__ == "__main__":
    unittest.main()


class LibraryListTests(unittest.TestCase):
    """GET /listening/sets trả thêm tiến độ Shadowing và lọc bài đang học dở."""

    def setUp(self):
        app = FastAPI()
        app.include_router(listening.router)
        app.dependency_overrides[listening.get_optional_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)
        self.db = patch.object(listening, "db").start()
        self.db.fetch_one.return_value = {"total": 1}
        self.db.fetch_all.return_value = [{
            "id": "s1", "category_id": "c", "title": "T", "description": None, "part": "Part 3",
            "difficulty": "easy", "difficulty_level": 2, "audio_url": "", "is_pro": 0, "has_video": 1,
            "video_source_type": "youtube", "cover_image": "", "sentence_count": 10, "order_index": 1,
            "category_name": "Cat", "completion_rate": 20, "last_sentence_index": 2, "total_score": 0,
            "last_studied_at": None, "shadow_completion_rate": 60, "shadow_sentence_index": 6,
            "shadow_last_studied_at": dt.datetime(2026, 1, 2, 3, 4, 5), "progress_status": "in_progress",
            "notes_count": 0,
        }]
        self.addCleanup(patch.stopall)

    def test_returns_shadowing_progress(self):
        r = self.client.get("/api/v1/listening/sets?continue_only=true")
        self.assertEqual(r.status_code, 200, r.text)
        s = r.json()["sets"][0]
        self.assertEqual((s["shadowingRate"], s["shadowingSentenceIndex"]), (60.0, 6))
        self.assertEqual(s["shadowingLastStudiedAt"], "2026-01-02T03:04:05")
        sql, params = self.db.fetch_all.call_args_list[0][0]  # first call = the sets page
        self.assertIn("mode = 'shadowing'", sql)
        self.assertIn("ps.completion_rate < 100", sql)
        self.assertEqual(params[:2], ("u1", "u1"))
