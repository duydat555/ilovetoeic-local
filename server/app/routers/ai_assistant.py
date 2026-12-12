"""English AI assistant: a ChatGPT-style chat on the local LLM that knows the learner's profile.

Flow of POST /chat: save the question, build a compact profile context (stats, goals, schedule...), look up grammar
passages (RAG), stream the answer from ai-service as NDJSON events, save it. When the learner asks for a study plan the
model ends its answer with the marker [[PLAN]]; the marker is never shown, and a `study_plan` task then produces a
timetable that is normalised by `app.services.schedule.normalize_plan` and sent as a `plan` event.
Conversations live in ai_conversations (mode='chat') / ai_messages, next to the voice ones.
"""
from __future__ import annotations

import asyncio
import contextlib
import datetime
import json
import re
import time
import uuid
from typing import Any, AsyncIterator, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.db import db
from app.routers import ai_learning
from app.routers.ai_text import _allowed, collect_stats
from app.security import active_streak_days, get_current_user, get_vietnam_today
from app.services import grammar_index
from app.services.ai_client import AiTaskError, ai_router

router = APIRouter(prefix="/api/v1/ai/assistant", tags=["AI assistant"])

MARKER = "[[PLAN]]"
HISTORY_CHARS = 6000
CONTEXT_CHARS = 4500
PASSAGE_CHARS = 600
RAG_MIN_SCORE = 0.45
TITLE_CHARS = 60
STALE_LOCK_SECONDS = 600
_WEEKDAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]

# user_id -> start time. One running answer per learner; a stale entry (generator never started) expires.
_active: Dict[str, float] = {}

SYSTEM_PROMPT = """You are the English learning assistant of ilovetoeic (a TOEIC learning app). You talk with Vietnamese learners.

SCOPE: everything about learning English: grammar, vocabulary, translation, writing and speaking help, pronunciation tips, TOEIC strategy, study planning and motivation. If the question is off-topic, give one short answer and steer the conversation back to English learning.

LANGUAGE: reply in the language the learner writes in (Vietnamese or English). Explain in Vietnamese by default, and keep English for the words, phrases and example sentences being taught. Never use Chinese, Japanese or Korean characters.

FORMAT: clean Markdown like ChatGPT. Start with a one-line direct answer. Use **bold** for key points, bullet lists, and tables for comparisons. Write examples as `- *English sentence* → Vietnamese translation`. Use headings only for long answers. Be concise; do not pad.

FACTS: the learner profile below is the only source of personal numbers. Use it to personalise advice, but never invent scores, accuracy, streaks or dates that are not in it. If something is unknown, say so.

STUDY PLAN: when the learner asks for a study plan, schedule, timetable, lộ trình or thời khóa biểu: if essentials are really unknown (target score, number of weeks, free time per day) ask for them briefly first. Otherwise write a 2-4 sentence overview of the plan and end the message with the exact marker [[PLAN]] on its own line. The app builds the timetable itself after the marker, so do not list the sessions yourself."""


# ----------------------------------------------------------------------------- helpers
def normalize_plan_fn(raw: dict, start_date: datetime.date, daily_minutes: int) -> dict:
    """Indirection over schedule.normalize_plan, imported lazily so this module works before that file exists."""
    from app.services import schedule
    return schedule.normalize_plan(raw, start_date, daily_minutes)


def next_monday(today: datetime.date) -> datetime.date:
    """Today when it is Monday, otherwise the coming Monday."""
    return today + datetime.timedelta(days=(7 - today.weekday()) % 7)


def parse_weeks(texts: List[str], default: int = 4) -> int:
    """Weeks mentioned in the dialogue (newest message first); months count as 4 weeks. Clamped to 1-8."""
    for text in reversed(texts):
        low = (text or "").lower()
        m = re.search(r"(\d{1,2})\s*(?:tuần|tuan|weeks?)", low)
        if m:
            return max(1, min(8, int(m.group(1))))
        m = re.search(r"(\d{1,2})\s*(?:tháng|thang|months?)", low)
        if m:
            return max(1, min(8, int(m.group(1)) * 4))
    return default


def trim_history(messages: List[dict], limit: int = HISTORY_CHARS) -> List[dict]:
    """Newest messages that fit in `limit` characters, oldest dropped, in chronological order."""
    kept: List[dict] = []
    total = 0
    for m in reversed(messages):
        total += len(m["content"])
        if total > limit and kept:
            break
        if total > limit:       # a single huge message: keep its tail
            kept.append({"role": m["role"], "content": m["content"][-limit:]})
            break
        kept.append({"role": m["role"], "content": m["content"]})
    return kept[::-1]


