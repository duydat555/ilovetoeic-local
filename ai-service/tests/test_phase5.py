import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.backends.fake import FakeLLM  # noqa: E402
from app.text.tasks import TaskError, run_task  # noqa: E402
from tests.test_text_tasks import client  # noqa: E402


class Reply(FakeLLM):
    def __init__(self, payload):
        super().__init__("x")
        self.payload = payload

    async def complete(self, messages, json_schema=None, **options):
        return json.dumps(self.payload)


def run(task, data, payload):
    return asyncio.run(run_task(Reply(payload), task, data))


QS = [{"i": 0, "question": "She ___ here since 2020.", "options": {"A": "works", "B": "has worked"}, "correct": "B"},
      {"i": 1, "question": "Please ___ the form.", "options": {"A": "fill", "B": "filling"}, "correct": "A"}]
CARD = {"point": "Hiện tại hoàn thành", "rule": "Since + mốc thời gian.", "example_en": "He has lived here since 2019.", "example_vi": "Anh ấy sống ở đây từ 2019."}


class FlashcardTests(unittest.TestCase):
    def test_keeps_only_complete_cards_for_known_questions_once(self):
        out = run("flashcards", {"questions": QS}, {"cards": [
            {"i": 0, **CARD}, {"i": 0, **CARD},                       # duplicate
            {"i": 7, **CARD},                                         # unknown question
            {"i": 1, **{**CARD, "example_en": ""}}]})                 # incomplete
        self.assertEqual([c["i"] for c in out["cards"]], [0])

    def test_english_cards_are_dropped_and_asked_again(self):
        english = {"i": 0, "point": "Giới từ", "rule": "Use of after knowledge.", "example_en": "She has knowledge of it.", "example_vi": "Cô ấy hiểu biết về nó."}
        replies = iter([{"cards": [english]}, {"cards": [{"i": 0, **CARD}]}])

        class Seq(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                return json.dumps(next(replies))
        out = asyncio.run(run_task(Seq("x"), "flashcards", {"questions": QS[:1]}))
        self.assertEqual([c["point"] for c in out["cards"]], ["Hiện tại hoàn thành"])

    def test_needs_questions(self):
        with self.assertRaises(TaskError):
            run("flashcards", {"questions": []}, {"cards": []})


class ModerateTests(unittest.TestCase):
    def test_ok_has_no_category_or_reason(self):
        out = run("moderate", {"text": "Mọi người ôn Part 5 sao?"}, {"verdict": "ok", "category": "insult", "reason": "x"})
        self.assertEqual(out, {"verdict": "ok", "category": "none", "reason": ""})

    def test_block_keeps_reason(self):
        out = run("moderate", {"text": "…"}, {"verdict": "block", "category": "insult", "reason": "Lời lẽ xúc phạm."})
        self.assertEqual(out["verdict"], "block")
        self.assertEqual(out["reason"], "Lời lẽ xúc phạm.")

    def test_unknown_verdict_fails_open(self):
        self.assertEqual(run("moderate", {"text": "hi"}, {"verdict": "maybe", "category": "none", "reason": ""})["verdict"], "ok")


class GrammarAnswerTests(unittest.TestCase):
    P = [{"text": "since + mốc"}, {"text": "for + khoảng"}]

    def test_sources_are_limited_to_given_passages(self):
        out = run("grammar_answer", {"question": "since vs for", "passages": self.P}, {"found": True, "answer": "Dùng since…", "sources": [2, 9, 1, 1]})
        self.assertEqual(out["sources"], [1, 2])
        self.assertTrue(out["found"])

    def test_no_citation_means_not_found(self):
        out = run("grammar_answer", {"question": "q", "passages": self.P}, {"found": True, "answer": "…", "sources": []})
        self.assertFalse(out["found"])


class EmbedEndpointTests(unittest.TestCase):
    def test_embed_returns_vectors_and_validates(self):
        c, _ = client("{}")
        r = c.post("/embed", json={"texts": ["since 2020", "for two years"]})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["vectors"]), 2)
        self.assertEqual(c.post("/embed", json={"texts": []}).status_code, 400)
        self.assertEqual(c.post("/embed", json={"texts": ["a"] * 65}).status_code, 400)

    def test_embed_needs_token(self):
        c, _ = client("{}", token="secret")
        self.assertEqual(c.post("/embed", json={"texts": ["a"]}).status_code, 401)
        self.assertEqual(c.post("/embed", json={"texts": ["a"]}, headers={"X-AI-Token": "secret"}).status_code, 200)


