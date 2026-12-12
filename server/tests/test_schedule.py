import asyncio
import datetime as dt
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import schedule as router_mod  # noqa: E402
from app.services import schedule as sch  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402

D = dt.date
TODAY = D(2026, 11, 10)  # Tuesday


def tpl(weekday=1, start="19:00", minutes=30, activity="vocabulary", **kw):
    return {"weekday": weekday, "start_time": start, "minutes": minutes, "activity": activity,
            "part": kw.get("part", 0), "level": kw.get("level", 0), "title": kw.get("title", "T"), "note": kw.get("note", "")}


class NormalizeTests(unittest.TestCase):
    def norm(self, sessions, weeks=2, start=D(2026, 11, 9), daily=30):
        return sch.normalize_plan({"title": " Plan ", "weeks": weeks, "summary_vi": "ok", "sessions": sessions}, start, daily)

    def test_expands_over_weeks(self):
        out = self.norm([tpl(1), tpl(3)], weeks=3)
        self.assertEqual(len(out["sessions"]), 6)
        self.assertEqual(out["sessions"][0]["date"], "2026-11-09")
        self.assertEqual(out["startDate"], "2026-11-09")
        self.assertEqual(out["endDate"], "2026-11-29")
        self.assertEqual(out["title"], "Plan")
        self.assertEqual(out["summary"], "ok")
        self.assertEqual(out["sessions"][0]["weekday"], 1)

    def test_start_mid_week_skips_past_days(self):
        out = self.norm([tpl(1), tpl(3), tpl(5)], weeks=1, start=D(2026, 11, 11))  # Wednesday
        self.assertEqual([s["date"] for s in out["sessions"]], ["2026-11-11", "2026-11-13"])

    def test_weeks_clamped_and_default(self):
        self.assertEqual(self.norm([tpl()], weeks=99)["weeks"], 8)
        self.assertEqual(self.norm([tpl()], weeks=0)["weeks"], 1)
        out = sch.normalize_plan({"sessions": [tpl()]}, D(2026, 11, 9), 30)
        self.assertEqual(out["weeks"], 4)
        self.assertEqual(out["title"], "Kế hoạch học TOEIC")

    def test_drops_invalid(self):
        out = self.norm([tpl(activity="dance"), tpl(weekday=8), tpl(weekday=0), tpl(start="25:00"), tpl(start="abc"),
                         tpl(start="04:30"), tpl(start="23:45"), tpl(2)], weeks=1)
        self.assertEqual(len(out["sessions"]), 1)
        self.assertEqual(len(out["warnings"]), 7)

    def test_practice_level_needs_part_and_level(self):
        out = self.norm([tpl(1, activity="practice_level", part=5, level=2),
                         tpl(2, activity="practice_level", part=0, level=2),
                         tpl(3, activity="practice_level", part=8, level=2),
                         tpl(4, activity="practice_level", part=5, level=6)], weeks=1)
        self.assertEqual(len(out["sessions"]), 1)
        self.assertEqual((out["sessions"][0]["part"], out["sessions"][0]["level"]), (5, 2))

    def test_other_activity_keeps_part_level_only_if_valid(self):
        out = self.norm([tpl(1, activity="listening", part=2, level=9)], weeks=1)
        self.assertEqual((out["sessions"][0]["part"], out["sessions"][0]["level"]), (2, None))
        out = self.norm([tpl(1, activity="grammar")], weeks=1)
        self.assertEqual((out["sessions"][0]["part"], out["sessions"][0]["level"]), (None, None))

    def test_minutes_clamped(self):
        out = self.norm([tpl(1, minutes=3), tpl(2, minutes=999)], weeks=1, daily=200)
        self.assertEqual([s["minutes"] for s in out["sessions"]], [10, 180])

    def test_overlap_keeps_earlier(self):
        out = self.norm([tpl(1, "19:30", 30, title="B"), tpl(1, "19:00", 45, title="A"), tpl(1, "19:45", 30, title="C")], weeks=1, daily=60)
        self.assertEqual([s["title"] for s in out["sessions"]], ["A", "C"])
        self.assertEqual(len(out["warnings"]), 1)

    def test_back_to_back_allowed(self):
        out = self.norm([tpl(1, "19:00", 30), tpl(1, "19:30", 30)], weeks=1)
        self.assertEqual(len(out["sessions"]), 2)

    def test_daily_cap(self):
        # daily 30 -> cap max(60, 60) = 60
        out = self.norm([tpl(1, "06:00", 40, title="A"), tpl(1, "08:00", 30, title="B"), tpl(1, "10:00", 20, title="C")],
                        weeks=1, daily=30)
        self.assertEqual([s["title"] for s in out["sessions"]], ["A", "C"])
        out = self.norm([tpl(1, "06:00", 90), tpl(1, "08:00", 30)], weeks=1, daily=60)  # cap 120
        self.assertEqual(len(out["sessions"]), 2)

    def test_text_limits(self):
        out = self.norm([tpl(1, title="  " + "x" * 300 + "  ", note="n" * 900)], weeks=1)
        self.assertEqual(len(out["sessions"][0]["title"]), 120)
        self.assertEqual(len(out["sessions"][0]["note"]), 500)

    def test_empty_raises(self):
        with self.assertRaisesRegex(ValueError, "Kế hoạch không có buổi học hợp lệ."):
            self.norm([tpl(activity="x")])
        with self.assertRaises(ValueError):
            sch.normalize_plan({}, TODAY, 30)
        with self.assertRaises(ValueError):  # only days before the start
            self.norm([tpl(1)], weeks=1, start=D(2026, 11, 12))

    def test_output_shape(self):
        s = self.norm([tpl(1)], weeks=1)["sessions"][0]
        self.assertEqual(set(s), {"date", "weekday", "startTime", "minutes", "activity", "part", "level", "title", "note"})


