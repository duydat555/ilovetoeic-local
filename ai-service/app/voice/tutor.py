"""Grammar tutor for Voice Mode: when the learner asks a grammar question, fetch matching explanations from the
website's question bank and hand them to the voice model as reference. The model then answers out loud in its own words.

The lookup is skipped for ordinary conversation, so it never adds delay to a normal turn, and it fails silently.
"""
from __future__ import annotations

import re
from typing import Optional

import httpx

_GRAMMAR = re.compile(
    r"ngữ pháp|grammar|\bthì\b|tense|giới từ|preposition|mệnh đề|clause|mạo từ|\barticle\b|khác nhau|khác gì|difference between|"
    r"\bvs\b|versus|when (do|should|can) i use|khi nào (dùng|thì dùng)|dùng .{1,30} hay|cách dùng|how to use|"
    r"tại sao .{1,40} (đúng|sai)|why is .{1,40} (correct|wrong)|passive|bị động|conditional|câu điều kiện|"
    r"relative clause|mệnh đề quan hệ|gerund|infinitive|danh động từ", re.I)


def looks_like_grammar_question(text: str) -> bool:
    return bool(text and _GRAMMAR.search(text))


class GrammarTutor:
    def __init__(self, backend_url: str, token: str = "", client: Optional[httpx.AsyncClient] = None, timeout: float = 2.5):
        self.url = backend_url.rstrip("/") + "/api/v1/ai/grammar-tutor/search"
        self.token = token
        self.timeout = timeout
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=1.0))

    async def lookup(self, question: str) -> str:
        """Reference text for the model, or '' when there is nothing useful (or the website is unreachable)."""
        if not looks_like_grammar_question(question):
            return ""
        try:
            resp = await self._client.post(self.url, json={"question": question[:300]}, headers={"X-AI-Token": self.token})
            resp.raise_for_status()
            passages = [p.get("text", "") for p in resp.json().get("passages", []) if p.get("text")]
        except (httpx.HTTPError, ValueError):
            return ""
        if not passages:
            return ""
        notes = "\n".join(f"- {p[:400]}" for p in passages[:3])
        return ("[Reference from our TOEIC grammar bank. Use it only if it really answers the question, explain it in your own "
                "short spoken words, and do not read it out verbatim.]\n" + notes)
