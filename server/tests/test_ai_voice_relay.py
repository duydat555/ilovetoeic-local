"""Relay tests with fake upstream servers; never touches MySQL or a real ai-service."""
import asyncio
import importlib
import json
import sys
import time
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class FakeUpstream:
    """Mimics a websockets connection: async-iterable, send(), close()."""

    def __init__(self, frames, hold=False):
        self.frames, self.hold = list(frames), hold
        self.sent, self.closed = [], False
        self._closed_event = None

    async def send(self, data):
        self.sent.append(data)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self.frames:
            await asyncio.sleep(0.005)
            frame = self.frames.pop(0)
            return frame if isinstance(frame, bytes) else json.dumps(frame)
        if self.hold:
            if self._closed_event is None:
                self._closed_event = asyncio.Event()
            await self._closed_event.wait()
        raise StopAsyncIteration

    async def close(self):
        self.closed = True
        if self._closed_event:
            self._closed_event.set()


class StubRouter:
    def __init__(self, endpoints, enabled=True):
        self.endpoints, self.enabled, self.down = endpoints, enabled, set()

    async def pick(self, exclude=None):
        for e in self.endpoints:
            if e.key != exclude and e.key not in self.down:
                return e
        return None

    def mark_down(self, endpoint):
        self.down.add(endpoint.key)

    def headers(self):
        return {}


class AiVoiceRelayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        doubles = {
            "app.db": types.SimpleNamespace(db=MagicMock()),
            "app.services.cache_service": types.SimpleNamespace(cache_service=MagicMock()),
        }
        cls.modules_patch = patch.dict(sys.modules, doubles)
        cls.modules_patch.start()
        cls.ai_voice = importlib.import_module("app.routers.ai_voice")
        cls.client_mod = importlib.import_module("app.services.ai_client")
        cls.app = FastAPI()
        cls.app.include_router(cls.ai_voice.router)

    @classmethod
    def tearDownClass(cls):
        cls.modules_patch.stop()

    def setUp(self):
        E = self.client_mod.AiEndpoint
        self.primary = E("primary", "Mac", "http://mac:8100")
        self.fallback = E("fallback", "Laptop", "http://127.0.0.1:8100")
        self.stub = StubRouter([self.primary, self.fallback])
        self.user = {"id": "u1", "role": "student", "full_name": "Nguyễn An"}
        self.saved = []
        self.upstreams = {}
        self.ai_voice._active_users.clear()

        def fake_auth(token):
            if token != "good":
                raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn.")
            return self.user

        async def fake_connect(endpoint):
            return self.upstreams[endpoint.key]

        def fake_save(user_id, settings, label, started, summary, history):
            self.saved.append({"user": user_id, "label": label, "summary": summary, "history": list(history),
                               "settings": settings})
            return "conv-1"

        self.flags = {"ai_voice": True}
        patches = [
            patch.object(self.ai_voice, "ai_router", self.stub),
            patch.object(self.ai_voice, "_authenticate", fake_auth),
            patch.object(self.ai_voice, "connect_upstream", fake_connect),
            patch.object(self.ai_voice, "_save_conversation", fake_save),
            patch.object(self.ai_voice, "global_flags", lambda: self.flags),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)

    def start_frame(self, **extra):
        return json.dumps({"type": "start", "token": "good", "settings": {"mode": "speaking", **extra}})

    @staticmethod
    def read_until(ws, stop, limit=40):
        events, audio = [], []
        for _ in range(limit):
            msg = ws.receive()
            if msg.get("bytes") is not None:
                audio.append(msg["bytes"])
                continue
            event = json.loads(msg["text"])
            events.append(event)
            if event["type"] == stop:
                break
        return events, audio

    # ------------------------------------------------------------------ gatekeeping
    def test_bad_first_frame_closes(self):
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(json.dumps({"type": "text", "text": "hi"}))
            with self.assertRaises(WebSocketDisconnect) as ctx:
                ws.receive_text()
            self.assertEqual(ctx.exception.code, 4400)

    def test_bad_token_gets_auth_error(self):
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(json.dumps({"type": "start", "token": "nope", "settings": {}}))
            self.assertEqual(json.loads(ws.receive_text())["code"], "auth")

    def test_feature_off_blocks_students_but_not_admin(self):
        self.flags["ai_voice"] = False
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            self.assertEqual(json.loads(ws.receive_text())["code"], "feature_off")
        self.user = {**self.user, "role": "admin"}
        self.upstreams["primary"] = FakeUpstream([{"type": "state", "value": "listening"}], hold=True)
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            self.assertEqual(json.loads(ws.receive_text())["type"], "server")

    def test_no_server_reachable(self):
        self.stub.down = {"primary", "fallback"}
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            self.assertEqual(json.loads(ws.receive_text())["code"], "ai_unavailable")

    def test_second_session_for_same_user_is_refused(self):
        self.upstreams["primary"] = FakeUpstream([], hold=True)
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as first:
            first.send_text(self.start_frame())
            self.assertEqual(json.loads(first.receive_text())["type"], "server")
            with self.client.websocket_connect("/api/v1/ai/voice/ws") as second:
                second.send_text(self.start_frame())
                self.assertEqual(json.loads(second.receive_text())["code"], "already_active")

    # ------------------------------------------------------------------ happy path
    def test_relays_events_audio_and_saves_history_on_summary(self):
        up = FakeUpstream([
            {"type": "state", "value": "listening"},
            {"type": "transcript", "final": True, "text": "Hello", "lang": "en", "source": "voice"},
            {"type": "assistant_delta", "text": "Hi there.", "seq": 0},
            b"\x00\x00\x00\x00pcm",
            {"type": "summary", "turns": 1, "mistakes": [], "new_words": [], "tip": "Great", "transcript": [{"x": 1}]},
        ])
        self.upstreams["primary"] = up
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame(persona="strict", speed="fast", scenario="x" * 1000))
            ws.send_bytes(b"mic-audio")
            ws.send_text(json.dumps({"type": "mute", "value": True}))
            events, audio = self.read_until(ws, "summary")

        self.assertEqual(events[0], {"type": "server", "key": "primary", "label": "Mac"})
        summary = events[-1]
        self.assertEqual(summary["conversationId"], "conv-1")
        self.assertNotIn("transcript", summary)
        self.assertEqual(audio, [b"\x00\x00\x00\x00pcm"])

        start = json.loads(up.sent[0])
        self.assertEqual(start["type"], "start")
        self.assertNotIn("token", json.dumps(start), "the session token must never reach the ai-service")
        self.assertEqual(start["settings"]["persona"], "strict")
        self.assertEqual(start["settings"]["speed"], 1.0, "non-numeric speed falls back to default")
        self.assertEqual(len(start["settings"]["scenario"]), 400)
        self.assertIn("Nguyễn An", start["settings"]["user_brief"])
        self.assertIn(b"mic-audio", up.sent)
        self.assertEqual(self.saved[0]["history"], [{"role": "user", "content": "Hello"},
                                                    {"role": "assistant", "content": "Hi there."}])
        self.assertEqual(self.saved[0]["label"], "Mac")

    def test_conversation_id_merge_through_relay(self):
        cid = "11111111-2222-3333-4444-555555555555"
        saved_settings = []
        up = FakeUpstream([
            {"type": "transcript", "final": True, "text": "Hello", "lang": "en", "source": "voice"},
            {"type": "assistant_delta", "text": "Hi there.", "seq": 0},
            {"type": "summary", "turns": 1, "mistakes": [], "new_words": [], "tip": "", "report": {"x": 1}},
        ])
        self.upstreams["primary"] = up

        def fake_save(user_id, settings, label, started, summary, history):
            saved_settings.append(settings)
            return settings.get("conversation_id")

        with patch.object(self.ai_voice, "_save_conversation", fake_save), \
                patch.object(self.ai_voice, "_owned_chat_id", lambda uid, c: c if uid == "u1" else None):
            with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
                ws.send_text(self.start_frame(conversation_id=cid))
                events, _ = self.read_until(ws, "summary")
        self.assertEqual(events[-1]["conversationId"], cid)
        self.assertNotIn("conversation_id", json.loads(up.sent[0])["settings"])

    def test_foreign_conversation_id_is_ignored(self):
        cid = "11111111-2222-3333-4444-555555555555"
        self.upstreams["primary"] = FakeUpstream([
            {"type": "transcript", "final": True, "text": "Hello", "lang": "en", "source": "voice"},
            {"type": "summary", "turns": 1, "mistakes": [], "new_words": [], "tip": ""}])
        with patch.object(self.ai_voice, "_owned_chat_id", lambda uid, c: None):
            with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
                ws.send_text(self.start_frame(conversation_id=cid))
                events, _ = self.read_until(ws, "summary")
        self.assertNotIn("conversation_id", self.saved[0]["settings"])
        self.assertEqual(events[-1]["conversationId"], "conv-1")

    def test_client_cannot_inject_a_second_start(self):
        up = FakeUpstream([], hold=True)
        self.upstreams["primary"] = up
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            self.assertEqual(json.loads(ws.receive_text())["type"], "server")
            ws.send_text(json.dumps({"type": "start", "settings": {"mode": "examiner", "history": [1]}}))
            ws.send_text(json.dumps({"type": "interrupt"}))
            for _ in range(100):
                if len(up.sent) >= 2:
                    break
                import time; time.sleep(0.01)
        types_sent = [json.loads(s)["type"] for s in up.sent if isinstance(s, str)]
        self.assertEqual(types_sent, ["start", "interrupt"])

    # ------------------------------------------------------------------ failover
    def test_mac_drop_fails_over_to_laptop_and_replays_history(self):
        mac = FakeUpstream([
            {"type": "transcript", "final": True, "text": "Hello", "lang": "en", "source": "voice"},
            {"type": "assistant_delta", "text": "Hi there.", "seq": 0},
        ])  # then the stream ends: the connection dropped
        laptop = FakeUpstream([{"type": "summary", "turns": 1, "mistakes": [], "new_words": [], "tip": ""}])
        self.upstreams.update(primary=mac, fallback=laptop)

        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            events, _ = self.read_until(ws, "summary")

        kinds = [(e["type"], e.get("label") or e.get("from")) for e in events if e["type"] in ("server", "failover")]
        self.assertEqual(kinds, [("server", "Mac"), ("failover", "Mac"), ("server", "Laptop")])
        replay = json.loads(laptop.sent[0])["settings"]["history"]
        self.assertEqual(replay, [{"role": "user", "content": "Hello"}, {"role": "assistant", "content": "Hi there."}])
        self.assertIn("primary", self.stub.down)

    def test_both_servers_down_mid_session_reports_error(self):
        mac = FakeUpstream([{"type": "state", "value": "listening"}])
        self.upstreams["primary"] = mac
        self.stub.endpoints = [self.primary]  # no backup configured
        with self.client.websocket_connect("/api/v1/ai/voice/ws") as ws:
            ws.send_text(self.start_frame())
            events, _ = self.read_until(ws, "error")
        self.assertEqual(events[-1]["code"], "ai_unavailable")


