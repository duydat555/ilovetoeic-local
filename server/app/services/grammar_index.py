"""Semantic search over the grammar question bank, used by the grammar tutor.

Vectors come from the local embedding model (via ai-service) and are stored in `grammar_embeddings`. The whole matrix
(about 4,300 x 1,024 floats) fits in memory, so a search is one matrix product.
"""
from __future__ import annotations

import asyncio
import html
import re
from typing import Dict, List, Optional, Tuple

import numpy as np

from app.db import db
from app.services import learning
from app.services.ai_client import ai_router

BATCH = 24
MODEL = "bge-m3"
_matrix: Optional[np.ndarray] = None
_ids: List[str] = []
state: Dict[str, object] = {"running": False, "done": 0, "total": 0, "error": None}


def plain(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text or ""))).strip()


def passage_text(row: dict) -> str:
    """What is embedded and later shown to the model: the question, its answer and the Vietnamese explanation."""
    options = {k: plain(row.get(f"option_{k.lower()}")) for k in "ABCD"}
    answer = str(row.get("correct_answer") or "").strip().upper()[:1]
    parts = [plain(row.get("question_text"))]
    if answer in options and options[answer]:
        parts.append(f"Đáp án: {options[answer]}")
    explanation = plain(row.get("explanation_vi")) or plain(row.get("explanation_en"))
    if explanation:
        parts.append(explanation)
    return " ".join(p for p in parts if p)[:900]


def invalidate() -> None:
    global _matrix, _ids
    _matrix, _ids = None, []


def _load() -> Tuple[Optional[np.ndarray], List[str]]:
    global _matrix, _ids
    if _matrix is None:
        rows = db.fetch_all("SELECT question_id, vector FROM grammar_embeddings WHERE model = ?", (MODEL,), use_cache=False)
        if rows:
            _ids = [r["question_id"] for r in rows]
            _matrix = np.array([learning.normalise(learning.unpack(bytes(r["vector"]))) for r in rows], dtype=np.float32)
    return _matrix, _ids


def rank(matrix: np.ndarray, ids: List[str], query: List[float], k: int = 5, min_score: float = 0.35) -> List[Tuple[str, float]]:
    """Top-k ids by cosine similarity; weak matches are dropped so the tutor can say 'I found nothing'."""
    q = np.array(learning.normalise(query), dtype=np.float32)
    scores = matrix @ q
    order = np.argsort(-scores)[:k]
    return [(ids[i], float(scores[i])) for i in order if scores[i] >= min_score]


async def search(question: str, k: int = 5) -> List[dict]:
    matrix, ids = await asyncio.to_thread(_load)
    if matrix is None:
        return []
    vector = (await ai_router.request("/embed", json={"texts": [question[:500]]}, timeout=30.0))["vectors"][0]
    hits = rank(matrix, ids, vector, k)
    if not hits:
        return []
    marks = ",".join("?" for _ in hits)
    rows = {r["id"]: r for r in db.fetch_all(f"SELECT * FROM grammar_questions WHERE id IN ({marks})", tuple(h[0] for h in hits), use_cache=False)}
    return [{"id": qid, "score": round(score, 3), "text": passage_text(rows[qid])} for qid, score in hits if qid in rows]


def coverage() -> Dict[str, int]:
    total = db.fetch_one("SELECT COUNT(*) AS n FROM grammar_questions WHERE COALESCE(explanation_vi, explanation_en, '') <> ''", use_cache=False)["n"]
    done = db.fetch_one("SELECT COUNT(*) AS n FROM grammar_embeddings WHERE model = ?", (MODEL,), use_cache=False)["n"]
    return {"total": int(total), "indexed": int(done)}


async def build() -> None:
    """Embed every question that is new or changed. Safe to re-run; only missing work is done."""
    if state["running"]:
        return
    state.update(running=True, done=0, total=0, error=None)
    try:
        rows = await asyncio.to_thread(lambda: db.fetch_all(
            "SELECT g.*, e.text_hash AS old_hash FROM grammar_questions g "
            "LEFT JOIN grammar_embeddings e ON e.question_id = g.id AND e.model = ? "
            "WHERE COALESCE(g.explanation_vi, g.explanation_en, '') <> ''", (MODEL,), use_cache=False))
        todo = []
        for row in rows:
            text = passage_text(row)
            if text and learning.text_hash(text) != row["old_hash"]:
                todo.append((row["id"], text))
        state["total"] = len(todo)
        for start in range(0, len(todo), BATCH):
            chunk = todo[start:start + BATCH]
            vectors = (await ai_router.request("/embed", json={"texts": [t for _, t in chunk]}, timeout=120.0))["vectors"]
            for (qid, text), vector in zip(chunk, vectors):
                await asyncio.to_thread(
                    db.execute,
                    "INSERT INTO grammar_embeddings (question_id, text_hash, model, vector) VALUES (?, ?, ?, ?) "
                    "ON DUPLICATE KEY UPDATE text_hash = VALUES(text_hash), model = VALUES(model), vector = VALUES(vector)",
                    (qid, learning.text_hash(text), MODEL, learning.pack(vector)), invalidate_cache=False)
            state["done"] = start + len(chunk)
        invalidate()
    except Exception as exc:  # reported through the status endpoint
        state["error"] = getattr(exc, "message", None) or f"{type(exc).__name__}"
    finally:
        state["running"] = False
