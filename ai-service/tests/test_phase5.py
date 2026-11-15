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


if __name__ == "__main__":
    unittest.main()