class MiscTests(unittest.TestCase):
    def test_week_bounds(self):
        self.assertEqual(sch.week_bounds(D(2026, 11, 8)), (D(2026, 11, 2), D(2026, 11, 8)))
        self.assertEqual(sch.week_bounds(D(2026, 11, 9)), (D(2026, 11, 9), D(2026, 11, 15)))

    def test_completion_rate(self):
        self.assertEqual(sch.completion_rate([]), 0.0)
        self.assertEqual(sch.completion_rate([{"status": "done"}, {"status": "planned"}]), 0.5)

    def test_links(self):
        self.assertEqual(sch.activity_link("practice_level", 5, 2), "/practice-by-level?part=5&level=2")
        self.assertEqual(sch.activity_link("flashcards", None, None), "/ai-flashcards")
        self.assertEqual(sch.activity_link("writing", None, None), "/assistant")
        self.assertEqual(sch.activity_link("custom", None, None), "/schedule")

    def test_auto_complete_speaking_dates(self):
        sessions = [
            {"id": "v", "date": "2026-11-10", "activity": "voice", "part": None, "status": "planned"},
            {"id": "s", "date": "2026-11-10", "activity": "speaking", "part": None, "status": "planned"},
            {"id": "future", "date": "2026-11-12", "activity": "voice", "part": None, "status": "planned"},
            {"id": "writing", "date": "2026-11-10", "activity": "writing", "part": None, "status": "planned"},
        ]
        self.assertEqual(sch.auto_complete(sessions, {}, [], today=TODAY, speaking_dates=[D(2026, 11, 10)]), ["v", "s"])
        self.assertEqual(sch.auto_complete(sessions, {}, [], today=TODAY), [])

    def test_auto_complete(self):
        sessions = [
            {"id": "a", "date": "2026-11-09", "activity": "practice_level", "part": 5, "status": "planned"},
            {"id": "b", "date": "2026-11-09", "activity": "practice_level", "part": 6, "status": "planned"},
            {"id": "c", "date": "2026-11-09", "activity": "flashcards", "part": None, "status": "planned"},
            {"id": "d", "date": "2026-11-09", "activity": "practice_level", "part": 5, "status": "skipped"},
            {"id": "e", "date": "2026-11-12", "activity": "flashcards", "part": None, "status": "planned"},
            {"id": "f", "date": "2026-11-10", "activity": "vocabulary", "part": None, "status": "planned"},
        ]
        counts = {(D(2026, 11, 9), 5): 10, (D(2026, 11, 9), 6): 9, (D(2026, 11, 12), 5): 50}
        out = sch.auto_complete(sessions, counts, [D(2026, 11, 9), D(2026, 11, 12)], today=TODAY)
        self.assertEqual(out, ["a", "c"])

    def test_due_reminders_window(self):
        now = dt.datetime(2026, 11, 10, 18, 50)
        ss = [{"id": str(i), "date": "2026-11-10", "startTime": t, "status": "planned"}
              for i, t in enumerate(["18:50", "18:51", "19:05", "19:06", "18:00"])]
        ss.append({"id": "x", "date": "2026-11-10", "startTime": "19:00", "status": "done"})
        self.assertEqual([s["id"] for s in sch.due_reminders(ss, now)], ["1", "2"])

    def test_due_reminders_timedelta_time(self):
        ss = [{"id": "1", "date": D(2026, 11, 10), "startTime": dt.timedelta(hours=19), "status": "planned"}]
        self.assertEqual(len(sch.due_reminders(ss, dt.datetime(2026, 11, 10, 18, 50))), 1)