class ConversationMergeTests(unittest.TestCase):
    CID = "11111111-2222-3333-4444-555555555555"

    @classmethod
    def setUpClass(cls):
        cls.modules_patch = patch.dict(sys.modules, {
            "app.db": types.SimpleNamespace(db=MagicMock()),
            "app.services.cache_service": types.SimpleNamespace(cache_service=MagicMock())})
        cls.modules_patch.start()
        cls.mod = importlib.import_module("app.routers.ai_voice")

    @classmethod
    def tearDownClass(cls):
        cls.modules_patch.stop()

    def setUp(self):
        self.db = MagicMock()
        patcher = patch.object(self.mod, "db", self.db)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.history = [{"role": "assistant", "content": "Hi"}, {"role": "user", "content": "Hello"},
                        {"role": "assistant", "content": "Welcome"}, {"role": "user", "content": "Bye"}]

    def fetch_one(self, owned=True, last=5):
        def fn(sql, params=(), use_cache=True):
            if "MAX(seq)" in sql:
                return {"last": last}
            return {"id": params[0]} if owned else None
        return fn

    def test_clean_settings_accepts_only_uuid(self):
        ok = self.mod._clean_settings({"conversation_id": self.CID.upper()}, "An")
        self.assertEqual(ok["conversation_id"], self.CID)
        for bad in ("x", "", 5, None, self.CID + "0"):
            self.assertNotIn("conversation_id", self.mod._clean_settings({"conversation_id": bad}, "An"))

    def test_appends_with_seq_continuity_and_updates_counters(self):
        self.db.fetch_one.side_effect = self.fetch_one(last=5)
        out = self.mod._save_conversation("u1", {"conversation_id": self.CID, "mode": "speaking"}, "Mac",
                                          time.monotonic() - 30, None, self.history)
        self.assertEqual(out, self.CID)
        rows = self.db.executemany.call_args[0][1]
        self.assertEqual([r[1] for r in rows], [6, 7, 8, 9])
        self.assertTrue(all(r[0] == self.CID for r in rows))
        sql, params = self.db.execute.call_args[0]
        self.assertIn("turns = turns + ?", sql)
        self.assertNotIn("INSERT INTO ai_conversations", sql)
        self.assertEqual((params[0], params[1] >= 30, params[2:]), (2, True, (self.CID, "u1")))
        self.assertNotIn("SET mode", sql)

    def test_empty_conversation_starts_at_zero(self):
        self.db.fetch_one.side_effect = self.fetch_one(last=-1)
        self.mod._save_conversation("u1", {"conversation_id": self.CID}, "Mac", time.monotonic(), None, self.history)
        self.assertEqual([r[1] for r in self.db.executemany.call_args[0][1]], [0, 1, 2, 3])

    def test_foreign_conversation_falls_back_to_new_row(self):
        self.db.fetch_one.side_effect = self.fetch_one(owned=False)
        out = self.mod._save_conversation("u1", {"conversation_id": self.CID, "mode": "speaking"}, "Mac",
                                          time.monotonic(), None, self.history)
        self.assertNotEqual(out, self.CID)
        self.assertIn("INSERT INTO ai_conversations", self.db.execute.call_args[0][0])

    def test_no_learner_turns_saves_nothing(self):
        self.assertIsNone(self.mod._save_conversation("u1", {"conversation_id": self.CID}, "Mac", time.monotonic(),
                                                      None, [{"role": "assistant", "content": "Hi"}]))
        self.db.executemany.assert_not_called()