_PLAN_REQUEST = re.compile(r"kế hoạch|lộ trình|thời khóa biểu|thời khoá biểu|lịch học|lên lịch|lập lịch|xếp lịch|đặt lịch|làm lịch|study plan|schedule|timetable|roadmap", re.I)


def wants_plan(message: str) -> bool:
    """The model may add [[PLAN]] to any study advice; only an explicit request for a schedule builds one."""
    return bool(_PLAN_REQUEST.search(message or ""))


class MarkerFilter:
    """Passes text through but never lets [[PLAN]] (even split across chunks) reach the learner."""

    def __init__(self) -> None:
        self.buf = ""
        self.found = False

    def feed(self, text: str) -> str:
        if self.found:
            return ""
        self.buf += text
        at = self.buf.find(MARKER)
        if at >= 0:
            out, self.buf, self.found = self.buf[:at], "", True
            return out
        hold = 0
        for n in range(min(len(MARKER) - 1, len(self.buf)), 0, -1):
            if MARKER.startswith(self.buf[-n:]):
                hold = n
                break
        out, self.buf = self.buf[:len(self.buf) - hold], self.buf[len(self.buf) - hold:]
        return out

    def flush(self) -> str:
        out, self.buf = ("" if self.found else self.buf), ""
        return out


def _json_value(raw: Any) -> Any:
    if isinstance(raw, (bytes, bytearray)):
        raw = raw.decode("utf-8", "ignore")
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except ValueError:
            return None
    return raw


def _title(summary: Any, first_message: Optional[str]) -> str:
    chosen = (_json_value(summary) or {}).get("title") if isinstance(_json_value(summary), dict) else None
    if chosen:
        return str(chosen)[:100]
    return " ".join((first_message or "").split())[:TITLE_CHARS] or "Cuộc trò chuyện mới"


# ----------------------------------------------------------------------------- context
def _goals(user_id: str) -> dict:
    try:
        row = db.fetch_one("SELECT target_score, target_date, daily_goal_minutes FROM user_study_goals WHERE user_id = ?",
                           (user_id,), use_cache=False)
        return row if isinstance(row, dict) else {}
    except Exception:  # noqa: BLE001
        return {}


def build_context(user: dict) -> str:
    """The learner profile as compact Vietnamese bullets (at most CONTEXT_CHARS). Every source is optional."""
    uid = user["id"]
    today = get_vietnam_today()
    lines = [f"- Hôm nay: {_WEEKDAYS[today.weekday()]}, {today.isoformat()} (giờ Việt Nam)."]

    try:
        stats = collect_stats(uid)
        parts = stats.get("accuracy_by_part") or {}
        if parts:
            lines.append(f"- Độ chính xác {stats['window_days']} ngày qua ({stats['active_days']} ngày có học): " + "; ".join(
                f"{k} {v['accuracy_percent']}% ({v['answered']} câu)" for k, v in parts.items()))
        if stats.get("unresolved_wrong_questions_by_part"):
            lines.append("- Câu sai chưa ôn: " + ", ".join(f"{k}: {v}" for k, v in stats["unresolved_wrong_questions_by_part"].items()))
        if stats.get("highest_level_reached_by_part"):
            lines.append("- Level cao nhất đã đạt: " + ", ".join(f"{k}: L{v}" for k, v in stats["highest_level_reached_by_part"].items()))
        if not parts:
            lines.append("- Chưa có dữ liệu luyện tập trong 30 ngày qua.")
    except Exception:  # noqa: BLE001
        pass

    goals = _goals(uid)
    if goals:
        bits = [f"mục tiêu {goals.get('target_score')} điểm"]
        if goals.get("target_date"):
            bits.append(f"ngày thi {goals['target_date']}")
        bits.append(f"học {goals.get('daily_goal_minutes') or 30} phút/ngày")
        lines.append("- Mục tiêu học: " + ", ".join(bits) + ".")

    try:
        from app.services.study_progress_service import get_ai_score_prediction
        pred = get_ai_score_prediction(uid)
        text = f"- Dự đoán điểm TOEIC: ~{pred['predictedScore']} (khoảng {pred['predictedRange'][0]}-{pred['predictedRange'][1]})"
        if pred.get("daysRemaining") is not None:
            text += f", còn {pred['daysRemaining']} ngày tới kỳ thi"
        lines.append(text + ".")
    except Exception:  # noqa: BLE001
        pass

    try:
        lines.append(f"- Chuỗi ngày học (streak): {active_streak_days(user)} ngày.")
    except Exception:  # noqa: BLE001
        pass

    try:
        focus = ai_learning.recommendations(user).get("focus")
        if focus:
            lines.append(f"- Hệ thống gợi ý luyện tiếp: Part {focus['part']} Level {focus['level']} ({focus['reason']})")
    except Exception:  # noqa: BLE001
        pass

    try:
        due = db.fetch_one("SELECT COALESCE(SUM(due_at <= NOW()), 0) AS due FROM ai_flashcards WHERE user_id = ?",
                           (uid,), use_cache=False) or {}
        if int(due.get("due") or 0):
            lines.append(f"- Flashcard đến hạn ôn: {int(due['due'])} thẻ.")
    except Exception:  # noqa: BLE001
        pass

    try:   # the timetable tables may not exist yet: skip silently
        monday = today - datetime.timedelta(days=today.weekday())
        rows = db.fetch_all(
            "SELECT session_date, start_time, minutes, activity, part, level, title, status FROM study_sessions "
            "WHERE user_id = ? AND session_date BETWEEN ? AND ? ORDER BY session_date, start_time LIMIT 21",
            (uid, monday, monday + datetime.timedelta(days=6)), use_cache=False) or []
        if rows:
            lines.append("- Lịch học tuần này:")
            for r in rows:
                day = r["session_date"]
                day = day if isinstance(day, datetime.date) else datetime.date.fromisoformat(str(day)[:10])
                at = str(r["start_time"])[:5]
                target = f" Part {r['part']}" if r.get("part") else ""
                lines.append(f"  + {_WEEKDAYS[day.weekday()]} {at} {r['minutes']}': {r['title']}{target} [{r['status']}]")
    except Exception:  # noqa: BLE001
        pass

    text = "\n".join(lines)
    return text if len(text) <= CONTEXT_CHARS else text[:CONTEXT_CHARS].rsplit("\n", 1)[0]


