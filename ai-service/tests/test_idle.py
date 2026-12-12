import asyncio
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.backends.factory import Backends  # noqa: E402
from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.idle import IdleMiddleware, IdleTracker, idle_limit_seconds, watch_idle  # noqa: E402
from app.main import create_app  # noqa: E402
from app.settings import load_settings  # noqa: E402


class Clock:
    now = 1000.0

    def __call__(self):
        return self.now


class LimitTests(unittest.TestCase):
    def test_parsing(self):
        self.assertEqual(idle_limit_seconds("20"), 1200)
        self.assertEqual(idle_limit_seconds("0.5"), 30)
        for off in ("", "0", "-3", "abc", None):
            with patch.dict(os.environ, {}, clear=False):
                os.environ.pop("AI_IDLE_EXIT_MINUTES", None)
                self.assertEqual(idle_limit_seconds(off), 0.0, off)


class TrackerTests(unittest.TestCase):
    def run_requests(self, tracker, scopes):
        async def app(scope, receive, send):
            return None
        mw = IdleMiddleware(app, tracker)
        for scope in scopes:
            asyncio.run(mw(scope, None, None))

    def test_health_checks_do_not_count_but_real_requests_do(self):
        clock = Clock(); tracker = IdleTracker(clock)
        clock.now += 600
        self.run_requests(tracker, [{"type": "http", "path": "/health"}])
        self.assertEqual(tracker.idle_seconds(), 600)
        self.run_requests(tracker, [{"type": "http", "path": "/text/translate"}])
        self.assertEqual(tracker.idle_seconds(), 0)
        clock.now += 90
        self.assertEqual(tracker.idle_seconds(), 90)

    def test_an_open_voice_session_is_never_idle(self):
        clock = Clock(); tracker = IdleTracker(clock)
        seen = []

        async def app(scope, receive, send):
            clock.now += 3600
            seen.append(tracker.idle_seconds())
        asyncio.run(IdleMiddleware(app, tracker)({"type": "websocket", "path": "/voice/ws"}, None, None))
        self.assertEqual(seen, [0.0])               # open for an hour: still active
        self.assertEqual(tracker.idle_seconds(), 0)  # and counted as activity when it closed

    def test_watchdog_stops_the_service_only_after_the_limit(self):
        clock = Clock(); tracker = IdleTracker(clock); stopped = []

        async def scenario():
            task = asyncio.create_task(watch_idle(tracker, 60, stop=lambda: stopped.append(1), poll=0.01))
            await asyncio.sleep(0.05)
            self.assertEqual(stopped, [])
            clock.now += 61
            await asyncio.wait_for(task, 2)
        asyncio.run(scenario())
        self.assertEqual(stopped, [1])
        asyncio.run(watch_idle(tracker, 0, stop=lambda: stopped.append(2), poll=0.01))   # disabled: returns at once
        self.assertEqual(stopped, [1])


class AppTests(unittest.TestCase):
    def test_the_app_tracks_real_requests_not_health(self):
        settings = load_settings("mac"); settings.token = ""
        with patch.dict(os.environ, {"AI_IDLE_EXIT_MINUTES": "0"}):
            app = create_app(settings, Backends(FakeLLM("x"), FakeSTT("hi"), FakeTTS(), ScriptedVAD))
            with TestClient(app) as client:
                before = app.state.idle.last_activity
                client.get("/health")
                self.assertEqual(app.state.idle.last_activity, before)
                client.post("/text/unknown", json={})
                self.assertGreater(app.state.idle.last_activity, before)


if __name__ == "__main__":
    unittest.main()