class IcsTests(unittest.TestCase):
    def ics(self, **over):
        s = {"id": "abc", "date": "2026-11-12", "startTime": "19:00", "minutes": 45, "activity": "grammar",
             "title": "Ngữ pháp, thì; hiện tại", "note": "dòng 1\ndòng 2 \\"}
        s.update(over)
        return sch.build_ics([s], dt.datetime(2026, 11, 10, 1, 2, 3, tzinfo=dt.timezone.utc))

    def test_structure(self):
        out = self.ics()
        self.assertTrue(out.startswith("BEGIN:VCALENDAR\r\n"))
        self.assertTrue(out.endswith("END:VCALENDAR\r\n"))
        self.assertNotIn("\n", out.replace("\r\n", ""))
        for needle in ("VERSION:2.0", "PRODID:", "CALSCALE:GREGORIAN", "BEGIN:VTIMEZONE", "TZID:Asia/Ho_Chi_Minh",
                       "TZOFFSETTO:+0700", "UID:abc@ilovetoeic", "DTSTAMP:20261110T010203Z",
                       "DTSTART;TZID=Asia/Ho_Chi_Minh:20261112T190000", "DURATION:PT45M", "TRIGGER:-PT15M",
                       "BEGIN:VALARM", "ACTION:DISPLAY"):
            self.assertIn(needle, out)
        self.assertEqual(out.count("BEGIN:VEVENT"), 1)

    def test_escaping(self):
        unfolded = self.ics().replace("\r\n ", "")
        self.assertIn("SUMMARY:Ngữ pháp\\, thì\; hiện tại", unfolded)
        self.assertIn("dòng 1\\ndòng 2 \\\\", unfolded)

    def test_folding_is_utf8_safe(self):
        out = self.ics(title="Ế" * 80)
        for line in out.split("\r\n"):
            self.assertLessEqual(len(line.encode("utf-8")), 75)
        self.assertIn("SUMMARY:" + "Ế" * 80, out.replace("\r\n ", ""))

    def test_calname(self):
        self.assertIn("X-WR-CALNAME:Thời khóa biểu ilovetoeic", sch.build_ics([], dt.datetime(2026, 1, 1)).replace("\r\n ", ""))


