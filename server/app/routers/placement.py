"""Placement quiz for new learners (cold start): which Level of Practice-by-Level should they start from?

Stateless staircase: start at Level 3, a right answer moves up one Level, a wrong one moves down one, 8 questions.
The client sends the questions answered so far; the server re-checks every answer against the database, so
the result cannot be forged by editing the request, and nothing is stored (the learner's real level stats
only ever come from real practice). Part 5 only: it is the one part whose questions need no audio or passage.
"""
from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.db import db
from app.security import get_current_user

router = APIRouter(prefix="/api/v1/placement", tags=["Placement"])

PLACEMENT_PART = 5
START_LEVEL = 3
QUESTION_COUNT = 8
MIN_LEVEL, MAX_LEVEL = 1, 5


def next_level(level: int, correct: bool) -> int:
    return min(MAX_LEVEL, max(MIN_LEVEL, level + (1 if correct else -1)))


def replay(answers: List[tuple]) -> tuple:
    """answers: [(level_of_question, was_correct)] in order. Returns (level to serve next, correct count)."""
    level, right = START_LEVEL, 0
    for _, correct in answers:
        level = next_level(level, correct)
        right += int(correct)
    return level, right


class Answer(BaseModel):
    question_id: str = Field(min_length=1, max_length=100)
    selected: str = Field(min_length=1, max_length=1, pattern="^[A-Da-d]$")


class NextRequest(BaseModel):
    part: int = PLACEMENT_PART
    history: List[Answer] = Field(default_factory=list, max_length=QUESTION_COUNT)


def _public(row: dict) -> dict:
    options = {k: row[f"option_{k.lower()}"] for k in "ABCD" if row.get(f"option_{k.lower()}")}
    return {"id": row["id"], "part": int(row["part"]), "text": row["question_text"] or "", "options": options}


@router.post("/next")
def next_question(req: NextRequest, user=Depends(get_current_user)):
    if req.part != PLACEMENT_PART:
        raise HTTPException(status_code=422, detail="Hiện chỉ có bài xếp lớp cho Part 5.")
    ids = [a.question_id for a in req.history]
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=422, detail="Câu hỏi bị lặp trong lịch sử.")

    answers: List[tuple] = []
    last: Optional[dict] = None
    if ids:
        marks = ",".join("?" for _ in ids)
        rows = {r["id"]: r for r in db.fetch_all(
            f"SELECT id, difficulty_level, correct_answer FROM questions WHERE part = ? AND id IN ({marks})",
            (PLACEMENT_PART, *ids), use_cache=False) or []}
        for item in req.history:
            row = rows.get(item.question_id)
            if not row:
                raise HTTPException(status_code=422, detail="Có câu hỏi không thuộc bài xếp lớp.")
            correct = item.selected.upper() == str(row["correct_answer"]).strip().upper()
            answers.append((int(row["difficulty_level"]), correct))
            last = {"correct": correct, "correct_answer": str(row["correct_answer"]).strip().upper()}

    level, right = replay(answers)
    answered = len(answers)
    if answered >= QUESTION_COUNT:
        return {"done": True, "recommended_level": level, "correct": right, "total": answered, "last": last,
                "part": PLACEMENT_PART}

    exclude = f" AND q.id NOT IN ({','.join('?' for _ in ids)})" if ids else ""
    row = db.fetch_one(
        f"""
        SELECT q.id, q.part, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d
        FROM questions q JOIN tests t ON t.id = q.test_id
        WHERE q.part = ? AND q.difficulty_level = ? AND t.is_hidden = 0 AND q.passage_id IS NULL
          AND q.question_text IS NOT NULL AND q.question_text <> ''{exclude}
        ORDER BY RAND() LIMIT 1
        """,
        (PLACEMENT_PART, level, *ids), use_cache=False,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Chưa đủ câu hỏi để xếp lớp.")
    return {"done": False, "question": _public(row), "index": answered + 1, "total": QUESTION_COUNT, "last": last,
            "part": PLACEMENT_PART}
