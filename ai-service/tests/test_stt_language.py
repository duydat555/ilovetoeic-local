import asyncio
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.mlx_whisper_stt import MlxWhisperSTT  # noqa: E402


class Recorder(MlxWhisperSTT):
    """Real retry logic, fake Whisper: `script` maps the language asked for to the result Whisper would give."""

    def __init__(self, script, restricted="vi"):
        super().__init__(model="unused")
        self.script, self.restricted = script, restricted
        self.runs, self.restricted_calls = [], 0

    def _run(self, audio, language, word_confidence):
        self.runs.append(language)
        return self.script[language]

    def _restricted_language(self, audio):
        self.restricted_calls += 1
        return self.restricted


class LanguageRetryTests(unittest.TestCase):
    def test_a_normal_english_or_vietnamese_result_costs_one_pass(self):
        for lang in ("en", "vi"):
            stt = Recorder({None: {"text": "Hello there", "language": lang}})
            result = stt._transcribe_blocking(b"", None, False)
            self.assertEqual((stt.runs, stt.restricted_calls, result["text"]), ([None], 0, "Hello there"))

    def test_korean_guess_on_a_short_utterance_is_retried_as_english_or_vietnamese(self):
        stt = Recorder({None: {"text": "음", "language": "ko"}, "vi": {"text": "Ừm", "language": "vi"}}, restricted="vi")
        result = stt._transcribe_blocking(b"", None, False)
        self.assertEqual(stt.runs, [None, "vi"])
        self.assertEqual(result["text"], "Ừm")

    def test_chinese_text_under_an_english_label_is_also_retried(self):
        stt = Recorder({None: {"text": "好吧", "language": "en"}, "en": {"text": "Okay.", "language": "en"}}, restricted="en")
        self.assertEqual(stt._transcribe_blocking(b"", None, False)["text"], "Okay.")
        self.assertEqual(stt.runs, [None, "en"])

    def test_an_explicit_language_is_never_second_guessed(self):
        stt = Recorder({"en": {"text": "好吧", "language": "en"}})
        stt._transcribe_blocking(b"", "en", False)
        self.assertEqual((stt.runs, stt.restricted_calls), (["en"], 0))


class FinalGuardTests(unittest.IsolatedAsyncioTestCase):
    async def test_chinese_that_survives_the_retry_comes_back_as_silence_not_text(self):
        stt = MlxWhisperSTT(model="unused")
        stt._transcribe_blocking = lambda audio, language, word_confidence: {"text": " 好吧 ", "language": "zh", "segments": []}
        result = await stt.transcribe(b"\x01\x00" * 16000, 16000, None)
        self.assertEqual(result.text, "")

    async def test_unknown_language_label_falls_back_to_the_text_not_to_the_label(self):
        stt = MlxWhisperSTT(model="unused")
        stt._transcribe_blocking = lambda audio, language, word_confidence: {"text": "Xin chào bạn khỏe không", "language": "ko", "segments": []}
        result = await stt.transcribe(b"\x01\x00" * 16000, 16000, None)
        self.assertEqual(result.language, "vi")


if __name__ == "__main__":
    unittest.main()
