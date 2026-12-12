import asyncio
import datetime
import json
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import ai_assistant, ai_learning, ai_text  # noqa: E402
from app.security import get_current_user  # noqa: E402
from app.services import grammar_index  # noqa: E402
from app.services.ai_client import AiEndpoint, AiRouter, AiTaskError  # noqa: E402

PLAN = {"title": "Kế hoạch", "summary": "s", "weeks": 4, "startDate": "2026-11-16", "endDate": "2026-12-13",
        "sessions": [{"date": "2026-11-16", "weekday": 1, "startTime": "19:30", "minutes": 30, "activity": "vocabulary",
                      "part": 0, "level": 0, "title": "Từ vựng", "note": ""}], "warnings": []}


class StubRouter:
    enabled = True

    def __init__(self, deltas=(), error=None, plan=None, stream_error=None):
        self.deltas, self.error, self.plan, self.stream_error = list(deltas), error, plan or {"title": "raw", "sessions": []}, stream_error
        self.stream_calls, self.task_calls, self.closed = [], [], False

    async def stream(self, path, json, timeout=180.0):
        self.stream_calls.append((path, json))
        if self.stream_error:
            raise self.stream_error
        try:
            for d in self.deltas:
                yield {"delta": d}
                await asyncio.sleep(0)
            if self.error:
                yield {"error": self.error}
            else:
                yield {"done": True}
        finally:
            self.closed = True

    async def post_task(self, task, payload, timeout=60.0):
        self.task_calls.append((task, payload))
        if isinstance(self.plan, Exception):
            raise self.plan
        return self.plan


def events(response):
    return [json.loads(x) for x in response.text.splitlines() if x.strip()]


class ChatTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(ai_assistant.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.db = patch.object(ai_assistant, "db").start()
        self.db.execute.return_value = 7
        self.db.fetch_all.return_value = []
        patch.object(ai_text, "global_flags", return_value={"ai_voice": True}).start()
        patch.object(ai_assistant, "build_context", return_value="- Hôm nay: Thứ 3").start()
        patch.object(grammar_index, "search", AsyncMock(return_value=[
            {"id": "g1", "score": 0.8, "text": "since + mốc thời gian " * 30}, {"id": "g2", "score": 0.3, "text": "weak"}])).start()
        ai_assistant._active.clear()
        self.addCleanup(patch.stopall)
        self.addCleanup(ai_assistant._active.clear)

    def use(self, router):
        patch.object(ai_assistant, "ai_router", router).start()
        patch.object(ai_text, "ai_router", router).start()
        return router

    def saved(self):
        return [c.args for c in self.db.execute.call_args_list if "INSERT INTO ai_messages" in c.args[0]]

    def test_event_order_meta_deltas_done_and_storage(self):
        stub = self.use(StubRouter(["Hello ", "world"]))
        r = self.client.post("/api/v1/ai/assistant/chat", json={"message": "  since hay for?  "})
        ev = events(r)
        self.assertEqual([e["type"] for e in ev], ["meta", "delta", "delta", "done"])
        meta = ev[0]
        self.assertEqual(meta["title"], "since hay for?")
        self.assertEqual([s["id"] for s in meta["sources"]], ["g1"])      # the weak passage is dropped
        self.assertLessEqual(len(meta["sources"][0]["text"]), 300)
        self.assertEqual("".join(e["text"] for e in ev if e["type"] == "delta"), "Hello world")
        self.assertEqual(ev[-1], {"type": "done", "messageId": 7})
        self.assertEqual([(a[1][1], a[1][2]) for a in self.saved()], [("user", "since hay for?"), ("assistant", "Hello world")])
        system = stub.stream_calls[0][1]["messages"][0]["content"]
        self.assertIn("Thứ 3", system)
        self.assertIn("since + mốc", system)
        self.assertEqual(stub.stream_calls[0][1]["messages"][-1], {"role": "user", "content": "since hay for?"})
        self.assertNotIn("u1", ai_assistant._active)      # lock released

    def test_marker_split_across_deltas_is_hidden_and_plan_emitted(self):
        stub = self.use(StubRouter(["Đây là kế hoạch.\n[[PL", "AN]]"], plan={"title": "raw", "sessions": [1]}))
        fake = MagicMock(return_value=PLAN)
        with patch.object(ai_assistant, "normalize_plan_fn", fake):
            r = self.client.post("/api/v1/ai/assistant/chat", json={"message": "Lập lịch 6 tuần cho mình"})
        ev = events(r)
        self.assertNotIn("[[", r.text)
        self.assertEqual("".join(e["text"] for e in ev if e["type"] == "delta"), "Đây là kế hoạch.\n")
        self.assertEqual([e["type"] for e in ev][-2:], ["plan", "done"])
        self.assertIn({"type": "status", "stage": "planning"}, ev)
        self.assertEqual(ev[-2]["plan"], PLAN)
        task, payload = stub.task_calls[0]
        self.assertEqual(task, "study_plan")
        self.assertEqual(payload["weeks"], 6)
        self.assertEqual(payload["daily_minutes"], 30)
        self.assertEqual(datetime.date.fromisoformat(payload["start_date"]).weekday(), 0)
        raw, start, minutes = fake.call_args.args
        self.assertEqual((raw["title"], minutes, start.isoformat()), ("raw", 30, payload["start_date"]))
        self.assertEqual(self.saved()[-1][1][2], "Đây là kế hoạch.")     # saved without the marker

    def test_marker_prefix_that_is_not_the_marker_is_released(self):
        self.use(StubRouter(["Giá [[tham", " khảo]] ok [["]))
        ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"message": "hi"}))
        self.assertEqual("".join(e["text"] for e in ev if e["type"] == "delta"), "Giá [[tham khảo]] ok [[")

    def test_plan_failure_keeps_the_answer(self):
        self.use(StubRouter(["ok\n[[PLAN]]"], plan=AiTaskError(422, "x")))
        ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"message": "lộ trình"}))
        self.assertEqual([e["type"] for e in ev], ["meta", "delta", "status", "error", "done"])
        self.assertEqual(ev[3]["message"], "Chưa tạo được kế hoạch, hãy thử lại.")
        with patch.object(ai_assistant, "normalize_plan_fn", side_effect=ValueError("nothing")):
            self.use(StubRouter(["ok\n[[PLAN]]"]))
            ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"message": "lộ trình"}))
        self.assertEqual(ev[-2]["type"], "error")

    def test_upstream_error_is_reported_and_partial_text_saved(self):
        self.use(StubRouter(["Một nửa"], error="Máy chủ AI bị ngắt giữa chừng."))
        ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"message": "hi"}))
        self.assertEqual(ev[-1], {"type": "error", "message": "Máy chủ AI bị ngắt giữa chừng."})
        self.assertEqual(self.saved()[-1][1][2], "Một nửa")
        self.assertNotIn("u1", ai_assistant._active)

    def test_no_ai_server_gives_error_event(self):
        self.use(StubRouter(stream_error=AiTaskError(503, "Máy chủ AI chưa sẵn sàng.")))
        ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"message": "hi"}))
        self.assertEqual(ev[-1], {"type": "error", "message": "Máy chủ AI chưa sẵn sàng."})

    def test_ownership_is_checked_and_missing_is_404(self):
        self.use(StubRouter(["x"]))
        self.db.fetch_one.return_value = None
        r = self.client.post("/api/v1/ai/assistant/chat", json={"conversation_id": "c9", "message": "hi"})
        self.assertEqual(r.status_code, 404)
        sql, params = self.db.fetch_one.call_args.args[:2]
        self.assertIn("c.user_id = ?", sql)
        self.assertEqual(params, ("c9", "u1"))
        self.assertNotIn("u1", ai_assistant._active)
        for call in (self.client.get, self.client.delete):
            self.assertEqual(call("/api/v1/ai/assistant/conversations/c9").status_code, 404)
        self.assertEqual(self.client.patch("/api/v1/ai/assistant/conversations/c9", json={"title": "x"}).status_code, 404)
        self.assertEqual(self.saved(), [])

    def test_second_concurrent_stream_gets_429(self):
        self.use(StubRouter(["x"]))
        ai_assistant._active["u1"] = time.monotonic()
        r = self.client.post("/api/v1/ai/assistant/chat", json={"message": "hi"})
        self.assertEqual(r.status_code, 429)
        self.assertEqual(r.json()["detail"], "Bạn đang có một câu trả lời đang chạy.")
        ai_assistant._active["u1"] = time.monotonic() - ai_assistant.STALE_LOCK_SECONDS - 1   # stale lock expires
        self.assertEqual(self.client.post("/api/v1/ai/assistant/chat", json={"message": "hi"}).status_code, 200)

    def test_existing_conversation_sends_trimmed_history(self):
        stub = self.use(StubRouter(["ok"]))
        self.db.fetch_one.return_value = {"id": "c1", "created_at": "t", "summary": None, "first_message": "câu đầu"}
        self.db.fetch_all.return_value = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"m{i:02d} " + "x" * 996}
                                          for i in range(10)]
        ev = events(self.client.post("/api/v1/ai/assistant/chat", json={"conversation_id": "c1", "message": "tiếp"}))
        self.assertEqual(ev[0]["conversationId"], "c1")
        self.assertEqual(ev[0]["title"], "câu đầu")
        msgs = stub.stream_calls[0][1]["messages"]
        history = msgs[1:-1]
        self.assertLessEqual(sum(len(m["content"]) for m in history), ai_assistant.HISTORY_CHARS)
        self.assertEqual([m["content"][:3] for m in history], ["m04", "m05", "m06", "m07", "m08", "m09"][-len(history):])
        self.assertTrue(history[-1]["content"].startswith("m09"))      # newest kept, oldest dropped
        self.assertEqual(msgs[-1]["content"], "tiếp")

    def test_trim_history_unit(self):
        msgs = [{"role": "user", "content": "a" * 4000}, {"role": "assistant", "content": "b" * 3000}, {"role": "user", "content": "c" * 100}]
        out = ai_assistant.trim_history(msgs, 6000)
        self.assertEqual([m["content"][0] for m in out], ["b", "c"])
        self.assertEqual(len(ai_assistant.trim_history([{"role": "user", "content": "z" * 9000}], 6000)[0]["content"]), 6000)

    def test_client_disconnect_saves_partial_and_closes_upstream(self):
        stub = StubRouter(["Nửa ", "câu ", "chưa ", "xong"])

        async def go():
            gen = ai_assistant._answer(self.user, "c1", "t", "hi", [])
            ai_assistant._active["u1"] = time.monotonic()
            first = [json.loads(await gen.__anext__()) for _ in range(3)]    # meta + two deltas
            await gen.aclose()
            return first
        with patch.object(ai_assistant, "ai_router", stub), patch.object(ai_assistant, "_append") as append:
            first = asyncio.run(go())
        self.assertEqual([e["type"] for e in first], ["meta", "delta", "delta"])
        self.assertTrue(stub.closed)
        append.assert_called_once_with("c1", "assistant", "Nửa câu")
        self.assertNotIn("u1", ai_assistant._active)

    def test_list_voice_filter_rename_and_delete(self):
        self.db.fetch_all.return_value = [
            {"id": "c1", "turns": 2, "created_at": "2026-11-10", "summary": '{"title": "Tên riêng"}', "first_message": "x"},
            {"id": "c2", "turns": 1, "created_at": "2026-11-09", "summary": None, "first_message": "y" * 100}]
        out = self.client.get("/api/v1/ai/assistant/conversations").json()["data"]
        self.assertEqual([c["title"] for c in out], ["Tên riêng", "y" * 60])
        self.assertIn("c.mode = 'chat'", self.db.fetch_all.call_args.args[0])
        self.db.fetch_one.return_value = {"id": "c1", "created_at": "t", "summary": None, "first_message": "x"}
        r = self.client.patch("/api/v1/ai/assistant/conversations/c1", json={"title": " Mới  đây "})
        self.assertEqual(r.json()["data"]["title"], "Mới đây")
        self.assertEqual(json.loads(self.db.execute.call_args.args[1][0]), {"title": "Mới đây"})
        self.assertEqual(self.client.delete("/api/v1/ai/assistant/conversations/c1").json(), {"success": True})

    def test_validation(self):
        self.use(StubRouter())
        self.assertEqual(self.client.post("/api/v1/ai/assistant/chat", json={"message": ""}).status_code, 422)
        self.assertEqual(self.client.post("/api/v1/ai/assistant/chat", json={"message": "x" * 2001}).status_code, 422)


class ContextTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student", "streak_days": 3, "last_study_date": None}
        self.db = patch.object(ai_assistant, "db").start()
        self.sessions = None

        def fetch_all(sql, params=(), use_cache=True):
            if "study_sessions" in sql:
                if self.sessions is None:
                    raise RuntimeError("Table 'study_sessions' doesn't exist")
                return self.sessions
            return []
        self.db.fetch_all.side_effect = fetch_all
        self.db.fetch_one.side_effect = lambda sql, params=(), use_cache=True: (
            {"target_score": 750, "target_date": datetime.date(2027, 1, 20), "daily_goal_minutes": 45} if "user_study_goals" in sql
            else {"due": 4} if "ai_flashcards" in sql else None)
        stats = {"window_days": 30, "active_days": 9, "accuracy_by_part": {"Part 5": {"answered": 40, "correct": 28, "accuracy_percent": 70}},
                 "unresolved_wrong_questions_by_part": {"Part 5": 12}, "highest_level_reached_by_part": {"Part 5": 2}}
        patch.object(ai_assistant, "collect_stats", return_value=stats).start()
        patch("app.services.study_progress_service.get_ai_score_prediction", return_value={
            "predictedScore": 600, "predictedRange": [570, 635], "daysRemaining": 70}).start()
        patch.object(ai_learning, "recommendations", return_value={"focus": {"part": 6, "level": 1, "reason": "Hãy làm thêm."}}).start()
        patch.object(ai_assistant, "get_vietnam_today", return_value=datetime.date(2026, 11, 11)).start()
        self.addCleanup(patch.stopall)

    def test_formats_profile_without_schedule_table(self):
        text = ai_assistant.build_context(self.user)
        for expected in ("Thứ 4, 2026-11-11", "Part 5 70% (40 câu)", "Câu sai chưa ôn: Part 5: 12", "mục tiêu 750 điểm",
                         "ngày thi 2027-01-20", "học 45 phút/ngày", "~600", "còn 70 ngày", "Part 6 Level 1", "4 thẻ"):
            self.assertIn(expected, text)
        self.assertNotIn("Lịch học tuần này", text)
        self.assertLessEqual(len(text), ai_assistant.CONTEXT_CHARS)

    def test_includes_this_weeks_sessions_when_present(self):
        self.sessions = [{"session_date": datetime.date(2026, 11, 12), "start_time": datetime.timedelta(hours=19, minutes=30),
                          "minutes": 40, "activity": "practice_level", "part": 5, "level": 2, "title": "Luyện Part 5", "status": "planned"}]
        text = ai_assistant.build_context(self.user)
        self.assertIn("Lịch học tuần này", text)
        self.assertIn("Thứ 5 19:30 40': Luyện Part 5 Part 5 [planned]", text)
        week = self.db.fetch_all.call_args_list[-1].args[1]
        self.assertEqual((week[1], week[2]), (datetime.date(2026, 11, 9), datetime.date(2026, 11, 15)))

    def test_survives_every_source_failing(self):
        self.db.fetch_one.side_effect = RuntimeError("db down")
        self.db.fetch_all.side_effect = RuntimeError("db down")
        with patch.object(ai_assistant, "collect_stats", side_effect=RuntimeError), \
                patch.object(ai_learning, "recommendations", side_effect=RuntimeError):
            text = ai_assistant.build_context(self.user)
        self.assertIn("Hôm nay", text)

    def test_context_is_capped(self):
        self.sessions = [{"session_date": datetime.date(2026, 11, 12), "start_time": "19:30:00", "minutes": 40, "activity": "custom",
                          "part": 0, "level": 0, "title": "t" * 300, "status": "planned"}] * 21
        self.assertLessEqual(len(ai_assistant.build_context(self.user)), ai_assistant.CONTEXT_CHARS)