# ----------------------------------------------------------------------------- router
class FakeCursor:
    def __init__(self, log, rows=()):
        self.log, self.rows = log, rows

    def execute(self, sql, params=()):
        self.log.append((" ".join(sql.split()), params))

    def fetchall(self):
        return self.rows

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class RouterBase(unittest.TestCase):
    def setUp(self):
        self.log = []
        self.db = MagicMock()
        self.db.fetch_all.return_value = []
        self.db.fetch_one.return_value = None

        @contextmanager
        def transaction():
            conn = MagicMock()
            conn.cursor.return_value = FakeCursor(self.log, self.cursor_rows)
            yield conn

        self.cursor_rows = []
        self.db.transaction = transaction
        patches = [patch.object(router_mod, "db", self.db), patch.object(router_mod, "today_vn", lambda: TODAY)]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI()
        app.include_router(router_mod.router)
        app.dependency_overrides[router_mod.schedule_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)


def row(**over):
    r = {"id": "s1", "plan_id": "p1", "session_date": D(2026, 11, 12), "start_time": dt.timedelta(hours=19),
         "minutes": 30, "activity": "vocabulary", "part": None, "level": None, "title": "Từ vựng", "note": "",
         "status": "planned", "auto_completed": 0}
    r.update(over)
    return r


def conc(date="2026-11-12", start="19:00", minutes=30, activity="vocabulary", **kw):
    return {"date": date, "startTime": start, "minutes": minutes, "activity": activity, "part": kw.get("part"),
            "level": kw.get("level"), "title": kw.get("title", "T"), "note": ""}