def build_system(context: str, passages: List[dict]) -> str:
    out = SYSTEM_PROMPT + "\n\nLEARNER PROFILE (Vietnam time):\n" + (context or "(no data)")
    if passages:
        out += ("\n\nTham khảo từ kho ngữ pháp của app (dùng nếu liên quan tới câu hỏi, không đọc nguyên văn, "
                "không nhắc tới 'kho ngữ pháp'):\n" + "\n".join(f"[{n}] {p['text'][:PASSAGE_CHARS]}" for n, p in enumerate(passages, 1)))
    return out


# ----------------------------------------------------------------------------- storage
def _owned(conversation_id: str, user_id: str) -> dict:
    row = db.fetch_one(
        "SELECT c.id, c.created_at, c.summary, (SELECT m.content FROM ai_messages m WHERE m.conversation_id = c.id "
        "AND m.role = 'user' ORDER BY m.seq LIMIT 1) AS first_message FROM ai_conversations c "
        "WHERE c.id = ? AND c.user_id = ? AND c.mode = 'chat'", (conversation_id, user_id), use_cache=False)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc trò chuyện.")
    return row


def _append(conversation_id: str, role: str, content: str) -> Optional[int]:
    """Add a message with the next seq and refresh `turns` (number of learner messages). Returns the message id."""
    new_id = db.execute(
        "INSERT INTO ai_messages (conversation_id, seq, role, content) "
        "SELECT ?, COALESCE(MAX(seq), -1) + 1, ?, ? FROM ai_messages WHERE conversation_id = ?",
        (conversation_id, role, content[:20000], conversation_id), invalidate_cache=False)
    db.execute("UPDATE ai_conversations SET turns = (SELECT COUNT(*) FROM ai_messages WHERE conversation_id = ? AND role = 'user') "
               "WHERE id = ?", (conversation_id, conversation_id), invalidate_cache=False)
    return new_id if isinstance(new_id, int) else None


def _history(conversation_id: str) -> List[dict]:
    rows = db.fetch_all("SELECT role, content FROM ai_messages WHERE conversation_id = ? ORDER BY seq",
                        (conversation_id,), use_cache=False) or []
    return trim_history([{"role": r["role"], "content": r["content"]} for r in rows])


# ----------------------------------------------------------------------------- chat
class ChatRequest(BaseModel):
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    message: str = Field(min_length=1, max_length=2000)


def _event(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False) + "\n"


