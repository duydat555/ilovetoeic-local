import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.backends.factory import Backends  # noqa: E402
from app.backends.fake import FakeLLM, FakeSTT, FakeTTS, ScriptedVAD  # noqa: E402
from app.main import create_app  # noqa: E402
from app.settings import load_settings  # noqa: E402
from app.text.tasks import TaskError, build_messages, parse_result  # noqa: E402


def client(reply: str, token: str = ""):
    settings = load_settings("win-lite")
    settings.token = token
    llm = FakeLLM("x")
    llm.complete_reply = reply

    async def complete(messages, json_schema=None, **options):
        llm.last = (messages, json_schema)
        return reply
    llm.complete = complete
    test_client = TestClient(create_app(settings, Backends(llm, FakeSTT("x"), FakeTTS(), ScriptedVAD)))
    test_client.__enter__()   # runs the lifespan so app.state.backends exists
    return test_client, llm


class TaskUnitTests(unittest.TestCase):
    def test_translate_requires_text(self):
        with self.assertRaises(TaskError):
            build_messages("translate", {"text": "  "})

    def test_explain_prompt_names_wrong_choice(self):
        msgs = build_messages("explain", {"question": "She ___ here.", "options": {"A": "work", "B": "works"},
                                          "correct": "b", "selected": "A", "part": 5})
        self.assertIn("Correct answer: B", msgs[1]["content"])
        self.assertIn("chose A", msgs[1]["content"])

    def test_cjk_is_removed_and_required_field_enforced(self):
        out = parse_result("translate", json.dumps({"translation": "Xin chào 你好", "note": "", "extra": 1}))
        self.assertEqual(out, {"translation": "Xin chào", "note": ""})
        with self.assertRaises(TaskError):
            parse_result("translate", json.dumps({"translation": "你好"}))
        with self.assertRaises(TaskError):
            parse_result("translate", "not json")


class WordTaskTests(unittest.TestCase):
    def test_word_prompt_and_cleaning(self):
        msgs = build_messages("word", {"text": "invoice", "context": "Please pay the invoice."})
        self.assertIn('"invoice"', msgs[1]["content"])
        self.assertIn("Please pay the invoice.", msgs[1]["content"])
        out = parse_result("word", json.dumps({
            "word_type": "vocabulary", "translated_text": "hóa đơn 发票",
            "examples": [{"en": "Pay it.", "vi": "Hãy trả. 你好"}], "bogus": 1}))
        self.assertEqual(out["translated_text"], "hóa đơn")
        self.assertEqual(out["examples"][0]["vi"], "Hãy trả.")
        self.assertNotIn("bogus", out)


class WordEndpointTests(unittest.TestCase):
    def test_names_and_junk_get_no_examples(self):
        reply = json.dumps({"word_type": "proper_noun", "translated_text": "Tên riêng: Wilson", "part_of_speech": "proper noun",
                            "examples": [{"en": "Wilson is a brand.", "vi": "x"}], "synonyms": ["Brand"]})
        c, _ = client(reply)
        body = c.post("/text/word", json={"text": "Wilson"}).json()
        self.assertEqual((body["examples"], body["synonyms"]), ([], []))


class GradeTaskTests(unittest.TestCase):
    def test_writing_prompt_needs_task_and_answer(self):
        with self.assertRaises(TaskError):
            build_messages("grade_writing", {"prompt": "Write an email", "answer": ""})
        msgs = build_messages("grade_writing", {"prompt": "Write an email", "answer": "Dear Sir, hello.", "kind": "email"})
        self.assertIn("Dear Sir, hello.", msgs[1]["content"])

    def test_speaking_prompt_reports_pace(self):
        msgs = build_messages("grade_speaking", {"prompt": "Describe your job", "answer": "I work in sales " * 10, "seconds": 20})
        self.assertIn("40 words, pace: 120 words per minute", msgs[1]["content"])

    def test_scores_are_clamped_and_zero_is_a_valid_answer(self):
        from app.text.tasks import run_task

        class LLM:
            async def complete(self, messages, json_schema=None, **kw):
                return json.dumps({"content": 6, "grammar": "4", "vocabulary": -2, "organization": 0, "summary": "Ổn.",
                                   "corrections": [{"original": "a", "better": "a"}, {"original": "he go", "better": "he goes"}]})
        out = asyncio.run(run_task(LLM(), "grade_writing", {"prompt": "p", "answer": "Yesterday he go home."}))
        self.assertEqual((out["content"], out["grammar"], out["vocabulary"], out["organization"]), (5, 4, 0, 0))
        self.assertEqual(out["corrections"], [{"original": "he go", "better": "he goes"}])