class SessionRouteTests(RouterBase):
    def test_patch_foreign_session_404(self):
        self.assertEqual(self.client.patch("/api/v1/schedule/sessions/zzz", json={"title": "x"}).status_code, 404)
        self.assertEqual(self.client.delete("/api/v1/schedule/sessions/zzz").status_code, 404)
        self.assertIn("user_id", self.db.fetch_one.call_args[0][0])
        self.assertEqual(self.db.fetch_one.call_args[0][1], ("zzz", "u1"))

    def test_patch_done_sets_completed(self):
        self.db.fetch_one.return_value = row()
        r = self.client.patch("/api/v1/schedule/sessions/s1", json={"status": "done"})
        self.assertEqual(r.status_code, 200)
        sql = self.db.execute.call_args[0][0]
        self.assertIn("completed_at = COALESCE(completed_at, NOW())", sql)

    def test_patch_bad_status_and_past_date(self):
        self.db.fetch_one.return_value = row()
        self.assertEqual(self.client.patch("/api/v1/schedule/sessions/s1", json={"status": "weird"}).status_code, 422)
        self.assertEqual(self.client.patch("/api/v1/schedule/sessions/s1", json={"date": "2026-11-01"}).status_code, 422)

    def test_add_session_validates(self):
        bad = {"date": "2026-11-12", "startTime": "03:00", "minutes": 30, "activity": "custom", "title": "x"}
        self.assertEqual(self.client.post("/api/v1/schedule/sessions", json=bad).status_code, 422)
        past = {**bad, "startTime": "19:00", "date": "2026-11-01"}
        self.assertEqual(self.client.post("/api/v1/schedule/sessions", json=past).status_code, 422)
        ok = {**bad, "startTime": "19:00"}
        r = self.client.post("/api/v1/schedule/sessions", json=ok)
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.json()["planId"])
        self.assertEqual(r.json()["link"], "/schedule")
        self.assertIsNone(self.db.execute.call_args[0][1][1])

    def test_week_shape_and_auto_complete(self):
        flash = row(id="f1", session_date=D(2026, 11, 9), activity="flashcards", title="Flashcard")

        def fetch_all(sql, params=(), use_cache=True):
            if "FROM study_sessions" in sql:
                return [flash] if params[1] == D(2026, 11, 9) else []
            if "ai_flashcards" in sql:
                return [{"d": D(2026, 11, 9)}]
            return []

        self.db.fetch_all.side_effect = fetch_all
        r = self.client.get("/api/v1/schedule/week?start=2026-11-10")
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual((data["start"], data["end"]), ("2026-11-09", "2026-11-15"))
        s = data["sessions"][0]
        self.assertEqual((s["status"], s["autoCompleted"], s["link"], s["startTime"]), ("done", True, "/ai-flashcards", "19:00"))
        self.assertEqual(data["completion"], {"done": 1, "total": 1, "rate": 1.0})
        self.assertIsNone(data["activePlan"])
        self.assertFalse(data["suggestAdjust"])
        self.assertIn("auto_completed = 1", self.db.execute.call_args[0][0])

    def test_week_listening_session_completes_from_progress(self):
        listen = row(id="l1", session_date=D(2026, 11, 9), activity="listening", title="Luyện nghe")

        def fetch_all(sql, params=(), use_cache=True):
            if "FROM study_sessions" in sql:
                return [listen] if params[1] == D(2026, 11, 9) else []
            if "user_listening_progress" in sql:
                return [{"d": D(2026, 11, 9), "shadow": 0}]
            return []

        self.db.fetch_all.side_effect = fetch_all
        s = self.client.get("/api/v1/schedule/week?start=2026-11-10").json()["sessions"][0]
        self.assertEqual((s["status"], s["autoCompleted"]), ("done", True))

    def test_week_listening_progress_error_is_harmless(self):
        listen = row(id="l1", session_date=D(2026, 11, 9), activity="listening", title="Luyện nghe")

        def fetch_all(sql, params=(), use_cache=True):
            if "FROM study_sessions" in sql:
                return [listen] if params[1] == D(2026, 11, 9) else []
            if "user_listening_progress" in sql:
                raise RuntimeError("boom")
            return []

        self.db.fetch_all.side_effect = fetch_all
        r = self.client.get("/api/v1/schedule/week?start=2026-11-10")
        self.assertEqual((r.status_code, r.json()["sessions"][0]["status"]), (200, "planned"))

    def test_week_suggest_adjust(self):
        prev = [row(id=f"p{i}", session_date=D(2026, 11, 3), status="done" if i == 0 else "planned") for i in range(4)]
        self.db.fetch_all.side_effect = lambda sql, params=(), use_cache=True: prev if params[1] == D(2026, 11, 2) else []
        self.assertTrue(self.client.get("/api/v1/schedule/week?start=2026-11-10").json()["suggestAdjust"])

    def test_week_bad_date(self):
        self.assertEqual(self.client.get("/api/v1/schedule/week?start=nope").status_code, 422)

    def test_export_ics(self):
        self.db.fetch_all.return_value = [row()]
        r = self.client.get("/api/v1/schedule/export.ics?from=2026-11-10&to=2026-12-01")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.headers["content-type"].startswith("text/calendar"))
        self.assertIn('attachment; filename="ilovetoeic-lich-hoc.ics"', r.headers["content-disposition"])
        self.assertIn("BEGIN:VEVENT", r.text)
        self.assertEqual(self.client.get("/api/v1/schedule/export.ics?from=2026-12-01&to=2026-11-01").status_code, 422)


