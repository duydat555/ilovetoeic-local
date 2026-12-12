import asyncio
import json
import sys
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import studio  # noqa: E402
from app.routers.features import require_admin  # noqa: E402
from app.services import studio_docx  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402

SEGS = [{"id": "s1", "start": 0.0, "end": 2.5, "text": "Good morning, everyone.", "translation": "Chào buổi sáng.", "words": ["morning"]},
        {"id": "s2", "start": 2.6, "end": 6.0, "text": "Please send the invoice.", "translation": "Vui lòng gửi hóa đơn.", "words": ["send", "invoice"]}]
QUESTIONS = [{"id": "q1", "question": "She ___ here since 2020.", "options": {"A": "works", "B": "has worked", "C": "is working", "D": "work"},
              "answer": "B", "explanation": "Since + hiện tại hoàn thành.", "point": ""}]


class DocxTests(unittest.TestCase):
    def test_listening_round_trip(self):
        rows = studio_docx.parse_listening(studio_docx.export_listening("Meeting", SEGS))
        self.assertEqual([(r["start"], r["end"], r["text"], r["translation"], r["words"]) for r in rows],
                         [(0.0, 2.5, "Good morning, everyone.", "Chào buổi sáng.", ["morning"]),
                          (2.6, 6.0, "Please send the invoice.", "Vui lòng gửi hóa đơn.", ["send", "invoice"])])

    def test_questions_round_trip_and_hand_written_format(self):
        parsed = studio_docx.parse_questions(studio_docx.export_questions("Quiz", QUESTIONS))
        self.assertEqual((parsed[0]["question"], parsed[0]["answer"], parsed[0]["options"]["B"]), ("She ___ here since 2020.", "B", "has worked"))
        from docx import Document
        import io
        doc = Document()
        for line in ["1) Tom ___ to the office.", "(A) go", "B) goes", "C. went", "D. going", "Đáp án: B", "Giải thích: ngôi thứ ba số ít.", "dòng tiếp", "",
                     "2. Incomplete question", "A. x"]:
            doc.add_paragraph(line)
        buf = io.BytesIO(); doc.save(buf)
        got = studio_docx.parse_questions(buf.getvalue())
        self.assertEqual(len(got), 1)                                   # the incomplete one is skipped
        self.assertEqual((got[0]["answer"], got[0]["explanation"]), ("B", "ngôi thứ ba số ít. dòng tiếp"))

    def test_bad_files(self):
        with self.assertRaises(studio_docx.DocxError):
            studio_docx.parse_listening(b"not a docx")
        with self.assertRaises(studio_docx.DocxError):
            studio_docx.parse_questions(studio_docx.export_listening("x", SEGS))      # a transcript has no questions
        with self.assertRaises(studio_docx.DocxError):
            studio_docx.parse_listening(b"0" * (studio_docx.MAX_DOCX_BYTES + 1))


class SimilarityTests(unittest.TestCase):
    def test_near_duplicates_detected(self):
        a = "The manager asked the clerk to check the inventory and order more supplies ___ the stock runs out."
        self.assertTrue(studio._too_similar(a, a.replace("supplies", "paper")))
        self.assertFalse(studio._too_similar(a, "We should contact the supplier ___ we need to place an order."))


