"""Local-LLM helpers for the website: translate, explain a TOEIC answer, review a learner's progress.

All three go through the same ai-service (Mac first, laptop as backup) and share the `ai_voice` feature flag.
Results are cached in memory so repeated clicks do not hit the model again.
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import time
from collections import OrderedDict
from typing import Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.db import db
from app.routers.features import global_flags
from app.security import get_current_user
from app.services.ai_client import AiTaskError, ai_router

router = APIRouter(prefix="/api/v1/ai", tags=["Local AI"])

CACHE_MAX = 500
CACHE_TTL_SECONDS = 24 * 3600
_cache: "OrderedDict[str, tuple]" = OrderedDict()


def _allowed(user: dict) -> None:
    if user.get("role") != "admin" and not global_flags().get("ai_voice"):
        raise HTTPException(status_code=403, detail="Tính năng AI đang tắt.")
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")


def _cache_get(key: str) -> Optional[dict]:
    hit = _cache.get(key)
    if not hit or time.monotonic() - hit[0] > CACHE_TTL_SECONDS:
        _cache.pop(key, None)
        return None
    _cache.move_to_end(key)
    return hit[1]


def _cache_put(key: str, value: dict) -> None:
    _cache[key] = (time.monotonic(), value)
    _cache.move_to_end(key)
    while len(_cache) > CACHE_MAX:
        _cache.popitem(last=False)


async def _run(task: str, payload: dict, cache_key: Optional[str] = None) -> dict:
    if cache_key:
        cached = _cache_get(cache_key)
        if cached is not None:
            return {**cached, "cached": True}
    try:
        result = await ai_router.post_task(task, payload)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)
    if cache_key:
        _cache_put(cache_key, result)
    return {**result, "cached": False}


def _plain(text: Optional[str]) -> str:
    """Passages are stored as HTML; the model only needs the words."""
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", text or "", flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text))).strip()


def _digest(*parts) -> str:
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


# ----------------------------------------------------------------------------- translate
class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    context: str = Field(default="", max_length=600)
    target: str = Field(default="vi", pattern="^(vi|en)$")


@router.post("/translate")
async def translate(req: TranslateRequest, user=Depends(get_current_user)):
    _allowed(user)
    payload = req.model_dump()
    return await _run("translate", payload, "ai:tr:" + _digest(payload))


# ----------------------------------------------------------------------------- explain
class ExplainRequest(BaseModel):
    question_id: str = Field(min_length=1, max_length=100)
    selected: str = Field(default="", max_length=4)


@router.post("/explain")
async def explain(req: ExplainRequest, user=Depends(get_current_user)):
    _allowed(user)
    row = db.fetch_one(
        """
        SELECT q.part, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_answer,
               p.passage_text
        FROM questions q LEFT JOIN passages p ON p.id = q.passage_id AND p.test_id = q.test_id
        WHERE q.id = ?
        """,
        (req.question_id,),
    )
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy câu hỏi.")
    selected = req.selected.strip().upper()
    if selected and selected not in "ABCD":
        raise HTTPException(status_code=422, detail="Đáp án đã chọn không hợp lệ.")
    # Listening parts have no text on screen for the model to use, so it explains from the options alone.
    payload = {
        "part": row["part"], "question": _plain(row["question_text"]), "passage": _plain(row["passage_text"])[:1200],
        "options": {k: row[f"option_{k.lower()}"] for k in "ABCD" if row.get(f"option_{k.lower()}")},
        "correct": row["correct_answer"], "selected": selected,
    }
    result = await _run("explain", payload, "ai:ex:" + _digest(payload))
    return result


# ----------------------------------------------------------------------------- review
def collect_stats(user_id: str, days: int = 30) -> Dict[str, object]:
    per_part = db.fetch_all(
        """
        SELECT part, COUNT(*) AS answered, SUM(is_correct) AS correct
        FROM user_question_activity
        WHERE user_id = ? AND answered_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
        GROUP BY part ORDER BY part
        """,
        (user_id, days), use_cache=False,
    ) or []
    wrong = db.fetch_all(
        "SELECT part, COUNT(*) AS n FROM user_wrong_questions WHERE user_id = ? GROUP BY part ORDER BY part",
        (user_id,), use_cache=False,
    ) or []
    levels = db.fetch_all("SELECT part, max_level_achieved FROM user_level_stats WHERE user_id = ? ORDER BY part",
                          (user_id,), use_cache=False) or []
    active = db.fetch_one(
        "SELECT COUNT(DISTINCT DATE(answered_at)) AS d FROM user_question_activity "
        "WHERE user_id = ? AND answered_at >= DATE_SUB(NOW(), INTERVAL ? DAY)",
        (user_id, days), use_cache=False,
    ) or {}
    return {
        "window_days": days,
        "active_days": int(active.get("d") or 0),
        "accuracy_by_part": {
            f"Part {r['part']}": {"answered": int(r["answered"]), "correct": int(r["correct"] or 0),
                                  "accuracy_percent": round(100 * int(r["correct"] or 0) / max(1, int(r["answered"])))}
            for r in per_part},
        "unresolved_wrong_questions_by_part": {f"Part {r['part']}": int(r["n"]) for r in wrong},
        "highest_level_reached_by_part": {f"Part {r['part']}": int(r["max_level_achieved"]) for r in levels},
    }


@router.post("/review")
async def review(user=Depends(get_current_user)):
    _allowed(user)
    stats = collect_stats(user["id"])
    if not stats["accuracy_by_part"]:
        raise HTTPException(status_code=422, detail="Bạn chưa làm câu nào trong 30 ngày qua để AI nhận xét.")
    # Same data within the hour gives the same review, so a refresh does not wait for the model.
    key = "ai:rv:" + _digest(user["id"], stats, int(time.time() // 3600))
    result = await _run("review", {"stats": stats}, key)
    return {**result, "stats": stats}