class PlanRouteTests(RouterBase):
    def plan(self, sessions, **over):
        p = {"title": "P", "startDate": "2026-11-10", "endDate": "2026-11-30", "sessions": sessions}
        p.update(over)
        return {"plan": p}

    def test_create_validates(self):
        post = lambda body: self.client.post("/api/v1/schedule/plans", json=body)
        self.assertEqual(post(self.plan([])).status_code, 422)
        self.assertEqual(post(self.plan([conc(date="2026-11-09")])).status_code, 422)      # past
        self.assertEqual(post(self.plan([conc(date="2026-12-15")])).status_code, 422)      # outside range
        self.assertEqual(post(self.plan([conc(activity="practice_level")])).status_code, 422)
        self.assertEqual(post(self.plan([conc(activity="zzz")])).status_code, 422)
        self.assertEqual(post(self.plan([conc(start="04:00")])).status_code, 422)
        self.assertEqual(post(self.plan([conc()], startDate="x")).status_code, 422)
        self.assertEqual(post(self.plan([conc()], endDate="2025-01-01")).status_code, 422)
        self.assertEqual(self.log, [])

    def test_create_replaces_active_in_transaction(self):
        self.cursor_rows = [{"id": "old"}]
        sessions = [conc(), conc(start="19:15"), conc(date="2026-11-13", start="20:00", activity="practice_level", part=5, level=2)]
        r = self.client.post("/api/v1/schedule/plans", json=self.plan(sessions))
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual(body["sessions"], 2)  # overlap dropped
        self.assertTrue(body["planId"])
        sqls = [s for s, _ in self.log]
        self.assertTrue(any(s.startswith("DELETE FROM study_sessions") and "status = 'planned'" in s for s in sqls))
        self.assertTrue(any("SET status = 'archived'" in s for s in sqls))
        self.assertEqual(sum(s.startswith("INSERT INTO study_sessions") for s in sqls), 2)
        self.assertEqual(sum(s.startswith("INSERT INTO study_plans") for s in sqls), 1)

    def test_create_without_replace_keeps_old(self):
        r = self.client.post("/api/v1/schedule/plans", json={**self.plan([conc()]), "replaceActive": False})
        self.assertEqual(r.status_code, 200)
        self.assertFalse(any("archived" in s for s, _ in self.log))

    def test_delete_plan_ownership(self):
        self.assertEqual(self.client.delete("/api/v1/schedule/plans/p9").status_code, 404)
        self.db.fetch_one.return_value = {"id": "p9"}
        self.assertEqual(self.client.delete("/api/v1/schedule/plans/p9").status_code, 200)
        self.assertTrue(any("archived" in s for s, _ in self.log))

    def test_list_plans(self):
        self.db.fetch_all.return_value = [{"id": "p1", "title": "P", "goal": "", "summary": None, "start_date": D(2026, 11, 9),
                                           "end_date": D(2026, 12, 6), "status": "active", "source": "ai",
                                           "created_at": dt.datetime(2026, 11, 9), "session_count": 12}]
        data = self.client.get("/api/v1/schedule/plans").json()
        self.assertEqual(data["plans"][0]["sessions"], 12)
        self.assertEqual(data["plans"][0]["startDate"], "2026-11-09")


