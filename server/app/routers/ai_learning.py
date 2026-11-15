"""Phase 5 learning features on the local AI: personal flashcards, grammar tutor, adaptive practice recommendations.

Flashcards are made from the learner's own wrong Part 5 answers (the only part whose question is complete on its own) and scheduled with spaced repetition. The grammar tutor
answers from our own question bank (semantic search + a local LLM) and always cites the questions it used.
"""
from __future__ import annotations

import asyncio
import secrets
import uuid
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app import config
from app.db import db
from app.routers.ai_text import _allowed, _plain
from app.routers.features import require_admin
from app.security import get_current_user
from app.services import grammar_index, learning
from app.services.ai_client import AiTaskError, ai_router

router = APIRouter(prefix="/api/v1/ai", tags=["Local AI learning"])

CARD_BATCH = 6
_spawned: set = set()
_PENDING_SQL = (
    "FROM user_wrong_questions w JOIN questions q ON q.id = w.question_id "
    "LEFT JOIN ai_flashcards f ON f.user_id = w.user_id AND f.question_id = w.question_id "
    "WHERE w.user_id = ? AND f.id IS NULL AND q.part = 5 AND COALESCE(q.question_text, '') <> ''"
)


def _present_card(row: dict, question: Optional[dict] = None) -> dict:
    out = {"id": row["id"], "point": row["point"], "rule": row["rule_vi"], "exampleEn": row["example_en"], "exampleVi": row["example_vi"],
           "reps": int(row["reps"]), "lapses": int(row["lapses"]), "intervalDays": int(row["interval_days"]),
           "dueAt": row["due_at"].isoformat() if hasattr(row["due_at"], "isoformat") else str(row["due_at"])}
    if question:
        out["question"] = question
    return out


def _question_for_card(row: dict) -> dict:
    options = {k: _plain(row.get(f"option_{k.lower()}")) for k in "ABCD"}
    return {"text": _plain(row.get("question_text")), "options": {k: v for k, v in options.items() if v},
            "correct": str(row.get("correct_answer") or "").strip().upper()[:1]}


# ----------------------------------------------------------------------------- flashcards
class GenerateCards(BaseModel):
    limit: int = Field(default=CARD_BATCH, ge=1, le=CARD_BATCH)


@router.post("/flashcards/generate")
async def generate_flashcards(req: GenerateCards, user=Depends(get_current_user)):
    """Turn the learner's wrong answers that have no card yet into flashcards."""
    _allowed(user)
    rows = db.fetch_all(f"SELECT q.* {_PENDING_SQL} ORDER BY w.last_wrong_at DESC LIMIT ?", (user["id"], req.limit), use_cache=False)
    if not rows:
        return {"created": 0, "remaining": 0}
    payload = [{"i": n, "question": _plain(r["question_text"]), "correct": str(r["correct_answer"] or "").strip().upper()[:1],
                "explanation": _plain(r.get("explanation_vi")),
                "options": {k: _plain(r.get(f"option_{k.lower()}")) for k in "ABCD"}} for n, r in enumerate(rows)]
    try:
        result = await ai_router.post_task("flashcards", {"questions": payload}, timeout=120.0)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)
    count = lambda: int(db.fetch_one("SELECT COUNT(*) AS n FROM ai_flashcards WHERE user_id = ?", (user["id"],), use_cache=False)["n"])  # noqa: E731
    before = count()
    for card in result.get("cards", []):
        row = rows[card["i"]]
        db.execute(
            "INSERT IGNORE INTO ai_flashcards (id, user_id, question_id, point, rule_vi, example_en, example_vi) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), user["id"], row["id"], card["point"][:255], card["rule"], card["example_en"], card["example_vi"]),
            invalidate_cache=False)
    created = count() - before
    pending = db.fetch_one(f"SELECT COUNT(*) AS n {_PENDING_SQL}", (user["id"],), use_cache=False)
    return {"created": created, "remaining": int(pending["n"])}


@router.get("/flashcards/summary")
def flashcard_summary(user=Depends(get_current_user)):
    stats = db.fetch_one("SELECT COUNT(*) AS total, COALESCE(SUM(due_at <= NOW()), 0) AS due FROM ai_flashcards WHERE user_id = ?",
                         (user["id"],), use_cache=False)
    pending = db.fetch_one(f"SELECT COUNT(*) AS n {_PENDING_SQL}", (user["id"],), use_cache=False)
    return {"total": int(stats["total"]), "due": int(stats["due"]), "available": int(pending["n"])}


@router.get("/flashcards/due")
def due_flashcards(limit: int = Query(default=10, ge=1, le=30), user=Depends(get_current_user)):
    rows = db.fetch_all("SELECT f.*, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_answer "
                        "FROM ai_flashcards f JOIN questions q ON q.id = f.question_id "
                        "WHERE f.user_id = ? AND f.due_at <= NOW() ORDER BY f.due_at ASC LIMIT ?", (user["id"], limit), use_cache=False)
    return {"cards": [_present_card(r, _question_for_card(r)) for r in rows]}