class Helpers(unittest.TestCase):
    def test_marker_filter_char_by_char(self):
        f = ai_assistant.MarkerFilter()
        out = "".join(f.feed(c) for c in "ab\n[[PLAN]]zzz") + f.flush()
        self.assertEqual(out, "ab\n")
        self.assertTrue(f.found)

    def test_next_monday_and_weeks(self):
        self.assertEqual(ai_assistant.next_monday(datetime.date(2026, 11, 9)), datetime.date(2026, 11, 9))
        self.assertEqual(ai_assistant.next_monday(datetime.date(2026, 11, 10)), datetime.date(2026, 11, 16))
        self.assertEqual(ai_assistant.parse_weeks(["muốn học 2 tháng"]), 8)
        self.assertEqual(ai_assistant.parse_weeks(["12 tuần", "chắc 3 tuần thôi"]), 3)
        self.assertEqual(ai_assistant.parse_weeks(["20 weeks"]), 8)
        self.assertEqual(ai_assistant.parse_weeks(["không nói"]), 4)


# ----------------------------------------------------------------------------- AiRouter.stream
class Body(httpx.AsyncByteStream):
    def __init__(self, chunks, fail=None):
        self.chunks, self.fail, self.closed = chunks, fail, False

    async def __aiter__(self):
        for c in self.chunks:
            yield c
        if self.fail:
            raise self.fail

    async def aclose(self):
        self.closed = True


