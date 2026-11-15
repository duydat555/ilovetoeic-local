"""AI pronunciation scoring and the Speaking / Writing mock exam, all on the local ai-service.

Scores are an AI estimate meant for coaching. They are saved per learner in `ai_practice_attempts` so progress can be
seen over time, but they never feed XP, rankings or any official score.
"""
from __future__ import annotations

import difflib
import json
import re
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from app.db import db
from app.routers.ai_text import _allowed
from app.security import get_current_user
from app.services.ai_client import AiTaskError, ai_router
from app.services.sw_prompts import MIN_WORDS, PROMPTS, get_prompt

router = APIRouter(prefix="/api/v1/ai/practice", tags=["Local AI"])

MAX_PRONUNCIATION_BYTES = 30 * 16000 * 2 + 4096
MAX_SPEAKING_BYTES = 90 * 16000 * 2 + 4096
MIN_AUDIO_BYTES = 16000 * 2 // 2           # half a second
GRADE_TIMEOUT = 120.0


# ----------------------------------------------------------------------------- helpers
async def _call(coro):
    try:
        return await coro
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)


async def _audio_body(request: Request, limit: int) -> bytes:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise HTTPException(status_code=413, detail="Bản ghi âm quá dài.")
    body = await request.body()
    if len(body) > limit:
        raise HTTPException(status_code=413, detail="Bản ghi âm quá dài.")
    if len(body) < MIN_AUDIO_BYTES:
        raise HTTPException(status_code=422, detail="Bản ghi âm quá ngắn, hãy thử lại.")
    return body


def rubric_overall(result: Dict[str, Any], fields) -> int:
    """Average of the 0-5 rubric scores as a 0-100 number."""
    scores = [int(result.get(f) or 0) for f in fields]
    return round(sum(scores) / len(scores) * 20)


def completeness(reference: str, transcript: str) -> float:
    """How much of the reference text was actually read (0-1), by word order, ignoring case and punctuation."""
    ref = re.findall(r"[a-z']+", reference.lower())
    got = re.findall(r"[a-z']+", transcript.lower())
    if not ref:
        return 0.0
    matched = sum(b.size for b in difflib.SequenceMatcher(None, ref, got, autojunk=False).get_matching_blocks())
    return matched / len(ref)