class Review(BaseModel):
    grade: Literal["again", "hard", "good", "easy"]


@router.post("/flashcards/{card_id}/review")
def review_flashcard(card_id: str, req: Review, user=Depends(get_current_user)):
    row = db.fetch_one("SELECT * FROM ai_flashcards WHERE id = ? AND user_id = ?", (card_id, user["id"]), use_cache=False)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy thẻ.")
    nxt = learning.schedule(float(row["ease"]), int(row["interval_days"]), int(row["reps"]), int(row["lapses"]), req.grade)
    db.execute("UPDATE ai_flashcards SET ease = ?, interval_days = ?, reps = ?, lapses = ?, "
               "due_at = DATE_ADD(NOW(), INTERVAL ? MINUTE), last_reviewed_at = NOW() WHERE id = ?",
               (nxt["ease"], nxt["interval_days"], nxt["reps"], nxt["lapses"], int(nxt["due_minutes"]), card_id), invalidate_cache=False)
    return {"intervalDays": nxt["interval_days"], "dueInMinutes": int(nxt["due_minutes"])}


# ----------------------------------------------------------------------------- grammar tutor
class AskRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)


async def ask_tutor(question: str) -> Dict[str, object]:
    """Retrieve, then answer from the retrieved passages only. Shared by the website and the voice tool."""
    try:
        passages = await grammar_index.search(question)
        if not passages:
            return {"found": False, "answer": "Mình chưa tìm thấy nội dung phù hợp trong kho ngữ pháp để trả lời câu này.", "sources": []}
        result = await ai_router.post_task("grammar_answer", {"question": question, "passages": passages}, timeout=90.0)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)
    used = [passages[n - 1] for n in result.get("sources", []) if 1 <= n <= len(passages)]
    return {"found": result["found"], "answer": result["answer"],
            "sources": [{"id": p["id"], "text": p["text"][:300]} for p in used]}


@router.post("/grammar-tutor/ask")
async def grammar_tutor_ask(req: AskRequest, user=Depends(get_current_user)):
    _allowed(user)
    return await ask_tutor(req.question.strip())


@router.post("/grammar-tutor/search")
async def grammar_tutor_search(req: AskRequest, x_ai_token: Optional[str] = Header(default=None)):
    """For ai-service only (Voice Mode): the best matching explanations, with no LLM call. Needs the shared service token."""
    expected = config.AI_SERVICE_TOKEN
    if not expected or not x_ai_token or not secrets.compare_digest(x_ai_token, expected):
        raise HTTPException(status_code=401, detail="Không có quyền.")
    try:
        passages = await grammar_index.search(req.question.strip(), k=3)
    except AiTaskError:
        passages = []
    return {"passages": [{"id": p["id"], "text": p["text"]} for p in passages if p["score"] >= 0.45]}


@router.get("/grammar-tutor/status")
def grammar_tutor_status(user=Depends(require_admin)):
    return {**grammar_index.coverage(), **{k: grammar_index.state[k] for k in ("running", "done", "total", "error")}}


@router.post("/grammar-tutor/index")
async def grammar_tutor_index(user=Depends(require_admin)):
    """Embed the question bank (a few minutes the first time). Runs in the background; poll /status."""
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")
    if not grammar_index.state["running"]:
        task = asyncio.create_task(grammar_index.build())
        _spawned.add(task)
        task.add_done_callback(_spawned.discard)
    return {"started": True}


# ----------------------------------------------------------------------------- adaptive recommendations
@router.get("/recommendations")
def recommendations(user=Depends(get_current_user)):
    """Which part and level to practise next, from a knowledge-tracing estimate over the learner's own answers."""
    rows = db.fetch_all(
        "SELECT a.part, COALESCE(q.difficulty_level, 1) AS level, a.is_correct FROM user_question_activity a "
        "LEFT JOIN questions q ON q.id = a.question_id WHERE a.user_id = ? ORDER BY a.answered_at ASC LIMIT 5000",
        (user["id"],), use_cache=False)
    history: Dict[tuple, List[bool]] = {}
    for r in rows:
        history.setdefault((int(r["part"]), max(1, min(5, int(r["level"])))), []).append(bool(r["is_correct"]))
    items = learning.recommend(history)
    return {"items": items, "focus": learning.pick_focus(items), "answered": len(rows)}


@router.get("/moderation/log")
def moderation_log(limit: int = Query(default=50, ge=1, le=200), user=Depends(require_admin)):
    rows = db.fetch_all("SELECT l.id, l.content, l.verdict, l.category, l.reason, l.created_at, u.full_name AS user_name "
                        "FROM chat_moderation_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.created_at DESC LIMIT ?",
                        (limit,), use_cache=False)
    return {"items": [{**r, "created_at": r["created_at"].isoformat()} for r in rows]}