class VoiceTutorTests(unittest.TestCase):
    def test_only_grammar_questions_trigger_a_lookup(self):
        from app.voice.tutor import looks_like_grammar_question as g
        for yes in ("Khác nhau giữa since và for là gì?", "When should I use the present perfect?", "giải thích thì hiện tại hoàn thành"):
            self.assertTrue(g(yes), yes)
        for no in ("Hello, how are you today?", "Hôm nay mình hơi mệt", "Can you talk about your weekend?", ""):
            self.assertFalse(g(no), no)

    def test_lookup_formats_reference_and_fails_silently(self):
        import httpx
        from app.voice.tutor import GrammarTutor

        def ok(request):
            self.assertEqual(request.headers["x-ai-token"], "t")
            return httpx.Response(200, json={"passages": [{"id": "1", "text": "since + mốc thời gian"}]})
        tutor = GrammarTutor("http://x", "t", client=httpx.AsyncClient(transport=httpx.MockTransport(ok)))
        out = asyncio.run(tutor.lookup("khác nhau giữa since và for?"))
        self.assertIn("since + mốc thời gian", out)
        self.assertEqual(asyncio.run(tutor.lookup("Hello there")), "")          # not a grammar question: no request at all
        down = GrammarTutor("http://x", "t", client=httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(500))))
        self.assertEqual(asyncio.run(down.lookup("khác nhau giữa since và for?")), "")

    def test_session_adds_reference_to_the_turn(self):
        from app.voice.session import VoiceSession
        from app.backends.fake import FakeSTT, FakeTTS, ScriptedVAD

        class T:
            async def lookup(self, text):
                return "[Reference] since + mốc"
        llm = FakeLLM("Sure thing.")
        sent = []

        async def send_json(m): sent.append(m)

        async def send_bytes(b): pass
        session = VoiceSession(llm, FakeSTT("x"), FakeTTS(), ScriptedVAD(), send_json, send_bytes, tutor=T())

        async def go():
            await session.handle_json({"type": "start", "settings": {"mode": "assistant"}})
            await session.handle_json({"type": "text", "text": "khác nhau giữa since và for?"})
            await session._turn_task
        asyncio.run(go())
        last_user = [m for m in llm.calls[-1] if m["role"] == "user"][-1]["content"]
        self.assertIn("[Reference] since + mốc", last_user)


class RobustJsonTests(unittest.TestCase):
    def test_extract_json_strips_fences_and_stray_text(self):
        from app.text.tasks import extract_json
        self.assertEqual(extract_json('```json\n{"a": 1}\n```'), '{"a": 1}')
        self.assertEqual(extract_json('. {"a": {"b": 2}} trailing'), '{"a": {"b": 2}}')
        self.assertEqual(extract_json("no json here"), "no json here")

    def test_fenced_output_is_still_parsed(self):
        class Fenced(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                return '```json\n{"verdict": "ok", "category": "none", "reason": ""}\n```'
        self.assertEqual(asyncio.run(run_task(Fenced("x"), "moderate", {"text": "hello there"}))["verdict"], "ok")

    def test_truncated_output_is_retried_once_and_every_call_is_capped(self):
        calls = []
        replies = iter(['{"verdict": "blo', '{"verdict": "block", "category": "insult", "reason": "Xúc phạm."}'])

        class Cut(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                calls.append(options)
                return next(replies)
        out = asyncio.run(run_task(Cut("x"), "moderate", {"text": "hello there"}))
        self.assertEqual(out["verdict"], "block")
        self.assertEqual(len(calls), 2)
        self.assertTrue(all(c["num_predict"] == 200 for c in calls))

    def test_truncated_json_is_repaired_keeping_complete_items(self):
        from app.text.tasks import repair_truncated_json, extract_json
        cut = '{"title": "T", "sessions": [{"a": 1}, {"a": 2}, {"a": 3, "note": "unfinis'
        self.assertEqual(json.loads(repair_truncated_json(cut)), {"title": "T", "sessions": [{"a": 1}, {"a": 2}]})
        self.assertEqual(json.loads(extract_json('{"cards": [{"i": 0, "point": "x", "rule"')), {"cards": []})
        self.assertEqual(json.loads(extract_json('{"a": {"b": [1, 2]}} ')), {"a": {"b": [1, 2]}})
        self.assertEqual(repair_truncated_json("{"), "{")

    def test_repaired_questions_keep_only_whole_items(self):
        class Cut(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                good = {"question": "A ___ b.", "a": "x", "b": "y", "c": "z", "d": "w", "answer": "A", "explanation_vi": "Vì sao."}
                return json.dumps({"questions": [good, good]})[:-1] + ', {"question": "half'
        out = asyncio.run(run_task(Cut("x"), "studio_questions", {"topic": "office", "count": 3}))
        self.assertEqual(len(out["questions"]), 2)   # the two whole items survive, the half-written third is gone
        self.assertTrue(all(q["answer"] == "A" for q in out["questions"]))

    def test_still_broken_after_retry_raises(self):
        class Broken(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                return "{"
        with self.assertRaises(TaskError):
            asyncio.run(run_task(Broken("x"), "moderate", {"text": "hello there"}))

    def test_question_budget_follows_the_requested_count_and_extra_questions_are_dropped(self):
        from app.text.tasks import task_options
        self.assertEqual(task_options("studio_questions", {"count": 3})["num_predict"], 1300)
        self.assertEqual(task_options("studio_questions", {"count": 99})["num_predict"], 2200)
        good = {"question": "A ___ b.", "a": "x", "b": "y", "c": "z", "d": "w", "answer": "A", "explanation_vi": "Vì sao."}

        class Many(FakeLLM):
            async def complete(self, messages, json_schema=None, **options):
                return json.dumps({"questions": [{**good, "question": f"Q{n} ___"} for n in range(17)]})
        out = asyncio.run(run_task(Many("x"), "studio_questions", {"topic": "office", "count": 3}))
        self.assertEqual(len(out["questions"]), 3)

    def test_plan_tasks_keep_long_budgets(self):
        from app.text.tasks import task_options
        self.assertEqual(task_options("study_plan")["timeout"], 420)
        self.assertEqual(task_options("explain")["num_predict"], 1800)


if __name__ == "__main__":
    unittest.main()