class ValidationTests(unittest.TestCase):
    def test_segments_sorted_trimmed_and_checked(self):
        out = studio.clean_segments([{"start": 5, "end": 6, "text": " b "}, {"id": "x", "start": 1, "end": 2.5, "text": "a", "words": [" w ", ""]}])
        self.assertEqual([s["text"] for s in out], ["a", "b"])
        self.assertEqual(out[0]["words"], ["w"])
        for bad in ([{"start": 3, "end": 3, "text": "x"}], [{"start": -1, "end": 2}], [{"start": "a", "end": 2}], "nope", [1]):
            with self.assertRaises(Exception):
                studio.clean_segments(bad)

    def test_timings_are_cleaned_and_optional(self):
        raw = [{"word": " Hi ", "start": -1, "end": 0.5}, {"word": "there", "start": 0.4, "end": 9}, {"word": "", "start": 1, "end": 1.2}]
        out = studio.clean_segments([{"start": 1, "end": 2, "text": "Hi there", "timings": raw}])[0]["timings"]
        self.assertEqual(out, [{"word": "Hi", "start": 1.0, "end": 1.0}, {"word": "there", "start": 1.0, "end": 2.0}])
        self.assertNotIn("timings", studio.clean_segments([{"start": 1, "end": 2, "text": "x"}])[0])
        self.assertNotIn("timings", studio.clean_segments([{"start": 1, "end": 2, "text": "x", "timings": "bad"}])[0])
        many = [{"word": "w", "start": 1, "end": 1.5}] * 121
        self.assertNotIn("timings", studio.clean_segments([{"start": 1, "end": 2, "text": "x", "timings": many}])[0])

    def test_youtube_id_parsing(self):
        vid = "dQw4w9WgXcQ"
        for url in (f"https://www.youtube.com/watch?v={vid}&t=30s&list=PL1", f"https://youtu.be/{vid}?t=12", f"https://youtube.com/shorts/{vid}?feature=share",
                    f"https://m.youtube.com/watch?feature=share&v={vid}", f"https://www.youtube.com/embed/{vid}"):
            self.assertEqual(studio.youtube_id(url), vid, url)
        self.assertEqual(studio.canonical_youtube_url(f"https://youtu.be/{vid}?t=3"), f"https://www.youtube.com/watch?v={vid}")
        for bad in ("https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short",
                    "https://www.youtube.com/", "ftp://youtu.be/dQw4w9WgXcQ", "not a url", None, "https://youtu.be/"):
            self.assertIsNone(studio.youtube_id(bad), bad)

    def test_questions_normalised(self):
        out = studio.clean_questions([{"question": "q ___", "options": {"A": "a", "B": "b"}, "answer": "z"}])
        self.assertEqual((out[0]["answer"], out[0]["options"]["C"]), ("", ""))


class StubAi:
    enabled = True

    def __init__(self):
        self.task_calls = []
        self.fail_enrich_batches = 0

    async def request(self, path, **kw):
        return {"duration": 6.0, "language": "en", "segments": [{"start": 0, "end": 2.5, "text": "Hello team.", "words": [{"word": "Hello", "start": 0.1, "end": 0.5}, {"word": "team.", "start": 0.6, "end": 1.0}]}, {"start": 2.6, "end": 6, "text": "Send it."}]}

    async def post_task(self, task, payload, timeout=60.0):
        self.task_calls.append(task)
        self.avoid_seen = getattr(self, "avoid_seen", []) + ([payload.get("avoid")] if task == "studio_questions" else [])
        if task == "studio_enrich":
            if self.fail_enrich_batches:
                self.fail_enrich_batches -= 1
                raise AiTaskError(503, "down")
            return {"items": [{"i": it["i"], "translation_vi": "vi:" + it["text"], "words_to_fill": [it["text"].split()[0]]} for it in payload["items"]]}
        return {"questions": [{"question": "A ___ b.", "a": "1", "b": "2", "c": "3", "d": "4", "answer": "A", "explanation_vi": "e", "point": "p"}], "discarded": 1}