class SettingsCleaningTests(unittest.TestCase):
    def test_clean_settings_whitelists_values(self):
        with patch.dict(sys.modules, {"app.db": types.SimpleNamespace(db=MagicMock()),
                                      "app.services.cache_service": types.SimpleNamespace(cache_service=MagicMock())}):
            mod = importlib.import_module("app.routers.ai_voice")
            cleaned = mod._clean_settings({"mode": "hack", "persona": 5, "speed": 9, "voices": {"en": "af", "x": "y"},
                                           "history": ["evil"], "correction": "instant"}, "A\x00B")
        self.assertEqual((cleaned["mode"], cleaned["persona"], cleaned["speed"]), ("assistant", "friendly", 1.3))
        self.assertEqual(cleaned["voices"], {"en": "af"})
        self.assertNotIn("history", cleaned)
        self.assertIn("AB", cleaned["user_brief"])

    def test_hub_fields_are_dropped(self):
        with patch.dict(sys.modules, {"app.db": types.SimpleNamespace(db=MagicMock()),
                                      "app.services.cache_service": types.SimpleNamespace(cache_service=MagicMock())}):
            mod = importlib.import_module("app.routers.ai_voice")
            cleaned = mod._clean_settings({"kind": "mission", "ref": "hotel", "plan": {"goals": []}}, "An")
        for key in ("kind", "ref", "plan"):
            self.assertNotIn(key, cleaned)

    def test_hot_tempered_persona_and_pronunciation_switch_are_accepted_but_only_as_booleans(self):
        with patch.dict(sys.modules, {"app.db": types.SimpleNamespace(db=MagicMock()),
                                      "app.services.cache_service": types.SimpleNamespace(cache_service=MagicMock())}):
            mod = importlib.import_module("app.routers.ai_voice")
            ok = mod._clean_settings({"persona": "hot_tempered", "pronunciation_feedback": False}, "An")
            junk = mod._clean_settings({"persona": "rude", "pronunciation_feedback": "yes"}, "An")
        self.assertEqual((ok["persona"], ok["pronunciation_feedback"]), ("hot_tempered", False))
        self.assertEqual(junk["persona"], "friendly")
        self.assertNotIn("pronunciation_feedback", junk, "anything but a real boolean is dropped")


if __name__ == "__main__":
    unittest.main()