class RetryTests(unittest.TestCase):
    def test_retries_once_when_grammar_is_low_but_no_corrections(self):
        from app.text.tasks import run_task
        empty = {"content": 2, "grammar": 2, "vocabulary": 3, "fluency": 2, "summary": "Ngắn.", "corrections": []}
        full = {**empty, "corrections": [{"original": "I working", "better": "I work"}]}

        class LLM:
            calls = 0

            async def complete(self, messages, json_schema=None, **kw):
                LLM.calls += 1
                return json.dumps(empty if LLM.calls == 1 else full)
        out = asyncio.run(run_task(LLM(), "grade_speaking", {"prompt": "p", "answer": "I working here."}))
        self.assertEqual((LLM.calls, len(out["corrections"])), (2, 1))

    def test_no_retry_when_grammar_is_good(self):
        from app.text.tasks import run_task
        good = {"content": 5, "grammar": 5, "vocabulary": 5, "fluency": 5, "summary": "Tốt.", "corrections": []}

        class LLM:
            calls = 0

            async def complete(self, messages, json_schema=None, **kw):
                LLM.calls += 1
                return json.dumps(good)
        asyncio.run(run_task(LLM(), "grade_speaking", {"prompt": "p", "answer": "All good."}))
        self.assertEqual(LLM.calls, 1)


class RealCorrectionsTests(unittest.TestCase):
    def test_invented_quotes_and_no_ops_are_dropped(self):
        from app.text.tasks import real_corrections
        items = [{"original": "he go", "better": "he goes"}, {"original": "she run", "better": "she runs"},
                 {"original": "Hello", "better": "hello"}, {"original": "", "better": "x"}, "junk"]
        self.assertEqual(real_corrections(items, "Yesterday HE  go home. Hello"), [{"original": "he go", "better": "he goes"}])


class CorrectOptionFilterTests(unittest.TestCase):
    def test_correct_option_is_never_listed_as_wrong(self):
        from app.text.tasks import drop_correct_option
        out = drop_correct_option({"why_wrong": ["A: không đúng", "B: đúng rồi", "b. lặp", "C: sai"]}, "b")
        self.assertEqual(out["why_wrong"], ["A: không đúng", "C: sai"])

    def test_prompt_includes_text_of_correct_option(self):
        msgs = build_messages("explain", {"question": "q", "options": {"A": "work", "B": "works"}, "correct": "B"})
        self.assertIn("Correct answer: B. works", msgs[1]["content"])


class TaskEndpointTests(unittest.TestCase):
    def test_translate_ok(self):
        c, llm = client(json.dumps({"translation": "hóa đơn", "note": ""}))
        r = c.post("/text/translate", json={"text": "invoice"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["translation"], "hóa đơn")
        self.assertIsNotNone(llm.last[1])

    def test_bad_inputs(self):
        c, _ = client("{}")
        self.assertEqual(c.post("/text/nope", json={}).status_code, 404)
        self.assertEqual(c.post("/text/translate", json={"text": ""}).status_code, 422)
        self.assertEqual(c.post("/text/translate", content="[1]").status_code, 400)
        self.assertEqual(c.post("/text/review", json={"stats": {"a": 1}}).status_code, 422)  # model gave no summary

    def test_token_required(self):
        c, _ = client(json.dumps({"translation": "a"}), token="secret")
        self.assertEqual(c.post("/text/translate", json={"text": "a"}).status_code, 401)
        self.assertEqual(c.post("/text/translate", json={"text": "a"}, headers={"X-AI-Token": "secret"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
