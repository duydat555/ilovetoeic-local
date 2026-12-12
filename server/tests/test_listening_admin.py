import asyncio
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.routers import listening_admin  # noqa: E402
from app.routers.features import require_admin  # noqa: E402
from app.services import listening_backfill as lb  # noqa: E402


class FakeAi:
    enabled = True

    def __init__(self, words=True):
        self.calls = []
        self.words = words

    async def request(self, path, **kw):
        self.calls.append((path, kw["params"]))
        seg_words = [{"word": "Hello", "start": 0.1, "end": 0.5}, {"word": "team.", "start": 0.6, "end": 1.0},
                     {"word": "Send", "start": 3.1, "end": 3.4}, {"word": "it.", "start": 3.5, "end": 3.9}]
        return {"segments": [{"start": 0, "end": 4, "text": "x", "words": seg_words if self.words else []}]}


class BackfillTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        (Path(self.tmp.name) / "studio").mkdir()
        (Path(self.tmp.name) / "studio" / "a.mp3").write_bytes(b"x" * 10)
        self.db = MagicMock()
        self.rows = [
            {"id": "s-1", "set_id": "s", "audio_url": "/media/studio/a.mp3", "start_time": 0.0, "end_time": 1.2, "text": "Hello team."},
            {"id": "s-2", "set_id": "s", "audio_url": "/media/studio/a.mp3", "start_time": 3.0, "end_time": 4.0, "text": "Send it."},
            {"id": "s-3", "set_id": "s", "audio_url": "/media/studio/a.mp3", "start_time": 6.0, "end_time": 7.0, "text": "Missing here."},
            {"id": "r-1", "set_id": "r", "audio_url": "https://cdn.test/a.mp3", "start_time": 0.0, "end_time": 1.0, "text": "Remote."},
        ]
        self.db.fetch_all.return_value = self.rows
        self.ai = FakeAi()
        for target, name, value in ((lb, "db", self.db), (lb, "ai_router", self.ai), (lb.config, "MEDIA_DIR", Path(self.tmp.name))):
            p = patch.object(target, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_resolve_media_stays_inside_media_dir(self):
        self.assertIsNotNone(lb.resolve_media("/media/studio/a.mp3"))
        for bad in ("/media/../etc/passwd", "/media/studio/none.mp3", "https://x.test/media/studio/a.mp3", "/other/a.mp3", None, ""):
            self.assertIsNone(lb.resolve_media(bad), bad)

    def test_backfill_maps_words_and_counts_skips(self):
        asyncio.run(lb.backfill())
        self.assertEqual((lb.state["running"], lb.state["setsDone"], lb.state["setsTotal"]), (False, 2, 2))
        self.assertEqual((lb.state["sentencesUpdated"], lb.state["sentencesSkipped"], lb.state["error"]), (2, 2, None))
        self.assertEqual(len(self.ai.calls), 1)                      # one file, one transcription
        updates = [c.args for c in self.db.execute.call_args_list]
        self.assertEqual([u[1][1] for u in updates], ["s-1", "s-2"])
        self.assertIn('"word": "Hello"', updates[0][1][0])

    def test_backfill_for_one_set_passes_the_id_and_limit(self):
        asyncio.run(lb.backfill("s", 1))
        self.assertEqual(self.db.fetch_all.call_args.args[1], ("s",))
        self.assertEqual(lb.state["setsTotal"], 1)

    def test_old_ai_service_without_words_reports_error(self):
        self.ai.words = False
        asyncio.run(lb.backfill())
        self.assertEqual(lb.state["sentencesUpdated"], 0)
        self.assertIn("ai-service", lb.state["error"])
        self.assertFalse(lb.state["running"])


class EndpointTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(listening_admin.router)
        app.dependency_overrides[require_admin] = lambda: {"id": "a", "role": "admin"}
        self.client = TestClient(app)
        self.spawned = []
        for target, name, value in ((listening_admin, "_spawn", lambda c: (self.spawned.append(c), c.close())),
                                    (listening_admin, "ai_router", MagicMock(enabled=True))):
            p = patch.object(target, name, value)
            p.start()
            self.addCleanup(p.stop)
        lb.state.update(running=False, setsDone=0, setsTotal=0, sentencesUpdated=0, sentencesSkipped=0, error=None)
        self.addCleanup(lb.state.update, running=False)

    def test_start_then_refuse_second_run_and_status(self):
        r = self.client.post("/api/v1/listening/admin/backfill-words", json={"setId": "s", "limit": 3})
        self.assertEqual((r.status_code, r.json()["running"]), (200, True))
        self.assertEqual(len(self.spawned), 1)
        self.assertEqual(self.client.post("/api/v1/listening/admin/backfill-words", json={}).status_code, 409)
        status = self.client.get("/api/v1/listening/admin/backfill-words").json()
        self.assertEqual(set(status), {"running", "setsDone", "setsTotal", "sentencesUpdated", "sentencesSkipped", "error"})

    def test_requires_admin(self):
        app = FastAPI()
        app.include_router(listening_admin.router)
        self.assertIn(TestClient(app).get("/api/v1/listening/admin/backfill-words").status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
