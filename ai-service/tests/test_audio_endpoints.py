import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.backends.factory import Backends  # noqa: E402
from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.main import MAX_AUDIO_BYTES, create_app  # noqa: E402
from app.pronunciation.scorer import PronunciationError  # noqa: E402
from app.settings import load_settings  # noqa: E402


class FakeScorer:
    def __init__(self):
        self.calls = []

    def load(self):
        pass

    async def score(self, pcm, reference):
        self.calls.append((len(pcm), reference))
        if not reference.strip():
            raise PronunciationError("reference text has no English words")
        return {"score": 88, "words": []}


def make(token="", scorer=None):
    settings = load_settings("win-lite")
    settings.token = token
    backends = Backends(FakeLLM("x"), FakeSTT("good morning everyone"), FakeTTS(), ScriptedVAD)
    client = TestClient(create_app(settings, backends, scorer))
    client.__enter__()
    return client


class AudioEndpointTests(unittest.TestCase):
    def test_score_passes_audio_and_reference(self):
        scorer = FakeScorer()
        r = make(scorer=scorer).post("/pronunciation/score", params={"text": "Hello there"}, content=b"\x00\x01" * 8000)
        self.assertEqual((r.status_code, r.json()["score"]), (200, 88))
        self.assertEqual(scorer.calls, [(16000, "Hello there")])

    def test_tts_returns_a_wav_and_validates(self):
        import io
        import wave
        c = make()
        r = c.post("/tts", json={"text": "I would like a quiet room.", "lang": "en", "speed": 0.9})
        self.assertEqual((r.status_code, r.headers["content-type"]), (200, "audio/wav"))
        with wave.open(io.BytesIO(r.content)) as w:
            self.assertEqual((w.getnchannels(), w.getsampwidth(), w.getframerate()), (1, 2, 24000))
            self.assertGreater(w.getnframes(), 0)
        for bad in ({"text": "", "lang": "en"}, {"text": "x" * 301, "lang": "en"}, {"text": "hi", "lang": "fr"},
                    {"text": "hi", "lang": "en", "speed": 3}):
            self.assertEqual(c.post("/tts", json=bad).status_code, 400, bad)

    def test_tts_needs_the_token(self):
        c = make(token="secret")
        self.assertEqual(c.post("/tts", json={"text": "hi", "lang": "en"}).status_code, 401)
        self.assertEqual(c.post("/tts", json={"text": "hi", "lang": "en"}, headers={"X-AI-Token": "secret"}).status_code, 200)

    def test_score_errors(self):
        c = make(scorer=FakeScorer())
        self.assertEqual(c.post("/pronunciation/score", params={"text": " "}, content=b"\x00\x01" * 8000).status_code, 422)
        self.assertEqual(c.post("/pronunciation/score", params={"text": "Hi"}, content=b"\x00" * (MAX_AUDIO_BYTES + 2)).status_code, 422)

    def test_score_unavailable_without_a_model(self):
        c = make()      # win-lite profile has no [pronunciation] section
        self.assertEqual(c.post("/pronunciation/score", params={"text": "Hi"}, content=b"\x00\x01" * 8000).status_code, 503)

    def test_transcribe(self):
        c = make()
        r = c.post("/stt/transcribe", content=b"\x00\x01" * 16000)
        self.assertEqual(r.json()["text"], "good morning everyone")
        self.assertEqual(r.json()["seconds"], 1.0)
        self.assertEqual(c.post("/stt/transcribe", content=b"\x00\x01").status_code, 422)

    def test_token_required(self):
        c = make(token="s", scorer=FakeScorer())
        self.assertEqual(c.post("/stt/transcribe", content=b"\x00\x01" * 16000).status_code, 401)
        self.assertEqual(c.post("/pronunciation/score", params={"text": "Hi"}, content=b"\x00\x01" * 8000).status_code, 401)
        self.assertEqual(c.post("/stt/transcribe", content=b"\x00\x01" * 16000, headers={"X-AI-Token": "s"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