class AdjustTests(RouterBase):
    def setUp(self):
        super().setUp()
        self.target = [
            row(id="t1", session_date=D(2026, 11, 16), start_time=dt.timedelta(hours=19), minutes=30, activity="vocabulary"),
            row(id="t2", session_date=D(2026, 11, 17), start_time=dt.timedelta(hours=20), minutes=60,
                activity="practice_level", part=5, level=2, title="Part 5"),
            row(id="t3", session_date=D(2026, 11, 18), start_time=dt.timedelta(hours=19), minutes=30, status="done"),
        ]
        plan = {"id": "p1", "title": "P", "goal": "800", "summary": "", "start_date": D(2026, 11, 9),
                "end_date": D(2026, 12, 6), "source": "ai"}
        self.db.fetch_one.side_effect = lambda sql, params=(), use_cache=True: plan if "study_plans" in sql else (
            next((t for t in self.target if t["id"] == params[0]), None) if "study_sessions" in sql else None)

        def fetch_all(sql, params=(), use_cache=True):
            if "FROM study_sessions" in sql:
                return self.target if params[1] == D(2026, 11, 16) else []
            return []

        self.db.fetch_all.side_effect = fetch_all
        self.ai_calls = []

        class Stub:
            enabled = True

            async def post_task(_, task, payload, timeout=60.0):
                self.ai_calls.append((task, payload, timeout))
                return self.ai_result

        self.ai_result = {"summary_vi": "Giảm tải", "changes": []}
        p = patch.object(router_mod, "ai_router", Stub())
        p.start()
        self.addCleanup(p.stop)
        p2 = patch("app.routers.ai_text.ai_router", Stub())
        p2.start()
        self.addCleanup(p2.stop)
        p3 = patch("app.routers.ai_text.global_flags", lambda: {"ai_voice": True})
        p3.start()
        self.addCleanup(p3.stop)

    def test_preview_conversion(self):
        self.ai_result = {"summary_vi": "Giảm tải", "changes": [
            {"action": "keep", "session_index": 0},
            {"action": "shorten", "session_index": 1, "minutes": 40, "reason_vi": "Quá dài"},
            {"action": "move", "session_index": 0, "weekday": 5, "start_time": "21:00", "reason_vi": "Tối bận"},
            {"action": "remove", "session_index": 2},                  # done -> ignored
            {"action": "add", "session_index": -1, "weekday": 6, "start_time": "08:00", "minutes": 25,
             "activity": "flashcards", "title": "Ôn thẻ", "reason_vi": "Duy trì"},
            {"action": "add", "weekday": 6, "start_time": "08:10", "minutes": 25, "activity": "grammar"},   # overlap -> dropped
            {"action": "add", "weekday": 2, "start_time": "02:00", "minutes": 25, "activity": "grammar"},   # bad time
            {"action": "replace", "session_index": 9},                 # bad index
            {"action": "explode", "session_index": 0},
            {"action": "move", "session_index": 1, "weekday": 3, "start_time": "19:10"},                  # dup index
        ]}
        r = self.client.post("/api/v1/schedule/adjust", json={})
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual(self.ai_calls[0][0], "plan_adjust")
        self.assertEqual(self.ai_calls[0][2], 330)
        self.assertEqual(self.ai_calls[0][1]["sessions"][1]["index"], 1)
        self.assertEqual(data["summary"], "Giảm tải")
        acts = [(c["action"], c["sessionId"]) for c in data["changes"]]
        self.assertEqual(acts, [("shorten", "t2"), ("move", "t1"), ("add", None)])
        shorten = data["changes"][0]
        self.assertEqual((shorten["before"]["minutes"], shorten["after"]["minutes"], shorten["reason"]), (60, 40, "Quá dài"))
        move = data["changes"][1]
        self.assertEqual((move["after"]["date"], move["after"]["startTime"]), ("2026-11-20", "21:00"))
        add = data["changes"][2]
        self.assertIsNone(add["before"])
        self.assertEqual(add["after"]["date"], "2026-11-21")

    def test_ai_error_mapped(self):
        async def boom(task, payload, timeout=60.0):
            raise AiTaskError(503, "AI bận")

        router_mod.ai_router.post_task = boom
        r = self.client.post("/api/v1/schedule/adjust", json={})
        self.assertEqual((r.status_code, r.json()["detail"]), (503, "AI bận"))

    def test_adjust_needs_plan(self):
        self.db.fetch_one.side_effect = lambda *a, **k: None
        self.assertEqual(self.client.post("/api/v1/schedule/adjust", json={}).status_code, 409)

    def test_apply_ownership_and_transaction(self):
        bad = {"changes": [{"action": "remove", "sessionId": "other"}]}
        self.assertEqual(self.client.post("/api/v1/schedule/adjust/apply", json=bad).status_code, 404)
        self.assertEqual(self.log, [])
        body = {"changes": [
            {"action": "remove", "sessionId": "t1"},
            {"action": "shorten", "sessionId": "t2", "after": conc("2026-11-17", "20:00", 40, "practice_level", part=5, level=2)},
            {"action": "add", "sessionId": None, "after": conc("2026-11-21", "08:00", 25, "flashcards")},
            {"action": "move", "sessionId": "t3", "after": conc("2026-11-19")},   # done -> skipped
        ]}
        r = self.client.post("/api/v1/schedule/adjust/apply", json=body)
        self.assertEqual((r.status_code, r.json()), (200, {"applied": 3}))
        sqls = [s for s, _ in self.log]
        self.assertTrue(sqls[0].startswith("DELETE FROM study_sessions"))
        self.assertTrue(sqls[1].startswith("UPDATE study_sessions"))
        self.assertTrue(sqls[2].startswith("INSERT INTO study_sessions"))
        self.assertEqual(self.log[2][1][1], "p1")

    def test_apply_validates_after(self):
        body = {"changes": [{"action": "move", "sessionId": "t1", "after": conc("2026-11-17", "03:00")}]}
        self.assertEqual(self.client.post("/api/v1/schedule/adjust/apply", json=body).status_code, 422)
        self.assertEqual(self.client.post("/api/v1/schedule/adjust/apply",
                                          json={"changes": [{"action": "bogus"}]}).status_code, 422)


