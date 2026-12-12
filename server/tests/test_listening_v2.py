"""Luyện nghe v2: kind/part, modeProgress, Ôn lại, summary, lưu vị trí, lọc/sắp xếp phía server."""
import datetime as dt
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import listening  # noqa: E402
from app.security import get_current_user  # noqa: E402

TODAY = dt.date(2026, 11, 17)


def utc(y, m, d, h=0, mi=0):
    return dt.datetime(y, m, d, h, mi)


def row(set_id, mode, rate=0, scores=None, completed=None, idx=0, at=None, **extra):
    r = {"set_id": set_id, "mode": mode, "completion_rate": rate, "current_sentence_index": idx,
         "sentence_scores": json.dumps(scores if scores is not None else {}),
         "completed_sentences": json.dumps(completed if completed is not None else []),
         "last_studied_at": at}
    r.update(extra)
    return r


class ClassificationTests(unittest.TestCase):
    def test_cover_falls_back_to_the_youtube_picture(self):
        c = listening.cover_url
        self.assertEqual(c("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg")
        self.assertEqual(c("/media/studio/p/cover.jpg"), "/media/studio/p/cover.jpg")
        self.assertEqual((c(None), c("")), ("", ""))
        self.assertEqual(c("https://evil.example/watch?v=dQw4w9WgXcQ"), "https://evil.example/watch?v=dQw4w9WgXcQ")

    def test_kind(self):
        k = listening.set_kind
        self.assertEqual(k("set-2026-t1-p3", 0), "ets")
        self.assertEqual(k("set-2026-t1-p3", 1), "video")
        self.assertEqual(k("studio-73a45d69", 0), "podcast")
        self.assertEqual(k("studio-73a45d69", 1), "video")
        self.assertEqual(k("legacy-1", 0), "other")

    def test_part(self):
        p = listening.set_part
        self.assertEqual(p("set-2026-t4-p2", "Part 3"), 2)          # id wins
        self.assertIsNone(p("set-2026-t4-p9", "Part 3"))
        self.assertIsNone(p("studio-73a45d69", "Part 3"))            # fake Studio part
        self.assertEqual(p("legacy-1", "Part 4"), 4)
        self.assertIsNone(p("legacy-1", "Misc"))

    def test_part_filter_normalisation(self):
        n = listening._normalize_part_filter
        self.assertEqual((n("3"), n("Part 2"), n("all"), n(None), n("  ")), ("Part 3", "Part 2", None, None, None))


class ModeProgressTests(unittest.TestCase):
    def test_merge_choose_and_empty(self):
        rows = [
            row("s", "shadowing", 50, {"a": {"score": 80}, "b": {"score": 60}}, ["a", "b"]),
            row("s", "mean_select", 20, {"a": {"score": 10}}, ["a"]),
            row("s", "listen_check", 70, {"a": {"score": 8}, "b": {"score": 6}}, ["a", "b", "c"]),
            row("s", "transcribe", 100, {"a": {"score": 7}}, ["a"]),
        ]
        mp = listening.build_mode_progress(rows)
        self.assertEqual(mp["shadowing"], {"rate": 0.5, "done": 2, "best": 80})
        self.assertEqual(mp["choose"], {"rate": 0.7, "done": 3, "best": 8})
        self.assertEqual(mp["copy"], {"rate": 1.0, "done": 1, "best": 7})
        self.assertEqual(mp["dictation"], {"rate": 0, "done": 0, "best": None})
        self.assertEqual(mp["full"], {"rate": 0, "done": 0, "best": None})

    def test_malformed_json_is_safe(self):
        r = row("s", "dictation", 10)
        r["sentence_scores"] = "{not json"
        r["completed_sentences"] = None
        self.assertEqual(listening.build_mode_progress([r])["dictation"], {"rate": 0.1, "done": 0, "best": None})


class ReviewTests(unittest.TestCase):
    def info(self, mode, score, at):
        return listening.review_info([row("s", mode, 10, {"a": {"score": score}}, at=at)], TODAY)

    def test_shadow_boundary(self):
        old = utc(2026, 11, 10)
        self.assertEqual(self.info("shadowing", 49, old), {"needsReview": True, "weakCount": 1})
        self.assertEqual(self.info("shadowing", 50, old), {"needsReview": False, "weakCount": 0})

    def test_ten_scale_boundary(self):
        old = utc(2026, 11, 10)
        self.assertTrue(self.info("dictation", 4, old)["needsReview"])
        self.assertFalse(self.info("dictation", 5, old)["needsReview"])

    def test_one_vs_two_days_vn(self):
        self.assertFalse(self.info("shadowing", 10, utc(2026, 11, 16, 5))["needsReview"])   # 1 day
        self.assertTrue(self.info("shadowing", 10, utc(2026, 11, 15, 5))["needsReview"])    # 2 days
        # 2026-11-15 18:00 UTC = 16 Nov 01:00 VN -> only 1 day ago in VN
        self.assertFalse(self.info("shadowing", 10, utc(2026, 11, 15, 18))["needsReview"])

    def test_weak_counts_distinct_sentences_across_modes(self):
        rows = [row("s", "shadowing", 10, {"a": {"score": 10}, "b": {"score": 90}}, at=utc(2026, 11, 1)),
                row("s", "dictation", 10, {"a": {"score": 2}, "c": {"score": 3}}, at=utc(2026, 11, 2))]
        self.assertEqual(listening.review_info(rows, TODAY), {"needsReview": True, "weakCount": 2})


class SummaryTests(unittest.TestCase):
    def test_today_streak_week_resume_counts(self):
        # today = 2026-11-17 VN. completedAt is naive UTC.
        rows = [
            row("s1", "shadowing", 50, {
                "a": {"score": 80, "completedAt": "2026-11-17T01:00:00"},
                "b": {"score": 90, "completedAt": "2026-11-17T02:00:00"},
                "c": {"score": 90, "completedAt": "2026-11-16T03:00:00"},
                "d": {"score": 90, "completedAt": "garbage"},
            }, idx=3, at=utc(2026, 11, 17, 2), title="Talk", has_video=1, cover_image="x.jpg", sentence_count=8),
            row("s2", "dictation", 100, {"a": {"score": 9, "completedAt": "2026-11-15T03:00:00"}}, ["a"],
                at=utc(2026, 11, 15, 3), title="Done", has_video=0, cover_image=None, sentence_count=1),
            row("s3", "listen_check", 10, {"a": {"score": 3, "completedAt": "2026-11-14T03:00:00"}}, idx=1,
                at=utc(2026, 11, 14, 3), title="Old", has_video=0, cover_image=None, sentence_count=10),
            row("s3", "mean_select", 10, {"a": {"score": 9}}, at=utc(2026, 11, 14, 3), title="Old",
                has_video=0, cover_image=None, sentence_count=10),
        ]
        rows[2]["sentence_scores"] = "{broken"
        out = listening.build_summary(rows, TODAY)
        self.assertEqual(out["todayDone"], 2)
        self.assertEqual(out["dailyGoal"], 20)
        self.assertEqual(out["streakDays"], 4)       # 17,16,15,14 all active
        self.assertEqual([d["date"] for d in out["week"]][0], "2026-11-11")
        self.assertEqual([d["done"] for d in out["week"]], [False, False, False, True, True, True, True])
        self.assertEqual(out["resume"]["setId"], "s1")
        self.assertEqual((out["resume"]["mode"], out["resume"]["sentenceIndex"], out["resume"]["total"], out["resume"]["rate"]),
                         ("shadowing", 3, 8, 0.5))
        self.assertTrue(out["resume"]["hasVideo"])
        self.assertEqual(out["counts"], {"shadowing": 1, "dictation": 1, "choose": 1, "copy": 0, "full": 0})
        self.assertIsInstance(out["reviewCount"], int)

    def test_streak_from_yesterday_and_gap(self):
        active = {TODAY - dt.timedelta(days=1), TODAY - dt.timedelta(days=2), TODAY - dt.timedelta(days=4)}
        self.assertEqual(listening.compute_streak(active, TODAY), 2)
        self.assertEqual(listening.compute_streak(set(), TODAY), 0)
        self.assertEqual(listening.compute_streak({TODAY - dt.timedelta(days=3)}, TODAY), 0)

    def test_empty_user(self):
        out = listening.build_summary([], TODAY)
        self.assertEqual((out["todayDone"], out["streakDays"], out["resume"], out["reviewCount"]), (0, 0, None, 0))
        self.assertEqual(len(out["week"]), 7)
        self.assertEqual(out["week"][-1]["date"], "2026-11-17")

    def test_all_complete_has_no_resume(self):
        rows = [row("s", "shadowing", 100, {}, at=utc(2026, 11, 17), title="T", has_video=0, cover_image=None, sentence_count=3)]
        self.assertIsNone(listening.build_summary(rows, TODAY)["resume"])

    def test_notes_only_row_is_not_resume(self):
        rows = [row("s", "dictation", 0, {}, at=utc(2026, 11, 17), title="T", has_video=0, cover_image=None, sentence_count=3)]
        self.assertIsNone(listening.build_summary(rows, TODAY)["resume"])

    def test_endpoint_requires_login_and_returns_shape(self):
        app = FastAPI()
        app.include_router(listening.router)
        client = TestClient(app)
        self.assertIn(client.get("/api/v1/listening/summary").status_code, (401, 403))
        app.dependency_overrides[get_current_user] = lambda: {"id": "u1"}
        with patch.object(listening, "db") as db:
            db.fetch_all.return_value = []
            r = client.get("/api/v1/listening/summary")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(set(r.json()), {"success", "todayDone", "dailyGoal", "streakDays", "week", "resume", "counts", "reviewCount"})
        self.assertEqual(db.fetch_all.call_count, 1)


class PositionOnlyTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(listening.router)
        self.app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(self.app)
        self.db = patch.object(listening, "db").start()
        self.db.fetch_one.side_effect = lambda sql, params=(), *a, **k: (
            {"sentence_count": 10} if "sentence_count" in sql else
            {"id": "x", "completed_sentences": '["a","b"]', "sentence_scores": "{}", "completion_rate": 20.0,
             "total_score": 17, "total_hints_used": 1})
        self.xp = patch.object(listening, "award_xp").start()
        self.addCleanup(patch.stopall)

    def post(self, **body):
        base = {"set_id": "set1", "mode": "dictation", "sentence_id": "s5", "sentence_index": 5,
                "completed": False, "score": 0}
        base.update(body)
        return self.client.post("/api/v1/listening/progress", json=base)

    def test_position_only_does_not_touch_scores(self):
        r = self.post()
        self.assertEqual(r.status_code, 200, r.text)
        sql, params = self.db.execute.call_args[0]
        self.assertNotIn("sentence_scores = VALUES", sql)
        self.assertNotIn("completed_sentences = VALUES", sql)
        self.assertNotIn("total_score = VALUES", sql)
        self.assertIn("current_sentence_index = VALUES", sql)
        self.assertIn("last_studied_at", sql)
        self.assertEqual(params[4], 5)
        d = r.json()
        self.assertEqual((d["completedCount"], d["completionRate"], d["totalScore"], d["xp"], d["currentSentenceIndex"]),
                         (2, 20.0, 17, 0, 5))
        self.xp.assert_not_called()

    def test_position_only_on_shadowing_never_records_attempt(self):
        self.post(mode="shadowing")
        sql, _ = self.db.execute.call_args[0]
        self.assertNotIn("sentence_scores = VALUES", sql)
        self.xp.assert_not_called()

    def test_creates_row_when_absent_with_empty_defaults(self):
        self.post()
        sql, params = self.db.execute.call_args[0]
        self.assertIn("INSERT INTO user_listening_progress", sql)
        self.assertIn("'[]', '{}'", sql)

    def test_negative_index_clamped_and_empty_sentence_id_ok(self):
        r = self.post(sentence_index=-3, sentence_id="")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(self.db.execute.call_args[0][1][4], 0)

    def test_reset_flag_still_removes_sentence(self):
        self.db.fetch_one.side_effect = lambda sql, params=(), *a, **k: (
            {"sentence_count": 4} if "sentence_count" in sql and "completed_sentences" not in sql else
            {"id": "x", "completed_sentences": '["s5"]', "sentence_scores": '{"s5":{"score":9,"hints":0}}',
             "total_score": 9, "total_hints_used": 0})
        r = self.post(reset=True)
        self.assertEqual((r.json()["completedCount"], r.json()["totalScore"]), (0, 0))

    def test_completed_true_still_saves_scores(self):
        r = self.post(completed=True, score=8)
        self.assertEqual(r.json()["completedCount"], 3)
        self.assertIn("sentence_scores = VALUES", self.db.execute.call_args[0][0])


class LibraryListV2Tests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(listening.router)
        app.dependency_overrides[listening.get_optional_current_user] = lambda: {"id": "u1", "role": "student"}
        self.client = TestClient(app)
        self.db = patch.object(listening, "db").start()
        self.db.fetch_one.return_value = {"total": 37}
        self.sets = [self.set_row("set-2026-t1-p3", 0, "Part 3"), self.set_row("studio-aaaa1111", 0, "Part 3"),
                     self.set_row("studio-bbbb2222", 1, "Part 3")]
        self.progress = [
            row("set-2026-t1-p3", "shadowing", 40, {"a": {"score": 30, "completedAt": "2026-11-01T00:00:00"}}, ["a"],
                idx=7, at=utc(2026, 11, 1)),
            row("set-2026-t1-p3", "dictation", 10, {}, idx=2, at=utc(2026, 11, 3)),
        ]
        self.calls = []

        def fetch_all(sql, params=(), *a, **k):
            self.calls.append((sql, params))
            return self.sets if "FROM listening_sets s" in sql else self.progress

        self.db.fetch_all.side_effect = fetch_all
        self.addCleanup(patch.stopall)

    @staticmethod
    def set_row(sid, has_video, part):
        return {"id": sid, "category_id": "ets-2026", "title": sid, "description": None, "part": part,
                "difficulty": "easy", "difficulty_level": 2, "audio_url": "", "has_video": has_video,
                "video_source_type": "audio_only", "cover_image": "", "sentence_count": 10, "order_index": 1,
                "category_name": "ETS", "completion_rate": 0, "last_sentence_index": 0, "total_score": 0,
                "last_studied_at": None, "shadow_completion_rate": 0, "shadow_sentence_index": None,
                "shadow_last_studied_at": None, "progress_status": "not_started", "notes_count": 2,
                "duration_s": 61.234}

    def get(self, qs=""):
        r = self.client.get("/api/v1/listening/sets" + qs)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_new_fields_and_no_n_plus_one(self):
        with patch.object(listening, "get_vietnam_today", return_value=TODAY):
            data = self.get()
        by_id = {s["id"]: s for s in data["sets"]}
        e = by_id["set-2026-t1-p3"]
        self.assertEqual((e["kind"], e["part"], e["durationS"], e["noteCount"]), ("ets", 3, 61.2, 2))
        self.assertEqual(e["modeProgress"]["shadowing"], {"rate": 0.4, "done": 1, "best": 30})
        self.assertEqual((e["lastMode"], e["lastSentenceIndex"], e["lastStudiedAt"]), ("dictation", 2, "2026-11-03T00:00:00"))
        self.assertEqual((e["needsReview"], e["weakCount"]), (True, 1))
        self.assertEqual((by_id["studio-aaaa1111"]["kind"], by_id["studio-aaaa1111"]["part"]), ("podcast", None))
        self.assertEqual(by_id["studio-bbbb2222"]["kind"], "video")
        self.assertIsNone(by_id["studio-aaaa1111"]["lastMode"])
        for k in ("shadowingRate", "shadowingSentenceIndex", "shadowingLastStudiedAt", "completionRate", "notesCount"):
            self.assertIn(k, e)
        self.assertEqual(data["total"], 37)
        # one count + one page query + one grouped progress query, regardless of page size
        self.assertEqual(self.db.fetch_one.call_count, 1)
        self.assertEqual(self.db.fetch_all.call_count, 2)

    def sql(self):
        return self.calls[0]

    def test_filters_applied_in_sql_before_paging(self):
        self.get("?kind=podcast&part=3&search=abc&status=learning&sort=recent&page=2&page_size=5")
        sql, params = self.sql()
        self.assertIn("s.has_video = 0 AND LEFT(s.id, 7) = 'studio-'", sql)
        self.assertIn("s.part = ? AND LEFT(s.id, 7) <> 'studio-'", sql)
        self.assertIn("pa.mx > 0 AND pa.mx < 100", sql)
        self.assertIn("ORDER BY (pa.la IS NULL) ASC, pa.la DESC", sql)
        self.assertIn("Part 3", params)
        self.assertEqual(params[-2:], (5, 5))
        count_sql = self.db.fetch_one.call_args[0][0]
        self.assertIn("pa.mx > 0", count_sql)
        self.assertIn("s.part = ?", count_sql)

    def test_status_variants_and_sorts(self):
        self.get("?status=new")
        self.assertIn("pa.set_id IS NULL OR pa.mx <= 0", self.sql()[0])
        self.calls.clear()
        self.get("?status=done&sort=title")
        self.assertIn("pa.mx >= 100", self.sql()[0])
        self.assertIn("ORDER BY s.title ASC", self.sql()[0])
        self.calls.clear()
        self.get("?sort=suggested")
        self.assertIn("THEN 0 WHEN pa.mx IS NULL", self.sql()[0])
        self.calls.clear()
        self.get("?sort=difficulty&kind=ets")
        self.assertIn("ORDER BY s.difficulty_level ASC", self.sql()[0])
        self.assertIn("REGEXP", self.sql()[0])

    def test_status_review_restricts_to_ids(self):
        with patch.object(listening, "get_vietnam_today", return_value=TODAY):
            self.get("?status=review")
        # first call = review scan, second = page
        page_sql, params = self.calls[1]
        self.assertIn("s.id IN (?)", page_sql)
        self.assertIn("set-2026-t1-p3", params)

    def test_review_empty_gives_no_rows_clause(self):
        self.progress = []
        self.get("?status=review")
        self.assertIn("1 = 0", self.calls[1][0])

    def test_bad_enum_rejected(self):
        self.assertEqual(self.client.get("/api/v1/listening/sets?kind=zzz").status_code, 422)
        self.assertEqual(self.client.get("/api/v1/listening/sets?sort=zzz").status_code, 422)

    def test_studio_excluded_from_part_categories_and_ets_category(self):
        self.get("?category_id=part3-conversations")
        self.assertIn("s.part = 'Part 3' AND LEFT(s.id, 7) <> 'studio-'", self.sql()[0])
        self.calls.clear()
        self.get("?category_id=ets-2026")
        self.assertIn("LEFT(s.id, 7) <> 'studio-'", self.sql()[0])

    def test_anonymous_has_no_progress_query(self):
        self.client.app.dependency_overrides[listening.get_optional_current_user] = lambda: None
        data = self.get()
        self.assertEqual(self.db.fetch_all.call_count, 1)
        self.assertEqual(data["sets"][0]["modeProgress"]["shadowing"], {"rate": 0, "done": 0, "best": None})


if __name__ == "__main__":
    unittest.main()