def save_attempt(user_id: str, kind: str, task: str, prompt_id: str, prompt_text: str, response: str,
                 overall: int, result: Dict[str, Any]) -> str:
    attempt_id = str(uuid.uuid4())
    db.execute(
        """
        INSERT INTO ai_practice_attempts (id, user_id, kind, task, prompt_id, prompt_text, response_text, overall, result)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (attempt_id, user_id, kind, task[:30], prompt_id[:40], prompt_text[:2000], response[:4000],
         max(0, min(100, int(overall))), json.dumps(result, ensure_ascii=False)),
        invalidate_cache=False,
    )
    return attempt_id


# ----------------------------------------------------------------------------- prompts
@router.get("/prompts")
def list_prompts(user=Depends(get_current_user)):
    _allowed(user)
    return {"prompts": PROMPTS}


# ----------------------------------------------------------------------------- pronunciation
@router.post("/pronunciation")
async def pronunciation(request: Request, text: str = Query(min_length=2, max_length=300),
                        user=Depends(get_current_user)):
    """Body: raw 16 kHz mono PCM16 of the learner reading `text`."""
    _allowed(user)
    if not re.search(r"[A-Za-z]{2}", text):
        raise HTTPException(status_code=422, detail="Câu mẫu cần có chữ tiếng Anh.")
    pcm = await _audio_body(request, MAX_PRONUNCIATION_BYTES)
    result = await _call(ai_router.post_audio("/pronunciation/score", pcm, {"text": text}, timeout=60.0))
    attempt_id = save_attempt(user["id"], "pronunciation", "free", "", text, result.get("heard", ""),
                              int(result.get("score", 0)), result)
    return {**result, "attempt_id": attempt_id}


# ----------------------------------------------------------------------------- speaking
@router.post("/speaking")
async def speaking(request: Request, prompt_id: str = Query(min_length=1, max_length=40),
                   user=Depends(get_current_user)):
    """Body: raw 16 kHz mono PCM16 of the learner's answer to the prompt."""
    _allowed(user)
    prompt = get_prompt(prompt_id)
    if not prompt or prompt["skill"] != "speaking":
        raise HTTPException(status_code=404, detail="Không tìm thấy đề Speaking.")
    pcm = await _audio_body(request, MAX_SPEAKING_BYTES)

    heard = await _call(ai_router.post_audio("/stt/transcribe", pcm, {"language": "en"}, timeout=60.0))
    transcript = str(heard.get("text") or "").strip()
    seconds = float(heard.get("seconds") or len(pcm) / 32000)
    read_aloud = prompt["kind"] == "read_aloud"
    # Reading aloud is scored against a known text, so it still works when the transcript is poor (that itself is feedback).
    if len(transcript.split()) < 3 and not read_aloud:
        raise HTTPException(status_code=422, detail="AI không nghe rõ lời nói. Hãy nói to hơn và thử lại.")

    result: Dict[str, Any] = {"transcript": transcript, "seconds": round(seconds, 1),
                              "words_per_minute": round(len(transcript.split()) / max(seconds, 1) * 60)}
    if read_aloud:
        read = completeness(prompt["text"], transcript)
        result["completeness"] = round(read * 100)
        if seconds <= 30:
            pron = await _call(ai_router.post_audio("/pronunciation/score", pcm, {"text": prompt["text"]}, timeout=60.0))
            result["pronunciation"] = pron
            overall = round(0.7 * int(pron.get("score", 0)) + 0.3 * result["completeness"])
        else:
            overall = round(result["completeness"] * 0.6)      # too long to score sounds: reading speed only
    else:
        grade = await _call(ai_router.post_task("grade_speaking", {
            "kind": prompt["kind"].replace("_", " "), "prompt": prompt["text"], "answer": transcript,
            "seconds": seconds}, timeout=GRADE_TIMEOUT))
        result["rubric"] = grade
        overall = rubric_overall(grade, ("content", "grammar", "vocabulary", "fluency"))
    attempt_id = save_attempt(user["id"], "speaking", prompt["kind"], prompt_id, prompt["text"], transcript, overall, result)
    return {**result, "overall": overall, "attempt_id": attempt_id}


# ----------------------------------------------------------------------------- writing
class WritingRequest(BaseModel):
    prompt_id: str = Field(min_length=1, max_length=40)
    text: str = Field(min_length=1, max_length=3500)


@router.post("/writing")
async def writing(req: WritingRequest, user=Depends(get_current_user)):
    _allowed(user)
    prompt = get_prompt(req.prompt_id)
    if not prompt or prompt["skill"] != "writing":
        raise HTTPException(status_code=404, detail="Không tìm thấy đề Writing.")
    words = len(req.text.split())
    minimum = MIN_WORDS.get(prompt["kind"], 25)
    if words < minimum:
        raise HTTPException(status_code=422, detail=f"Bài viết quá ngắn ({words} từ). Hãy viết ít nhất {minimum} từ.")
    grade = await _call(ai_router.post_task("grade_writing", {
        "kind": prompt["kind"], "prompt": prompt["text"], "answer": req.text}, timeout=GRADE_TIMEOUT))
    overall = rubric_overall(grade, ("content", "grammar", "vocabulary", "organization"))
    result = {"rubric": grade, "words": words}
    attempt_id = save_attempt(user["id"], "writing", prompt["kind"], req.prompt_id, prompt["text"], req.text, overall, result)
    return {**result, "overall": overall, "attempt_id": attempt_id}


# ----------------------------------------------------------------------------- history
@router.get("/attempts")
def list_attempts(kind: Optional[str] = Query(default=None, pattern="^(pronunciation|speaking|writing)$"),
                  limit: int = Query(default=20, ge=1, le=50), user=Depends(get_current_user)):
    where, params = "user_id = ?", [user["id"]]
    if kind:
        where += " AND kind = ?"
        params.append(kind)
    rows = db.fetch_all(
        f"SELECT id, kind, task, prompt_id, overall, created_at FROM ai_practice_attempts WHERE {where} "
        f"ORDER BY created_at DESC LIMIT {int(limit)}", tuple(params), use_cache=False) or []
    return {"attempts": [{"id": r["id"], "kind": r["kind"], "task": r["task"], "promptId": r["prompt_id"],
                          "overall": int(r["overall"]), "createdAt": r["created_at"].isoformat()
                          if hasattr(r["created_at"], "isoformat") else str(r["created_at"])} for r in rows]}


@router.get("/attempts/{attempt_id}")
def get_attempt(attempt_id: str, user=Depends(get_current_user)):
    row = db.fetch_one("SELECT * FROM ai_practice_attempts WHERE id = ? AND user_id = ?",
                       (attempt_id, user["id"]), use_cache=False)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài làm.")
    result = row["result"]
    if isinstance(result, (str, bytes)):
        result = json.loads(result)
    return {"id": row["id"], "kind": row["kind"], "task": row["task"], "promptText": row["prompt_text"],
            "response": row["response_text"], "overall": int(row["overall"]), "result": result or {},
            "createdAt": row["created_at"].isoformat() if hasattr(row["created_at"], "isoformat") else str(row["created_at"])}