async def _make_plan(user: dict, context: str, history: List[dict], message: str, answer: str) -> dict:
    goals = await asyncio.to_thread(_goals, user["id"])
    texts = [m["content"] for m in history if m["role"] == "user"] + [message]
    excerpt = "\n".join(f"{'Learner' if m['role'] == 'user' else 'Coach'}: {m['content']}"
                        for m in (history + [{"role": "user", "content": message}, {"role": "assistant", "content": answer}])[-6:])
    daily = int(goals.get("daily_goal_minutes") or 30)
    start = next_monday(get_vietnam_today())
    payload = {"goal": f"Đạt {goals['target_score']} điểm TOEIC" if goals.get("target_score") else "",
               "context": context[:3000], "request": excerpt[-3000:], "weeks": parse_weeks(texts),
               "daily_minutes": daily, "start_date": start.isoformat()}
    raw = await ai_router.post_task("study_plan", payload, timeout=450)
    return await asyncio.to_thread(normalize_plan_fn, raw, start, daily)


async def _answer(user: dict, conversation_id: str, title: str, message: str, history: List[dict]) -> AsyncIterator[str]:
    uid = user["id"]
    shown: List[str] = []
    saved = False
    filt = MarkerFilter()
    upstream = None
    try:
        context = await asyncio.to_thread(build_context, user)
        passages: List[dict] = []
        try:
            found = await grammar_index.search(message, k=4)
            passages = [p for p in (found or []) if float(p.get("score", 0)) >= RAG_MIN_SCORE][:4]
        except Exception:  # noqa: BLE001   index empty or AI down: answer without references
            passages = []
        yield _event({"type": "meta", "conversationId": conversation_id, "title": title,
                      "sources": [{"id": p["id"], "text": p["text"][:300]} for p in passages]})

        messages = [{"role": "system", "content": build_system(context, passages)}, *history,
                    {"role": "user", "content": message}]
        upstream = ai_router.stream("/chat/stream", {"messages": messages, "temperature": 0.6})
        failed: Optional[str] = None
        async for event in upstream:
            if "error" in event:
                failed = str(event["error"]) or "AI gặp lỗi."
                break
            text = filt.feed(str(event.get("delta") or ""))
            if text:
                shown.append(text)
                yield _event({"type": "delta", "text": text})
            if event.get("done"):
                break
        if failed is None:
            tail = filt.flush()
            if tail:
                shown.append(tail)
                yield _event({"type": "delta", "text": tail})

        answer = "".join(shown).rstrip()
        message_id = None
        if answer:
            message_id = await asyncio.to_thread(_append, conversation_id, "assistant", answer)
            saved = True
        if failed is not None:
            yield _event({"type": "error", "message": failed})
            return
        if filt.found and wants_plan(message):
            yield _event({"type": "status", "stage": "planning"})
            try:
                plan = await _make_plan(user, context, history, message, answer)
                yield _event({"type": "plan", "plan": plan})
            except (AiTaskError, ValueError, ImportError, KeyError, TypeError):
                yield _event({"type": "error", "message": "Chưa tạo được kế hoạch, hãy thử lại."})
        done: Dict[str, Any] = {"type": "done"}
        if message_id is not None:
            done["messageId"] = message_id
        yield _event(done)
    except AiTaskError as exc:
        yield _event({"type": "error", "message": exc.message})
    except (asyncio.CancelledError, GeneratorExit):
        raise
    except Exception:  # noqa: BLE001
        yield _event({"type": "error", "message": "AI gặp lỗi, hãy thử lại."})
    finally:
        _active.pop(uid, None)
        if upstream is not None:
            with contextlib.suppress(Exception):
                await upstream.aclose()
        partial = "".join(shown).rstrip()
        if partial and not saved:   # client left mid-answer: keep what was produced
            with contextlib.suppress(Exception):
                _append(conversation_id, "assistant", partial)


