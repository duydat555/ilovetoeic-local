import asyncio
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.text.tasks import SCHEMAS, TASK_OPTIONS, TaskError, build_messages, run_task  # noqa: E402

SENTENCE = "The manager decided to postpone the meeting until further notice."


class ScriptedLLM:
    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []

    async def complete(self, messages, json_schema=None, **options):
        self.calls.append((messages, json_schema, options))
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        return json.dumps(reply) if not isinstance(reply, str) else reply


def item(term, meaning="trì hoãn", **extra):
    return {"term": term, "ipa": "", "pos": "verb", "meaning_vi": meaning, "kind": "word", **extra}


def run(data, *replies):
    llm = ScriptedLLM(*replies)
    return asyncio.run(run_task(llm, "sentence_vocab", data)), llm


class SentenceVocabTests(unittest.TestCase):
    def test_returns_items_and_uses_options(self):
        out, llm = run({"text": SENTENCE, "level": "TOEIC 600"},
                       {"items": [item("postpone"), item("until further notice", "cho đến khi có thông báo mới", kind="phrase")]})
        self.assertEqual([i["term"] for i in out["items"]], ["postpone", "until further notice"])
        self.assertEqual(out["items"][1]["kind"], "phrase")
        self.assertEqual(llm.calls[0][2]["num_predict"], 400)
        self.assertIn("TOEIC 600", llm.calls[0][0][1]["content"])
        self.assertIn("sentence_vocab", TASK_OPTIONS)
        self.assertIn("items", SCHEMAS["sentence_vocab"]["properties"])

    def test_terms_not_in_the_sentence_are_dropped_case_insensitively(self):
        out, _ = run({"text": SENTENCE}, {"items": [item("POSTPONE"), item("cancel"), item("further  notice"), item("meet")]})
        self.assertEqual([i["term"] for i in out["items"]], ["POSTPONE", "further  notice"])

    def test_dedupe_max_three_and_cjk_removed(self):
        many = [item("manager"), item("Manager"), item("decided"), item("postpone"), item("meeting"),
                item("notice", "thông báo 通知")]
        out, _ = run({"text": SENTENCE}, {"items": many})
        self.assertEqual([i["term"] for i in out["items"]], ["manager", "decided", "postpone"])
        out, _ = run({"text": SENTENCE}, {"items": [item("notice", "thông báo 通知")]})
        self.assertEqual(out["items"][0]["meaning_vi"], "thông báo")

    def test_item_without_meaning_is_dropped_and_all_bad_retries_then_fails(self):
        with self.assertRaises(TaskError):
            run({"text": SENTENCE}, {"items": [item("postpone", ""), item("zebra")]})

    def test_second_attempt_can_succeed(self):
        out, llm = run({"text": SENTENCE}, {"items": [item("zebra")]}, {"items": [item("postpone")]})
        self.assertEqual(len(llm.calls), 2)
        self.assertEqual(out["items"][0]["term"], "postpone")

    def test_text_required(self):
        with self.assertRaises(TaskError):
            build_messages("sentence_vocab", {"text": " "})


if __name__ == "__main__":
    unittest.main()
