import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.base import TTSBackend  # noqa: E402
from app.backends.routing_tts import RoutingTTS  # noqa: E402
from app.backends.vieneu_tts import VieNeuTTS  # noqa: E402


class Spy(TTSBackend):
    def __init__(self, name, owns=()):
        self.name, self.owned, self.calls = name, set(owns), []

    def owns_voice(self, voice):
        return voice in self.owned

    async def synthesize(self, text, lang, voice="", speed=1.0):
        self.calls.append((text, lang, voice))
        yield self.name.encode()


def run(coro):
    return asyncio.run(coro)


async def collect(tts, **kw):
    return [c async for c in tts.synthesize(**kw)]


class ScanTests(unittest.TestCase):
    def test_reads_only_complete_folders(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "ok").mkdir(); (root / "ok" / "ref.wav").write_bytes(b"x"); (root / "ok" / "voice.json").write_text(json.dumps({"name": "Quang Anh"}))
            (root / "no-wav").mkdir(); (root / "no-wav" / "voice.json").write_text(json.dumps({"name": "Ghost"}))
            (root / "bad-json").mkdir(); (root / "bad-json" / "ref.wav").write_bytes(b"x"); (root / "bad-json" / "voice.json").write_text("{nope")
            (root / "no-name").mkdir(); (root / "no-name" / "ref.wav").write_bytes(b"x"); (root / "no-name" / "voice.json").write_text("{}")
            found = VieNeuTTS._scan_custom_voices(root)
        self.assertEqual(list(found), ["Quang Anh"])
        self.assertEqual(VieNeuTTS._scan_custom_voices(Path("/nonexistent/voices")), {})

    def test_owns_voice(self):
        tts = VieNeuTTS("m", "c")
        tts._custom = {"Quang Anh": Path("ref.wav")}
        self.assertTrue(tts.owns_voice("Quang Anh"))
        self.assertFalse(tts.owns_voice("Hải Đăng"))


class RoutingTests(unittest.TestCase):
    def setUp(self):
        self.en, self.vi = Spy("en"), Spy("vi", owns=["Quang Anh"])
        self.tts = RoutingTTS({"en": self.en, "vi": self.vi}, default_voice="Quang Anh")

    def test_the_assistant_voice_speaks_both_languages_by_default(self):
        run(collect(self.tts, text="Hello there.", lang="en"))
        run(collect(self.tts, text="Xin chào.", lang="vi"))
        self.assertEqual(self.en.calls, [])
        self.assertEqual(self.vi.calls, [("Hello there.", "en", "Quang Anh"), ("Xin chào.", "vi", "Quang Anh")])

    def test_a_voice_the_learner_picked_wins(self):
        run(collect(self.tts, text="Hello.", lang="en", voice="bm_george"))
        run(collect(self.tts, text="Chào.", lang="vi", voice="Hải Đăng"))
        self.assertEqual(self.en.calls, [("Hello.", "en", "bm_george")])
        self.assertEqual(self.vi.calls, [("Chào.", "vi", "Hải Đăng")])

    def test_without_the_voice_files_nothing_changes(self):
        tts = RoutingTTS({"en": Spy("en"), "vi": Spy("vi")}, default_voice="Quang Anh")
        run(collect(tts, text="Hello.", lang="en"))
        self.assertEqual(tts.engines["en"].calls, [("Hello.", "en", "")])
        self.assertEqual(tts.engines["vi"].calls, [])

    def test_warmup_enrols_the_default_voice_and_survives_failure(self):
        run(self.tts.warmup())
        self.assertIn(("Xin chào.", "vi", "Quang Anh"), self.vi.calls)

        class Broken(Spy):
            async def synthesize(self, *a, **k):
                raise RuntimeError("bad reference")
                yield b""
        run(RoutingTTS({"vi": Broken("vi", owns=["Quang Anh"]), "en": Spy("en")}, default_voice="Quang Anh").warmup())


if __name__ == "__main__":
    unittest.main()