def line(obj):
    return (json.dumps(obj) + "\n").encode()


class RouterStreamTests(unittest.TestCase):
    def make(self, handlers):
        calls = []

        def handle(request: httpx.Request):
            if request.url.path == "/health":
                return httpx.Response(200, json={"ok": True, "llm": "m", "profile": "p"})
            calls.append(request.url.host)
            return handlers[request.url.host](request)
        client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
        router = AiRouter([AiEndpoint("primary", "Mac", "http://mac"), AiEndpoint("fallback", "Laptop", "http://laptop")],
                          force="", ttl=60, client=client)
        return router, calls

    def collect(self, router):
        async def go():
            return [e async for e in router.stream("/chat/stream", {"messages": []})]
        return asyncio.run(go())

    def test_fails_over_before_first_byte(self):
        def boom(request):
            raise httpx.ConnectError("refused")
        router, calls = self.make({"mac": boom, "laptop": lambda r: httpx.Response(200, stream=Body([line({"delta": "a"}), line({"done": True})]))})
        self.assertEqual(self.collect(router), [{"delta": "a"}, {"done": True}])
        self.assertEqual(calls, ["mac", "laptop"])
        self.assertFalse(router._health["primary"].ok)

    def test_fails_over_on_5xx(self):
        router, calls = self.make({"mac": lambda r: httpx.Response(500),
                                   "laptop": lambda r: httpx.Response(200, stream=Body([line({"done": True})]))})
        self.assertEqual(self.collect(router), [{"done": True}])
        self.assertEqual(calls, ["mac", "laptop"])

    def test_error_after_first_byte_is_yielded_not_failed_over(self):
        body = Body([line({"delta": "a"})], fail=httpx.ReadError("reset"))
        router, calls = self.make({"mac": lambda r: httpx.Response(200, stream=body),
                                   "laptop": lambda r: httpx.Response(200, stream=Body([line({"done": True})]))})
        self.assertEqual(self.collect(router), [{"delta": "a"}, {"error": "Máy chủ AI bị ngắt giữa chừng."}])
        self.assertEqual(calls, ["mac"])

    def test_nothing_reachable_raises_503(self):
        def boom(request):
            raise httpx.ConnectError("refused")
        router, _ = self.make({"mac": boom, "laptop": boom})
        with self.assertRaises(AiTaskError) as ctx:
            self.collect(router)
        self.assertEqual(ctx.exception.status, 503)

    def test_rejected_input_is_422(self):
        router, _ = self.make({"mac": lambda r: httpx.Response(400), "laptop": lambda r: httpx.Response(400)})
        with self.assertRaises(AiTaskError) as ctx:
            self.collect(router)
        self.assertEqual(ctx.exception.status, 422)

    def test_stopping_early_closes_the_upstream_stream(self):
        body = Body([line({"delta": "a"}), line({"delta": "b"}), line({"done": True})])
        router, _ = self.make({"mac": lambda r: httpx.Response(200, stream=body), "laptop": lambda r: httpx.Response(500)})

        async def go():
            gen = router.stream("/chat/stream", {})
            first = await gen.__anext__()
            await gen.aclose()
            return first
        self.assertEqual(asyncio.run(go()), {"delta": "a"})
        self.assertTrue(body.closed)


class TranscribeTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "u1", "role": "student"}
        app = FastAPI()
        app.include_router(ai_assistant.router)
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.router = StubRouter()
        self.router.post_audio = AsyncMock(return_value={"text": " hello there ", "language": "en", "seconds": 1.0})
        patch.object(ai_assistant, "ai_router", self.router).start()
        patch.object(ai_text, "ai_router", self.router).start()
        patch.object(ai_text, "global_flags", return_value={"ai_voice": True}).start()
        self.addCleanup(patch.stopall)

    def post(self, n, qs=""):
        return self.client.post(f"/api/v1/ai/assistant/transcribe{qs}", content=b"\x01\x00" * (n // 2))

    def test_ok_auto_asks_the_ai_service_to_detect_the_language(self):
        r = self.post(32000)
        self.assertEqual((r.status_code, r.json()), (200, {"text": "hello there", "language": "en"}))
        path, pcm, params = self.router.post_audio.call_args[0][:3]
        self.assertEqual((path, len(pcm), params), ("/stt/transcribe", 32000, {"language": "auto"}))

    def test_language_forwarded(self):
        self.post(32000, "?language=vi")
        self.assertEqual(self.router.post_audio.call_args[0][2], {"language": "vi"})
        self.assertEqual(self.post(32000, "?language=fr").status_code, 422)

    def test_size_limits(self):
        self.assertEqual(self.post(1920000).status_code, 200)
        self.assertEqual(self.post(1920002).status_code, 413)
        self.assertEqual(self.post(6000).status_code, 422)

    def test_gating_and_errors(self):
        self.router.post_audio.side_effect = AiTaskError(503, "AI bận")
        r = self.post(32000)
        self.assertEqual((r.status_code, r.json()["detail"]), (503, "AI bận"))
        ai_text.global_flags.return_value = {"ai_voice": False}
        self.assertEqual(self.post(32000).status_code, 403)


class WantsPlanTests(unittest.TestCase):
    def test_only_explicit_schedule_requests_build_a_plan(self):
        from app.routers.ai_assistant import wants_plan
        for yes in ("Lên giúp mình kế hoạch học 4 tuần", "tạo thời khóa biểu cho mình", "Make me a study plan", "xếp lịch học tối"):
            self.assertTrue(wants_plan(yes), yes)
        for no in ("Mình yếu phần nào nhất? Gợi ý mình luyện gì tiếp.", "Phân biệt affect và effect", ""):
            self.assertFalse(wants_plan(no), no)


if __name__ == "__main__":
    unittest.main()