class ReminderTests(unittest.TestCase):
    NOW = dt.datetime(2026, 11, 10, 18, 50)

    def setUp(self):
        self.db = MagicMock()
        self.notify = MagicMock()
        for p in (patch.object(router_mod, "db", self.db), patch.object(router_mod, "create_notification", self.notify)):
            p.start()
            self.addCleanup(p.stop)
        router_mod._last_nudge_date = None

    def test_sends_with_dedupe_and_filters_window(self):
        self.db.fetch_all.return_value = [
            row(id="a", user_id="u1", start_time=dt.timedelta(hours=19, minutes=0), title="Từ vựng", minutes=30),
            row(id="b", user_id="u2", start_time=dt.timedelta(hours=20), title="Muộn"),
            row(id="c", user_id="u3", start_time=dt.timedelta(hours=19, minutes=5), session_date=D(2026, 11, 10),
                activity="practice_level", part=5, level=2, title="Part 5", minutes=45),
        ]
        for r in self.db.fetch_all.return_value:
            r["session_date"] = D(2026, 11, 10)
            r["user_id"] = r.get("user_id", "u")
        n = router_mod.send_due_reminders(self.NOW)
        self.assertEqual(n, 2)
        first = self.notify.call_args_list[0]
        self.assertEqual(first.args[0], "u1")
        self.assertEqual(first.args[2], "Sắp đến giờ học: Từ vựng")
        self.assertIn("19:00", first.args[3])
        self.assertEqual(first.kwargs["dedupe_key"], "study-session:a")
        self.assertEqual(first.kwargs["action_url"], "/vocabulary")
        self.assertEqual(self.notify.call_args_list[1].kwargs["action_url"], "/practice-by-level?part=5&level=2")
        sql = self.db.fetch_all.call_args[0][0]
        self.assertIn("p.user_id IS NULL OR p.study_reminders = 1", sql)

    def test_monday_nudge(self):
        self.db.fetch_all.return_value = [{"user_id": "u1", "total": 5, "done": 1}]
        monday = dt.datetime(2026, 11, 16, 8, 30)
        self.assertEqual(router_mod.send_adjust_nudges(monday), 1)
        kw = self.notify.call_args.kwargs
        self.assertEqual((kw["dedupe_key"], kw["action_url"]), ("plan-adjust:2026-11-16", "/schedule"))
        self.assertEqual(router_mod.send_adjust_nudges(monday), 0)   # once per Monday

    def test_nudge_only_monday_after_8(self):
        self.assertEqual(router_mod.send_adjust_nudges(dt.datetime(2026, 11, 10, 9, 0)), 0)
        self.assertEqual(router_mod.send_adjust_nudges(dt.datetime(2026, 11, 16, 7, 59)), 0)
        self.db.fetch_all.assert_not_called()

    def test_loop_swallows_errors(self):
        calls = []

        def tick(now):
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError("table missing")
            raise asyncio.CancelledError()

        async def run():
            real_sleep = asyncio.sleep
            with patch.object(router_mod, "_reminder_tick", tick), \
                    patch.object(router_mod.asyncio, "sleep", lambda s: real_sleep(0)):
                with self.assertRaises(asyncio.CancelledError):
                    await router_mod.reminder_loop()

        asyncio.run(run())
        self.assertEqual(len(calls), 2)


if __name__ == "__main__":
    unittest.main()