@router.post("/chat")
async def chat(req: ChatRequest, user=Depends(get_current_user)):
    _allowed(user)
    uid = user["id"]
    message = req.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Tin nhắn trống.")
    if time.monotonic() - _active.get(uid, -STALE_LOCK_SECONDS) < STALE_LOCK_SECONDS:
        raise HTTPException(status_code=429, detail="Bạn đang có một câu trả lời đang chạy.")

    def prepare():
        if req.conversation_id:
            row = _owned(req.conversation_id, uid)
            return req.conversation_id, _title(row.get("summary"), row.get("first_message")), _history(req.conversation_id)
        new_id = str(uuid.uuid4())
        db.execute("INSERT INTO ai_conversations (id, user_id, mode, persona, server_label, duration_seconds, turns, summary) "
                   "VALUES (?, ?, 'chat', 'assistant', '', 0, 0, NULL)", (new_id, uid), invalidate_cache=False)
        return new_id, _title(None, message), []

    _active[uid] = time.monotonic()   # claimed before any await so two requests cannot both pass the check
    try:
        conversation_id, title, history = await asyncio.to_thread(prepare)
        await asyncio.to_thread(_append, conversation_id, "user", message)
    except BaseException:
        _active.pop(uid, None)
        raise
    return StreamingResponse(_answer(user, conversation_id, title, message, history), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ----------------------------------------------------------------------------- conversations
@router.get("/conversations")
def list_conversations(user=Depends(get_current_user)):
    _allowed(user)
    rows = db.fetch_all(
        "SELECT c.id, c.turns, c.created_at, c.summary, (SELECT m.content FROM ai_messages m WHERE m.conversation_id = c.id "
        "AND m.role = 'user' ORDER BY m.seq LIMIT 1) AS first_message FROM ai_conversations c "
        "WHERE c.user_id = ? AND c.mode = 'chat' "
        "ORDER BY COALESCE((SELECT MAX(m.id) FROM ai_messages m WHERE m.conversation_id = c.id), 0) DESC, c.created_at DESC LIMIT 50",
        (user["id"],), use_cache=False) or []
    return {"success": True, "data": [
        {"id": r["id"], "title": _title(r.get("summary"), r.get("first_message")), "turns": int(r["turns"] or 0),
         "createdAt": str(r["created_at"]), "updatedAt": str(r["created_at"])} for r in rows]}


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, user=Depends(get_current_user)):
    _allowed(user)
    row = _owned(conversation_id, user["id"])
    messages = db.fetch_all("SELECT id, role, content FROM ai_messages WHERE conversation_id = ? ORDER BY seq",
                            (conversation_id,), use_cache=False) or []
    return {"success": True, "data": {
        "id": row["id"], "title": _title(row.get("summary"), row.get("first_message")), "createdAt": str(row["created_at"]),
        "messages": [{"id": m["id"], "role": m["role"], "content": m["content"]} for m in messages]}}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, user=Depends(get_current_user)):
    _allowed(user)
    _owned(conversation_id, user["id"])
    db.execute("DELETE FROM ai_conversations WHERE id = ? AND user_id = ? AND mode = 'chat'", (conversation_id, user["id"]))
    return {"success": True}


class RenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: str, req: RenameRequest, user=Depends(get_current_user)):
    _allowed(user)
    _owned(conversation_id, user["id"])
    title = " ".join(req.title.split())
    if not title:
        raise HTTPException(status_code=422, detail="Tiêu đề trống.")
    db.execute("UPDATE ai_conversations SET summary = ? WHERE id = ? AND user_id = ? AND mode = 'chat'",
               (json.dumps({"title": title}, ensure_ascii=False), conversation_id, user["id"]))
    return {"success": True, "data": {"id": conversation_id, "title": title}}


# ----------------------------------------------------------------------------- microphone (speech to text)
TRANSCRIBE_MAX_BYTES = 60 * 16000 * 2
TRANSCRIBE_MIN_BYTES = int(0.2 * 16000 * 2)


@router.post("/transcribe")
async def transcribe(request: Request, language: str = Query("auto", pattern="^(en|vi|auto)$"),
                     user=Depends(get_current_user)):
    """Body: raw 16 kHz mono PCM16 (0.2-60 s). Returns {text, language} for the Composer's microphone button."""
    _allowed(user)
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > TRANSCRIBE_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Bản ghi âm quá dài (tối đa 60 giây).")
    pcm = await request.body()
    if len(pcm) > TRANSCRIBE_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Bản ghi âm quá dài (tối đa 60 giây).")
    if len(pcm) < TRANSCRIBE_MIN_BYTES:
        raise HTTPException(status_code=422, detail="Bản ghi âm quá ngắn, hãy thử lại.")
    pcm = pcm[: len(pcm) - len(pcm) % 2]
    # ai-service `/stt/transcribe` only knows en|vi (anything else becomes en): "auto" sends no parameter.
    params = {"language": language}
    try:
        result = await ai_router.post_audio("/stt/transcribe", pcm, params, timeout=60.0)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)
    return {"text": str(result.get("text") or "").strip(), "language": str(result.get("language") or language)}
