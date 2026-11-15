"""The local-AI dictionary lookup in GeminiTranslationService: off by default, falls back quietly, never persists results."""
import asyncio
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import config  # noqa: E402
from app.services import ai_client  # noqa: E402
from app.services.ai_client import AiTaskError  # noqa: E402
from app.services.gemini_service import GeminiTranslationService  # noqa: E402


class Stub:
    enabled = True

    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result, error, []

    async def post_task(self, task, payload, timeout=60.0):
        self.calls.append((task, payload))
        if self.error:
            raise self.error
        return self.result


def lookup(stub, enabled=True):
    service = GeminiTranslationService.__new__(GeminiTranslationService)   # no Redis/Gemini needed for this method
    with patch.object(config, "AI_LOCAL_TRANSLATE", enabled), patch.object(ai_client, "ai_router", stub):
        return asyncio.run(service._lookup_local_ai("invoice", "en", "vi", "Pay the invoice."))


class LocalLookupTests(unittest.TestCase):
    def test_off_means_no_call(self):
        stub = Stub({"translated_text": "hóa đơn"})
        self.assertIsNone(lookup(stub, enabled=False))
        self.assertEqual(stub.calls, [])

    def test_success_is_shaped_like_a_gemini_result(self):
        stub = Stub({"word_type": "vocabulary", "translated_text": "hóa đơn", "phonetic_us": "/x/", "part_of_speech": "noun"})
        result = lookup(stub)
        self.assertEqual(result["cache_source"], "local_ai")
        self.assertEqual((result["source_text"], result["phonetic"], result["translated_text"]), ("invoice", "/x/", "hóa đơn"))
        self.assertEqual(stub.calls[0][1], {"text": "invoice", "context": "Pay the invoice."})

    def test_errors_and_empty_answers_fall_back(self):
        self.assertIsNone(lookup(Stub(error=AiTaskError(503, "down"))))
        self.assertIsNone(lookup(Stub({"translated_text": ""})))
        self.assertIsNone(lookup(Stub({"nonsense": True})))


if __name__ == "__main__":
    unittest.main()