class JobTests(unittest.TestCase):
    def setUp(self):
        self.updates = []
        self.ai = StubAi()
        for target, name, value in ((studio, "ai_router", self.ai), (studio, "_update", lambda pid, **f: self.updates.append((pid, f)))):
            p = patch.object(target, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_media_job_keeps_the_video_frame_as_cover_and_ignores_junk(self):
        import base64
        jpeg = b"\xff\xd8\xff" + b"1" * 600
        for payload, expect_cover in ((base64.b64encode(jpeg).decode(), True), ("not-base64!!", False), (base64.b64encode(b"<svg/>").decode(), False)):
            self.updates.clear()
            async def request(path, **kw):
                return {"duration": 6.0, "language": "en", "thumbnail": payload,
                        "segments": [{"start": 0, "end": 2.5, "text": "Hello team.", "words": []}]}
            self.ai.request = request
            with tempfile.TemporaryDirectory() as d, patch.object(studio, "STUDIO_DIR", Path(d)):
                f = Path(d) / "a.mp4"; f.write_bytes(b"x" * 10)
                asyncio.run(studio._process_media("p1", f, ".mp4", "en"))
                has_cover = bool(self.updates[-1][1]["data"].get("cover_path"))
                self.assertEqual(has_cover, expect_cover, payload[:12])
                self.assertEqual(bool(list(Path(d).rglob("cover.jpg"))), expect_cover)

    def test_media_job_transcribes_then_enriches(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.mp3"; f.write_bytes(b"x" * 10)
            asyncio.run(studio._process_media("p1", f, ".mp3", "en"))
        final = self.updates[-1][1]
        self.assertEqual((final["status"], final["progress"], final["error"]), ("ready", 100, None))
        segs = final["data"]["segments"]
        self.assertEqual(segs[0]["timings"][1], {"word": "team.", "start": 0.6, "end": 1.0})
        self.assertNotIn("timings", segs[1])
        self.assertNotIn("source_video_url", final["data"])
        self.assertEqual([(s["translation"], s["words"]) for s in segs], [("vi:Hello team.", ["Hello"]), ("vi:Send it.", ["Send"])])

    def test_failed_translation_batch_keeps_the_project_usable(self):
        self.ai.fail_enrich_batches = 1
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.mp3"; f.write_bytes(b"x")
            asyncio.run(studio._process_media("p1", f, ".mp3", "en"))
        final = self.updates[-1][1]
        self.assertEqual(final["status"], "ready")
        self.assertIn("chưa được dịch", final["error"])
        self.assertEqual(final["data"]["segments"][0]["translation"], "")

    def test_transcription_failure_marks_the_project_failed(self):
        async def boom(*a, **k):
            raise AiTaskError(503, "Máy chủ AI chưa sẵn sàng.")
        self.ai.request = boom
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.mp3"; f.write_bytes(b"x")
            asyncio.run(studio._process_media("p1", f, ".mp3", "en"))
        self.assertEqual(self.updates[-1][1]["status"], "failed")

    def test_question_job_collects_until_count_and_dedupes(self):
        asyncio.run(studio._generate_questions("p2", "meetings", 3, 3, ""))
        final = self.updates[-1][1]
        self.assertEqual(final["status"], "ready")
        self.assertEqual(len(final["data"]["questions"]), 1)          # the stub returns the same question every time
        self.assertEqual(self.ai.avoid_seen[-1], ["A ___ b."])        # later batches are told what already exists
        self.assertGreaterEqual(final["data"]["discarded"], 1)


class FakeCursor:
    def __init__(self, log):
        self.log = log

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def execute(self, sql, params=()):
        self.log.append((" ".join(sql.split()), params))


class EndpointTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(studio.router)
        app.dependency_overrides[require_admin] = lambda: {"id": "admin1", "role": "admin"}
        self.client = TestClient(app)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = MagicMock()
        self.sql = []
        self.db.transaction = contextmanager(lambda: (yield MagicMock(cursor=lambda: FakeCursor(self.sql))))
        self.spawned = []
        for name, value in (("db", self.db), ("STUDIO_DIR", Path(self.tmp.name)), ("_spawn", lambda c: (self.spawned.append(c), c.close()))):
            p = patch.object(studio, name, value)
            p.start()
            self.addCleanup(p.stop)
        patch.object(studio, "ai_router", StubAi()).start()
        self.addCleanup(patch.stopall)

    def project(self, **over):
        row = {"id": "11111111-1111-1111-1111-111111111111", "kind": "listening", "title": "T", "status": "ready", "progress": 100, "error": None,
               "media_type": "audio", "duration_seconds": 6.0, "media_path": "studio/p/source.mp3", "published_ref": None, "updated_at": "now",
               "data": json.dumps({"segments": SEGS, "settings": {}})}
        row.update(over)
        self.db.fetch_one.return_value = row
        return row

    def test_upload_stores_the_file_and_starts_the_job(self):
        self.db.fetch_one.return_value = self.project(status="processing")
        r = self.client.post("/api/v1/studio/projects/upload", params={"filename": "talk.mp3"}, content=b"x" * 5000)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(self.spawned), 1)
        files = list(Path(self.tmp.name).rglob("source.mp3"))
        self.assertEqual(len(files), 1)
        self.assertEqual(files[0].stat().st_size, 5000)

    def test_upload_rejections_leave_nothing_behind(self):
        self.assertEqual(self.client.post("/api/v1/studio/projects/upload", params={"filename": "x.exe"}, content=b"x" * 5000).status_code, 422)
        self.assertEqual(self.client.post("/api/v1/studio/projects/upload", params={"filename": "x.mp3"}, content=b"x").status_code, 422)
        with patch.object(studio, "MAX_UPLOAD_BYTES", 1000):
            self.assertEqual(self.client.post("/api/v1/studio/projects/upload", params={"filename": "x.mp3"}, content=b"x" * 5000).status_code, 413)
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])
        self.assertEqual(self.spawned, [])

    def test_import_from_url_starts_a_job_and_rejects_private_hosts(self):
        self.db.fetch_one.return_value = self.project(status="processing")
        with patch.object(studio.socket, "getaddrinfo", return_value=[(0, 0, 0, "", ("93.184.216.34", 0))]):
            r = self.client.post("/api/v1/studio/projects/from-url", json={"url": "https://example.com/talk.mp3"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(self.spawned), 1)
        self.spawned.clear()
        for bad in ("ftp://example.com/a.mp3", "file:///etc/passwd", "http://localhost:8000/x"):
            self.assertEqual(self.client.post("/api/v1/studio/projects/from-url", json={"url": bad}).status_code, 422, bad)
        with patch.object(studio.socket, "getaddrinfo", return_value=[(0, 0, 0, "", ("192.168.1.5", 0))]):
            self.assertEqual(self.client.post("/api/v1/studio/projects/from-url", json={"url": "http://intranet.example/x.mp3"}).status_code, 422)
        self.assertEqual(self.spawned, [])

    def test_import_job_downloads_then_processes(self):
        def fake_download(url, folder, progress):
            (folder / "source.m4a").write_bytes(b"x" * 100)
            return {"title": "Real title"}
        with patch.object(studio, "_download_audio", fake_download), patch.object(studio, "_process_media", new=MagicMock(side_effect=lambda *a, **k: asyncio.sleep(0))) as proc:
            asyncio.run(studio._import_url("11111111-1111-1111-1111-111111111111", "https://x.test/a", "en", ""))
        self.assertEqual(proc.call_args.args[2], ".m4a")
        updates = " ".join(str(c.args) for c in self.db.execute.call_args_list)
        self.assertIn("media_path", updates)
        self.assertIn("Real title", updates)

    def test_youtube_import_marks_the_source_video_and_keeps_its_picture(self):
        def fake_download(url, folder, progress):
            (folder / "source.m4a").write_bytes(b"x" * 100)
            return {}
        jpeg = b"\xff\xd8\xff" + b"2" * 600
        for cover, expected in ((jpeg, {"cover_path": "studio/11111111-1111-1111-1111-111111111111/cover.jpg"}), (None, {})):
            with patch.object(studio, "_download_audio", fake_download), patch.object(studio, "_fetch_youtube_cover", lambda info: cover), \
                    patch.object(studio, "_process_media", new=MagicMock(side_effect=lambda *a, **k: asyncio.sleep(0))) as proc:
                asyncio.run(studio._import_url("11111111-1111-1111-1111-111111111111", "https://youtu.be/dQw4w9WgXcQ?t=5", "en", "T"))
            self.assertEqual(proc.call_args.args[4], {"source_video_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", **expected})

    def test_youtube_cover_only_comes_from_youtube_image_hosts(self):
        calls = []
        def fake_open(req, timeout=0):
            calls.append(req.full_url)
            raise OSError("offline")
        with patch("urllib.request.urlopen", fake_open):
            self.assertIsNone(studio._fetch_youtube_cover({"id": "dQw4w9WgXcQ", "thumbnail": "https://evil.example/x.jpg"}))
            self.assertIsNone(studio._fetch_youtube_cover({"id": "bad id", "thumbnail": "http://i.ytimg.com/x.jpg"}))
        self.assertEqual(calls, ["https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"])

    def test_plain_link_import_has_no_source_video(self):
        def fake_download(url, folder, progress):
            (folder / "source.mp3").write_bytes(b"x" * 100)
            return {}
        with patch.object(studio, "_download_audio", fake_download), patch.object(studio, "_process_media", new=MagicMock(side_effect=lambda *a, **k: asyncio.sleep(0))) as proc:
            asyncio.run(studio._import_url("11111111-1111-1111-1111-111111111111", "https://x.test/a.mp3", "en", "T"))
        self.assertIsNone(proc.call_args.args[4])

    def test_import_job_failure_marks_project_failed_and_cleans_up(self):
        def fail(url, folder, progress):
            (folder / "partial.part").write_bytes(b"x")
            raise AiTaskError(422, "Video này riêng tư")
        with patch.object(studio, "_download_audio", fail):
            asyncio.run(studio._import_url("11111111-1111-1111-1111-111111111111", "https://x.test/a", "en", "T"))
        self.assertIn("failed", " ".join(str(c.args) for c in self.db.execute.call_args_list))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_save_validates_and_blocks_while_processing(self):
        self.project()
        bad = self.client.put("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111",
                              json={"data": {"segments": [{"start": 3, "end": 1, "text": "x"}]}})
        self.assertEqual(bad.status_code, 422)
        self.project(status="processing")
        self.assertEqual(self.client.put("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111", json={"data": {"segments": []}}).status_code, 409)

    def test_bad_project_id_is_not_found(self):
        self.assertEqual(self.client.get("/api/v1/studio/projects/../../etc/passwd").status_code, 404)
        self.assertEqual(self.client.delete("/api/v1/studio/projects/not-a-uuid").status_code, 404)

    def test_publish_listening_writes_set_and_sentences_with_relative_media(self):
        self.project()
        self.db.fetch_one.side_effect = [self.db.fetch_one.return_value, {"id": "ets-2026"}]
        r = self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish",
                             json={"category_id": "ets-2026", "title": "Meeting", "part": "Part 4", "difficulty": "easy"})
        self.assertEqual((r.status_code, r.json()["publishedRef"]), (200, "studio-11111111"))
        self.assertIn("INSERT INTO listening_sets", self.sql[0][0])
        self.assertEqual(len([s for s in self.sql if "listening_sentences" in s[0]]), 2)
        self.assertEqual(self.sql[1][1][3], "/media/studio/p/source.mp3")

    def test_a_video_upload_is_published_as_a_playable_video_with_its_cover(self):
        data = json.dumps({"segments": SEGS, "cover_path": "studio/p/cover.jpg"})
        self.project(media_type="video", media_path="studio/p/source.mp4", data=data)
        self.db.fetch_one.side_effect = [self.db.fetch_one.return_value, {"id": "ets-2026"}]
        r = self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish",
                             json={"category_id": "ets-2026", "title": "Clip"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.sql[0][1][6:9], (1, "file", "/media/studio/p/cover.jpg"))   # has_video, type, cover_image
        self.assertEqual((self.sql[1][1][3], self.sql[1][1][4]), ("/media/studio/p/source.mp4", "/media/studio/p/source.mp4"))
        self.assertIsNone(self.sql[1][1][10])                                   # no timings in this draft

    def test_an_audio_upload_stays_audio_only_without_a_cover(self):
        self.project()
        self.db.fetch_one.side_effect = [self.db.fetch_one.return_value, {"id": "ets-2026"}]
        self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish",
                         json={"category_id": "ets-2026", "title": "Clip"})
        self.assertEqual(self.sql[0][1][6:9], (0, "audio_only", None))
        self.assertIsNone(self.sql[1][1][4])

    def test_cover_upload_checks_the_real_image_type_and_size(self):
        self.project()
        url = "/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/cover"
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 600
        ok = self.client.put(url, content=png)
        self.assertEqual(ok.status_code, 200)
        self.assertTrue(list(Path(self.tmp.name).rglob("cover.png")))
        self.assertEqual(self.client.put(url, content=b"<svg onload=alert(1)>").status_code, 422)
        self.assertEqual(self.client.put(url, content=b"\xff\xd8\xff" + b"0" * (5 * 1024 * 1024)).status_code, 413)
        self.assertEqual(self.client.delete(url).status_code, 200)
        self.assertFalse(list(Path(self.tmp.name).rglob("cover.*")))

    def test_a_published_project_keeps_its_cover(self):
        self.project(status="published")
        url = "/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/cover"
        self.assertEqual(self.client.put(url, content=b"\xff\xd8\xff" + b"0" * 600).status_code, 409)
        self.assertEqual(self.client.delete(url).status_code, 409)

    def test_project_exposes_cover_and_video_links(self):
        self.project(data=json.dumps({"segments": SEGS, "cover_path": "studio/p/cover.jpg",
                                      "source_video_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}))
        body = self.client.get("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111").json()
        self.assertEqual((body["coverUrl"], body["sourceVideoUrl"]), ("/media/studio/p/cover.jpg", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"))

    def test_youtube_source_is_published_with_video_and_timings(self):
        timed = [{**SEGS[0], "timings": [{"word": "Good", "start": 0.1, "end": 0.4}, {"word": "morning,", "start": 0.5, "end": 1.0}]}, SEGS[1]]
        self.project(media_type="audio", data=json.dumps({"segments": timed, "source_video_url": "https://youtu.be/dQw4w9WgXcQ?t=9"}))
        self.db.fetch_one.side_effect = [self.db.fetch_one.return_value, {"id": "ets-2026"}]
        r = self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish",
                             json={"category_id": "ets-2026", "title": "Clip"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.sql[0][1][6:8], (1, "youtube"))
        yt = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        self.assertEqual((self.sql[1][1][3], self.sql[1][1][4]), ("/media/studio/p/source.mp3", yt))   # audio kept as fallback
        self.assertEqual(self.sql[2][1][4], yt)
        self.assertEqual(json.loads(self.sql[1][1][10]), timed[0]["timings"])
        self.assertIsNone(self.sql[2][1][10])                                    # no timings yet: the backfill fills it later

    def test_save_keeps_timings_only_for_untouched_sentences(self):
        timed = [{**SEGS[0], "timings": [{"word": "Good", "start": 0.1, "end": 0.4}]}, {**SEGS[1], "timings": [{"word": "Please", "start": 2.7, "end": 3.0}]}]
        self.project(data=json.dumps({"segments": timed, "source_video_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}))
        edited = [dict(SEGS[0]), {**SEGS[1], "text": "Please send the new invoice."}]
        edited[0]["timings"] = [{"word": "forged", "start": 0.1, "end": 0.2}]       # client-sent timings are never trusted
        r = self.client.put("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111", json={"data": {"segments": edited}})
        self.assertEqual(r.status_code, 200)
        saved = json.loads(self.db.execute.call_args.args[1][0])
        self.assertEqual(saved["segments"][0]["timings"][0]["word"], "Good")
        self.assertNotIn("timings", saved["segments"][1])
        self.assertEqual(saved["source_video_url"], "https://www.youtube.com/watch?v=dQw4w9WgXcQ")

    def test_publish_needs_complete_segments(self):
        incomplete = [{**SEGS[0], "translation": ""}]
        self.project(data=json.dumps({"segments": incomplete}))
        r = self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish",
                             json={"category_id": "ets-2026", "title": "Meeting"})
        self.assertEqual(r.status_code, 422)
        self.assertEqual(self.sql, [])

    def test_publish_questions_creates_a_test_that_can_be_hidden(self):
        self.project(kind="questions", media_path=None, media_type=None, data=json.dumps({"questions": QUESTIONS, "level": 4}))
        r = self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish", json={"name": "AI quiz", "visible": False})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.sql[0][1], ("ai-11111111", "AI quiz", 4, 1, 1))              # hidden = 1
        self.assertEqual(self.sql[1][1][:3], ("ai-11111111-q1", "ai-11111111", 101))

    def test_publish_refuses_a_question_without_a_blank(self):
        broken = [{**QUESTIONS[0], "question": "No blank here."}]
        self.project(kind="questions", data=json.dumps({"questions": broken}))
        self.assertEqual(self.client.post("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/publish", json={"name": "x"}).status_code, 422)

    def test_export_and_parse_endpoints(self):
        self.project()
        r = self.client.get("/api/v1/studio/projects/11111111-1111-1111-1111-111111111111/export.docx")
        self.assertEqual(r.status_code, 200)
        self.assertIn("wordprocessingml", r.headers["content-type"])
        parsed = self.client.post("/api/v1/studio/docx/parse", params={"kind": "listening"}, content=r.content).json()
        self.assertEqual(len(parsed["segments"]), 2)
        self.assertEqual(self.client.post("/api/v1/studio/docx/parse", params={"kind": "questions"}, content=b"junk").status_code, 422)


if __name__ == "__main__":
    unittest.main()
