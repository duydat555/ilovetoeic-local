import asyncio
import json
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.backends.factory import Backends  # noqa: E402
from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.main import create_app  # noqa: E402
from app.media.sentences import sentences_from_words  # noqa: E402
from app.settings import load_settings  # noqa: E402
from app.text.tasks import clean_enrich, clean_questions, fill_words, generate_verified_questions  # noqa: E402


def w(word, start, end):
    return {"word": " " + word, "start": start, "end": end}


class SentenceTests(unittest.TestCase):
    def test_splits_at_punctuation_and_keeps_times(self):
        words = [w("Hello", 0, .4), w("there.", .4, .9), w("How", 1.0, 1.3), w("are", 1.3, 1.5), w("you?", 1.5, 2.4)]
        out = sentences_from_words(words, min_seconds=0.5)
        self.assertEqual([(s["text"], s["start"], s["end"]) for s in out],
                         [("Hello there.", 0.0, 0.9), ("How are you?", 1.0, 2.4)])

    def test_long_pause_splits_without_punctuation(self):
        out = sentences_from_words([w("good", 0, .5), w("morning", .5, 1.2), w("welcome", 3.0, 3.6), w("back", 3.6, 4.2)], min_seconds=0.5)
        self.assertEqual([s["text"] for s in out], ["good morning", "welcome back"])

    def test_runaway_sentence_is_cut_and_tiny_ones_merged(self):
        many = [w(f"w{i}", i * .5, i * .5 + .4) for i in range(40)]
        self.assertGreater(len(sentences_from_words(many, max_seconds=5)), 2)
        out = sentences_from_words([w("Yes.", 0, .3), w("That", .4, .6), w("is", .6, .8), w("right.", .8, 1.6)])
        self.assertEqual([s["text"] for s in out], ["Yes. That is right."])

    def test_empty(self):
        self.assertEqual(sentences_from_words([]), [])


class EnrichTests(unittest.TestCase):
    def test_fill_words_only_from_the_sentence(self):
        text = "The woman is carrying a tray of food."
        self.assertEqual(fill_words(text, ["woman", "Tray", "elephant", "the"]), ["woman", "tray"])
        self.assertEqual(len(fill_words(text, [])), 3)       # falls back to the longest content words
        self.assertEqual(fill_words(text, ["food."])[0], "food")

    def test_every_input_gets_an_entry_even_if_the_model_skips_one(self):
        source = [{"i": 0, "text": "Please send the invoice."}, {"i": 1, "text": "We moved the meeting."}]
        out = clean_enrich([{"i": 1, "translation_vi": "Chúng tôi dời cuộc họp.", "words_to_fill": ["moved", "meeting"]}], source)
        self.assertEqual([o["i"] for o in out], [0, 1])
        self.assertEqual(out[0]["translation_vi"], "")
        self.assertIn("invoice", out[0]["words_to_fill"])


GOOD = {"question": "She ___ here since 2020.", "a": "works", "b": "has worked", "c": "is working", "d": "work",
        "answer": "B", "explanation_vi": "Since + present perfect."}


class AvoidTests(unittest.TestCase):
    def test_existing_questions_are_listed_in_the_prompt(self):
        from app.text.tasks import build_messages
        msgs = build_messages("studio_questions", {"topic": "meetings", "count": 2, "avoid": ["The manager asked the clerk ___ now."]})
        self.assertIn("The manager asked the clerk ___ now.", msgs[1]["content"])


class QuestionTests(unittest.TestCase):
    def test_malformed_questions_are_dropped(self):
        bad = [{**GOOD, "question": "No blank here."}, {**GOOD, "answer": "E"}, {**GOOD, "d": "works"}, {**GOOD, "c": ""}, "x"]
        self.assertEqual(clean_questions([GOOD] + bad), [{**GOOD, "point": ""}])

    def test_verification_drops_keys_the_solver_disagrees_with(self):
        second = {**GOOD, "question": "He ___ to work by bus yesterday.", "a": "go", "b": "goes", "c": "went", "d": "going", "answer": "A"}

        class LLM:
            calls = 0

            async def complete(self, messages, json_schema=None, **kw):
                LLM.calls += 1
                if LLM.calls == 1:
                    return json.dumps({"questions": [GOOD, second]})
                return json.dumps({"answers": [{"i": 0, "answer": "B"}, {"i": 1, "answer": "C"}]})   # solver says C: key A is wrong
        out = asyncio.run(generate_verified_questions(LLM(), {"topic": "grammar", "count": 2}))
        self.assertEqual((len(out["questions"]), out["discarded"]), (1, 1))
        self.assertEqual(out["questions"][0]["answer"], "B")


def make_client(reply="{}"):
    settings = load_settings("win-lite")
    settings.token = ""
    llm = FakeLLM("x")

    async def complete(messages, json_schema=None, **options):
        return reply
    llm.complete = complete
    c = TestClient(create_app(settings, Backends(llm, FakeSTT("good morning. welcome to the office today."), FakeTTS(), ScriptedVAD)))
    c.__enter__()
    return c


class MediaEndpointTests(unittest.TestCase):
    def test_transcribe_real_file_through_ffmpeg(self):
        import shutil
        if not shutil.which("ffmpeg"):
            self.skipTest("ffmpeg not installed")
        wav = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-f", "wav", "-"],
                             capture_output=True, check=True).stdout
        r = make_client().post("/media/transcribe", params={"suffix": ".wav"}, content=wav)
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertAlmostEqual(body["duration"], 3.0, delta=0.2)
        self.assertEqual("".join(s["text"] for s in body["segments"]).replace(" ", ""), "goodmorning.welcometotheofficetoday.")

    def test_video_upload_returns_a_jpeg_frame_and_audio_does_not(self):
        import base64, shutil, tempfile
        if not shutil.which("ffmpeg"):
            self.skipTest("ffmpeg not installed")
        with tempfile.TemporaryDirectory() as d:
            mp4 = Path(d) / "clip.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=10:duration=3",
                            "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-shortest", "-pix_fmt", "yuv420p", str(mp4)], check=True)
            client = make_client()
            video = client.post("/media/transcribe", params={"suffix": ".mp4"}, content=mp4.read_bytes())
            self.assertEqual(video.status_code, 200)
            self.assertEqual(base64.b64decode(video.json()["thumbnail"])[:3], b"\xff\xd8\xff")
            wav = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-f", "wav", "-"],
                                 capture_output=True, check=True).stdout
            self.assertNotIn("thumbnail", client.post("/media/transcribe", params={"suffix": ".wav"}, content=wav).json())

    def test_garbage_is_rejected(self):
        self.assertEqual(make_client().post("/media/transcribe", content=b"not audio at all").status_code, 422)

    def test_studio_questions_endpoint(self):
        calls = []
        c = make_client(json.dumps({"questions": [GOOD]}))
        llm = c.app.state.backends.llm
        original = llm.complete

        async def complete(messages, json_schema=None, **kw):
            calls.append(1)
            return json.dumps({"questions": [GOOD]}) if len(calls) == 1 else json.dumps({"answers": [{"i": 0, "answer": "B"}]})
        llm.complete = complete
        r = c.post("/text/studio_questions", json={"topic": "tenses", "count": 1, "level": 2})
        self.assertEqual((r.status_code, len(r.json()["questions"]), r.json()["discarded"]), (200, 1, 0))


if __name__ == "__main__":
    unittest.main()
