"""Study timetable: weekly view, plans, manual sessions, .ics export, AI adjustment and the reminder loop."""
from __future__ import annotations

import asyncio
import datetime as dt
import logging
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.db import db
from app.notifications import create_notification
from app.routers.features import global_flags
from app.routers.ai_text import _allowed
from app.security import VIETNAM_TZ, get_current_user
from app.services import schedule as sch
from app.services.ai_client import AiTaskError, ai_router

router = APIRouter(prefix="/api/v1/schedule", tags=["Study schedule"])
logger = logging.getLogger(__name__)

MAX_PLAN_SESSIONS = 400
MAX_RANGE_DAYS = 8 * 7 + 7
ADJUST_ACTIONS = ("keep", "move", "shorten", "extend", "replace", "remove", "add")
APPLY_ACTIONS = ("move", "shorten", "extend", "replace", "remove", "add")

SESSION_COLUMNS = ("id, plan_id, session_date, start_time, minutes, activity, part, level, title, note, status, "
                   "auto_completed")


def _gate(user: dict) -> None:
    if user.get("role") != "admin" and not global_flags().get("ai_voice"):
        raise HTTPException(status_code=403, detail="Thời khóa biểu đang tắt.")


def schedule_user(user=Depends(get_current_user)):
    _gate(user)
    return user


def today_vn() -> dt.date:
    return dt.datetime.now(VIETNAM_TZ).date()


def now_vn() -> dt.datetime:
    return dt.datetime.now(VIETNAM_TZ).replace(tzinfo=None)


def _parse_date(value: Optional[str], field: str = "date") -> dt.date:
    d = sch.to_date(value) if value else None
    if d is None:
        raise HTTPException(status_code=422, detail=f"Ngày không hợp lệ ({field}).")
    return d


def serialize(row: dict) -> dict:
    activity = row["activity"]
    part = row.get("part")
    level = row.get("level")
    d = sch.to_date(row["session_date"])
    return {
        "id": row["id"], "planId": row.get("plan_id"), "date": d.isoformat() if d else None,
        "startTime": sch.time_text(row["start_time"]), "minutes": int(row["minutes"]), "activity": activity,
        "activityLabel": sch.ACTIVITY_LABELS.get(activity, activity), "part": part, "level": level,
        "title": row["title"], "note": row.get("note") or "", "status": row["status"],
        "autoCompleted": bool(row.get("auto_completed")), "link": sch.activity_link(activity, part, level),
    }


def _snapshot(s: dict) -> dict:
    return {k: s.get(k) for k in ("date", "startTime", "minutes", "activity", "part", "level", "title", "note")}


def _clean_concrete(item: dict, today: Optional[dt.date] = None, lo: Optional[dt.date] = None,
                    hi: Optional[dt.date] = None) -> dict:
    """Validate a concrete (dated) session; raises ValueError with a Vietnamese reason."""
    day = sch.to_date(item.get("date"))
    if day is None:
        raise ValueError("ngày không hợp lệ")
    if today is not None and day < today:
        raise ValueError("không thể xếp lịch vào ngày đã qua")
    if (lo and day < lo) or (hi and day > hi):
        raise ValueError("ngày nằm ngoài khoảng của kế hoạch")
    clean = sch.clean_session(activity=item.get("activity"), start_time=item.get("startTime"),
                              minutes=item.get("minutes"), part=item.get("part"), level=item.get("level"),
                              title=item.get("title"), note=item.get("note"))
    clean["date"] = day.isoformat()
    clean["weekday"] = day.isoweekday()
    return clean


def _own_session(user_id: str, session_id: str) -> dict:
    row = db.fetch_one(f"SELECT {SESSION_COLUMNS} FROM study_sessions WHERE id = ? AND user_id = ?",
                       (session_id, user_id), use_cache=False)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy buổi học.")
    return row


def _sessions_between(user_id: str, start: dt.date, end: dt.date) -> List[dict]:
    rows = db.fetch_all(
        f"SELECT {SESSION_COLUMNS} FROM study_sessions WHERE user_id = ? AND session_date BETWEEN ? AND ? "
        "ORDER BY session_date, start_time", (user_id, start, end), use_cache=False)
    return [serialize(r) for r in rows]


def _active_plan(user_id: str) -> Optional[dict]:
    return db.fetch_one(
        "SELECT id, title, goal, summary, start_date, end_date, source FROM study_plans "
        "WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1", (user_id,), use_cache=False)


def _plan_json(row: Optional[dict]) -> Optional[dict]:
    if not row:
        return None
    return {"id": row["id"], "title": row["title"], "goal": row.get("goal") or "", "summary": row.get("summary") or "",
            "startDate": sch.to_date(row["start_date"]).isoformat(), "endDate": sch.to_date(row["end_date"]).isoformat(),
            "source": row.get("source")}


INSERT_SESSION = ("INSERT INTO study_sessions (id, plan_id, user_id, session_date, start_time, minutes, activity, part, "
                  "level, title, note) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)")


def _insert_params(user_id: str, plan_id: Optional[str], s: dict) -> tuple:
    return (str(uuid.uuid4()), plan_id, user_id, s["date"], s["startTime"] + ":00", s["minutes"], s["activity"],
            s["part"], s["level"], s["title"], s["note"])


# ----------------------------------------------------------------------------- auto completion
def _auto_complete_week(user_id: str, sessions: List[dict], start: dt.date, end: dt.date) -> List[dict]:
    today = today_vn()
    candidates = [s for s in sessions if s["status"] == "planned" and s["date"] <= today.isoformat()
                  and s["activity"] in ("practice_level", "flashcards", "voice", "speaking", "listening")]
    if not candidates:
        return sessions
    nxt = end + dt.timedelta(days=1)
    counts: Dict[Any, int] = {}
    reviews: List[Any] = []
    try:
        rows = db.fetch_all(
            "SELECT DATE(answered_at) AS d, part, COUNT(*) AS c FROM user_question_activity "
            "WHERE user_id = ? AND answered_at >= ? AND answered_at < ? GROUP BY DATE(answered_at), part",
            (user_id, start, nxt), use_cache=False)
        counts = {(r["d"], int(r["part"])): int(r["c"]) for r in rows}
    except Exception:
        logger.warning("schedule: could not read question activity", exc_info=True)
    try:
        rows = db.fetch_all(
            "SELECT DISTINCT DATE(last_reviewed_at) AS d FROM ai_flashcards "
            "WHERE user_id = ? AND last_reviewed_at >= ? AND last_reviewed_at < ?", (user_id, start, nxt),
            use_cache=False)
        reviews = [r["d"] for r in rows]
    except Exception:
        logger.warning("schedule: could not read flashcard reviews", exc_info=True)
    spoke: List[Any] = []
    listened: List[Any] = []
    if any(s["activity"] in ("listening", "speaking") for s in candidates):
        try:   # last_studied_at is stored in UTC; shift to Vietnam time. Shadowing days also count as speaking.
            rows = db.fetch_all(
                "SELECT DATE(DATE_ADD(last_studied_at, INTERVAL 7 HOUR)) AS d, "
                "MAX(mode = 'shadowing') AS shadow FROM user_listening_progress "
                "WHERE user_id = ? AND last_studied_at >= DATE_SUB(?, INTERVAL 7 HOUR) "
                "AND last_studied_at < DATE_SUB(?, INTERVAL 7 HOUR) GROUP BY DATE(DATE_ADD(last_studied_at, INTERVAL 7 HOUR))",
                (user_id, start, nxt), use_cache=False)
            listened = [r["d"] for r in rows]
            spoke = list(spoke) + [r["d"] for r in rows if r.get("shadow")]
        except Exception:
            logger.warning("schedule: could not read listening progress", exc_info=True)
    done = sch.auto_complete(candidates, counts, reviews, today, spoke, listened)
    if not done:
        return sessions
    marks = ", ".join(["?"] * len(done))
    db.execute(
        f"UPDATE study_sessions SET status = 'done', completed_at = NOW(), auto_completed = 1 "
        f"WHERE user_id = ? AND status = 'planned' AND id IN ({marks})", (user_id, *done), invalidate_cache=False)
    ids = set(done)
    for s in sessions:
        if s["id"] in ids:
            s["status"], s["autoCompleted"] = "done", True
    return sessions


def _completion(sessions: List[dict]) -> dict:
    total = len(sessions)
    done = sum(1 for s in sessions if s["status"] == "done")
    return {"done": done, "total": total, "rate": round(done / total, 3) if total else 0.0}


# ----------------------------------------------------------------------------- week
@router.get("/week")
def get_week(start: Optional[str] = None, user=Depends(schedule_user)):
    day = _parse_date(start, "start") if start else today_vn()
    monday, sunday = sch.week_bounds(day)
    sessions = _sessions_between(user["id"], monday, sunday)
    sessions = _auto_complete_week(user["id"], sessions, monday, sunday)
    prev = _sessions_between(user["id"], monday - dt.timedelta(days=7), monday - dt.timedelta(days=1))
    suggest = len(prev) >= 3 and sch.completion_rate(prev) < 0.6
    return {"start": monday.isoformat(), "end": sunday.isoformat(), "sessions": sessions,
            "completion": _completion(sessions), "activePlan": _plan_json(_active_plan(user["id"])),
            "suggestAdjust": suggest}


# ----------------------------------------------------------------------------- plans
class PlanBody(BaseModel):
    plan: dict
    replaceActive: bool = True


@router.post("/plans")
def create_plan(body: PlanBody, user=Depends(schedule_user)):
    plan = body.plan
    today = today_vn()
    start = sch.to_date(plan.get("startDate"))
    end = sch.to_date(plan.get("endDate"))
    if start is None or end is None or end < start or (end - start).days > MAX_RANGE_DAYS:
        raise HTTPException(status_code=422, detail="Khoảng thời gian của kế hoạch không hợp lệ.")
    raw = plan.get("sessions")
    if not isinstance(raw, list) or not raw:
        raise HTTPException(status_code=422, detail="Kế hoạch không có buổi học nào.")
    if len(raw) > MAX_PLAN_SESSIONS:
        raise HTTPException(status_code=422, detail="Kế hoạch có quá nhiều buổi học.")
    cleaned: List[dict] = []
    for n, item in enumerate(raw, 1):
        try:
            cleaned.append(_clean_concrete(item if isinstance(item, dict) else {}, today, start, end))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"Buổi học số {n} không hợp lệ: {exc}.")
    by_day: Dict[str, List[dict]] = {}
    for s in cleaned:
        by_day.setdefault(s["date"], []).append(s)
    warnings: List[str] = []
    final: List[dict] = []
    for day in sorted(by_day):
        final.extend(sch._apply_day_rules(by_day[day], sch.daily_cap(plan.get("dailyMinutes", 60)), day, warnings))
    title = str(plan.get("title") or "").strip()[:120] or "Kế hoạch học TOEIC"
    goal = str(plan.get("goal") or "").strip()[:500]
    summary = str(plan.get("summary") or "").strip()[:2000]
    source = "manual" if plan.get("source") == "manual" else "ai"
    plan_id = str(uuid.uuid4())
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            if body.replaceActive:
                cursor.execute("SELECT id FROM study_plans WHERE user_id = %s AND status = 'active'", (user["id"],))
                old = [r["id"] if isinstance(r, dict) else r[0] for r in cursor.fetchall()]
                for pid in old:
                    cursor.execute("DELETE FROM study_sessions WHERE plan_id = %s AND user_id = %s "
                                   "AND status = 'planned' AND session_date >= %s", (pid, user["id"], today))
                    cursor.execute("UPDATE study_plans SET status = 'archived' WHERE id = %s AND user_id = %s",
                                   (pid, user["id"]))
            cursor.execute(
                "INSERT INTO study_plans (id, user_id, title, goal, summary, start_date, end_date, status, source) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, 'active', %s)",
                (plan_id, user["id"], title, goal, summary, start, end, source))
            for s in final:
                cursor.execute(INSERT_SESSION, _insert_params(user["id"], plan_id, s))
    return {"planId": plan_id, "sessions": len(final), "warnings": warnings}


@router.get("/plans")
def list_plans(user=Depends(schedule_user)):
    rows = db.fetch_all(
        "SELECT p.id, p.title, p.goal, p.summary, p.start_date, p.end_date, p.status, p.source, p.created_at, "
        "(SELECT COUNT(*) FROM study_sessions s WHERE s.plan_id = p.id) AS session_count "
        "FROM study_plans p WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 50", (user["id"],), use_cache=False)
    return {"plans": [{
        "id": r["id"], "title": r["title"], "goal": r.get("goal") or "", "summary": r.get("summary") or "",
        "startDate": sch.to_date(r["start_date"]).isoformat(), "endDate": sch.to_date(r["end_date"]).isoformat(),
        "status": r["status"], "source": r["source"], "sessions": int(r.get("session_count") or 0),
        "createdAt": str(r.get("created_at") or ""),
    } for r in rows]}


@router.delete("/plans/{plan_id}")
def archive_plan(plan_id: str, user=Depends(schedule_user)):
    plan = db.fetch_one("SELECT id FROM study_plans WHERE id = ? AND user_id = ?", (plan_id, user["id"]),
                        use_cache=False)
    if not plan:
        raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM study_sessions WHERE plan_id = %s AND user_id = %s AND status = 'planned' "
                           "AND session_date >= %s", (plan_id, user["id"], today_vn()))
            cursor.execute("UPDATE study_plans SET status = 'archived' WHERE id = %s AND user_id = %s",
                           (plan_id, user["id"]))
    return {"ok": True}


# ----------------------------------------------------------------------------- sessions
class SessionBody(BaseModel):
    date: str
    startTime: str
    minutes: int = 30
    activity: str = "custom"
    part: Optional[int] = None
    level: Optional[int] = None
    title: str = ""
    note: str = ""


class SessionPatch(BaseModel):
    date: Optional[str] = None
    startTime: Optional[str] = None
    minutes: Optional[int] = None
    activity: Optional[str] = None
    part: Optional[int] = None
    level: Optional[int] = None
    title: Optional[str] = None
    note: Optional[str] = None
    status: Optional[str] = None


@router.post("/sessions")
def add_session(body: SessionBody, user=Depends(schedule_user)):
    try:
        s = _clean_concrete(body.model_dump(), today_vn())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=f"Buổi học không hợp lệ: {exc}.")
    params = _insert_params(user["id"], None, s)
    db.execute(INSERT_SESSION.replace("%s", "?"), params, invalidate_cache=False)
    return serialize({"id": params[0], "plan_id": None, "session_date": s["date"], "start_time": s["startTime"],
                      "minutes": s["minutes"], "activity": s["activity"], "part": s["part"], "level": s["level"],
                      "title": s["title"], "note": s["note"], "status": "planned", "auto_completed": 0})


@router.patch("/sessions/{session_id}")
def patch_session(session_id: str, body: SessionPatch, user=Depends(schedule_user)):
    row = _own_session(user["id"], session_id)
    current = serialize(row)
    changes = body.model_dump(exclude_unset=True)
    status = changes.pop("status", None)
    if status is not None and status not in sch.STATUSES:
        raise HTTPException(status_code=422, detail="Trạng thái không hợp lệ.")
    merged = {**current, **changes}
    # Only a moved date is checked against "today": editing a past session's note/status must still work.
    moving = "date" in changes and changes["date"] != current["date"]
    try:
        s = _clean_concrete(merged, today_vn() if moving else None)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=f"Buổi học không hợp lệ: {exc}.")
    new_status = status or row["status"]
    if new_status == "done":
        completed = "COALESCE(completed_at, NOW())"
        auto = "auto_completed" if row["status"] == "done" else "0"
    else:
        completed, auto = "NULL", "0"
    db.execute(
        "UPDATE study_sessions SET session_date = ?, start_time = ?, minutes = ?, activity = ?, part = ?, level = ?, "
        f"title = ?, note = ?, status = ?, completed_at = {completed}, auto_completed = {auto} "
        "WHERE id = ? AND user_id = ?",
        (s["date"], s["startTime"] + ":00", s["minutes"], s["activity"], s["part"], s["level"], s["title"],
         s["note"], new_status, session_id, user["id"]), invalidate_cache=False)
    return serialize(_own_session(user["id"], session_id))


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, user=Depends(schedule_user)):
    _own_session(user["id"], session_id)
    db.execute("DELETE FROM study_sessions WHERE id = ? AND user_id = ?", (session_id, user["id"]),
               invalidate_cache=False)
    return {"ok": True}


# ----------------------------------------------------------------------------- .ics
@router.get("/export.ics")
def export_calendar(from_: Optional[str] = Query(default=None, alias="from"), to: Optional[str] = None,
                    user=Depends(schedule_user)):
    start = _parse_date(from_, "from") if from_ else today_vn()
    end = _parse_date(to, "to") if to else start + dt.timedelta(weeks=8)
    if end < start or (end - start).days > 366:
        raise HTTPException(status_code=422, detail="Khoảng ngày không hợp lệ.")
    sessions = _sessions_between(user["id"], start, end)
    body = sch.build_ics(sessions, dt.datetime.now(dt.timezone.utc))
    return Response(content=body.encode("utf-8"), media_type="text/calendar; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="ilovetoeic-lich-hoc.ics"'})


# ----------------------------------------------------------------------------- AI adjustment
class AdjustBody(BaseModel):
    weekStart: Optional[str] = None


def _accuracy_by_part(user_id: str, start: dt.date, end: dt.date) -> Dict[str, dict]:
    try:
        rows = db.fetch_all(
            "SELECT part, COUNT(*) AS answered, SUM(is_correct) AS correct FROM user_question_activity "
            "WHERE user_id = ? AND answered_at >= ? AND answered_at < ? GROUP BY part",
            (user_id, start, end + dt.timedelta(days=1)), use_cache=False)
    except Exception:
        logger.warning("schedule: accuracy query failed", exc_info=True)
        return {}
    out = {}
    for r in rows:
        n, c = int(r["answered"]), int(r["correct"] or 0)
        out[str(r["part"])] = {"answered": n, "correct": c, "accuracy": round(c / n, 2) if n else 0.0}
    return out


def _target_monday(week_start: Optional[str]) -> dt.date:
    today = today_vn()
    if week_start:
        return sch.week_bounds(_parse_date(week_start, "weekStart"))[0]
    # On Monday the week that just began is the one to tune; on other days adjust the week after the current one.
    monday = sch.week_bounds(today)[0]
    return monday if today.weekday() == 0 else monday + dt.timedelta(days=7)


def build_preview(ai: dict, target: List[dict], target_monday: dt.date, today: dt.date) -> dict:
    """Convert the ai-service answer into concrete, validated changes against the target week's sessions."""
    changes: List[dict] = []
    used: set = set()
    occupied: Dict[str, List[dict]] = {}
    for s in target:
        occupied.setdefault(s["date"], []).append(s)
    raw = ai.get("changes") if isinstance(ai, dict) else None
    for ch in raw if isinstance(raw, list) else []:
        if not isinstance(ch, dict):
            continue
        action = str(ch.get("action") or "")
        if action not in ADJUST_ACTIONS or action == "keep":
            continue
        reason = str(ch.get("reason_vi") or ch.get("reason") or "").strip()[:300]
        weekday = _int(ch.get("weekday"))
        try:
            if action == "add":
                if weekday is None or not 1 <= weekday <= 7:
                    continue
                after = _clean_concrete({
                    "date": (target_monday + dt.timedelta(days=weekday - 1)).isoformat(),
                    "startTime": ch.get("start_time"), "minutes": ch.get("minutes"), "activity": ch.get("activity"),
                    "part": ch.get("part"), "level": ch.get("level"), "title": ch.get("title"), "note": ""}, today)
                before, sid, exclude = None, None, None
            else:
                idx = _int(ch.get("session_index"))
                if idx is None or not 0 <= idx < len(target) or idx in used:
                    continue
                cur = target[idx]
                sid, before, exclude = cur["id"], _snapshot(cur), cur["id"]
                if cur["status"] != "planned":
                    continue
                if action == "remove":
                    used.add(idx)
                    changes.append({"action": "remove", "sessionId": sid, "before": before, "after": None,
                                    "reason": reason})
                    occupied[cur["date"]] = [x for x in occupied.get(cur["date"], []) if x["id"] != sid]
                    continue
                merged = dict(before)
                if action == "move":
                    if weekday is not None and 1 <= weekday <= 7:
                        merged["date"] = (target_monday + dt.timedelta(days=weekday - 1)).isoformat()
                    if ch.get("start_time"):
                        merged["startTime"] = ch["start_time"]
                elif action in ("shorten", "extend"):
                    merged["minutes"] = ch.get("minutes") or merged["minutes"]
                elif action == "replace":
                    for src, dst in (("activity", "activity"), ("part", "part"), ("level", "level"),
                                     ("title", "title")):
                        if ch.get(src) not in (None, ""):
                            merged[dst] = ch[src]
                    if ch.get("minutes"):
                        merged["minutes"] = ch["minutes"]
                    if ch.get("activity") and not ch.get("title"):
                        merged["title"] = ""
                after = _clean_concrete(merged, today)
                used.add(idx)
        except ValueError:
            continue
        start = sch.to_minutes_of_day(after["startTime"])
        clash = any(
            x["id"] != exclude and start < sch.to_minutes_of_day(x["startTime"]) + x["minutes"]
            and sch.to_minutes_of_day(x["startTime"]) < start + after["minutes"]
            for x in occupied.get(after["date"], []))
        if clash:
            continue
        after_view = _snapshot(after)
        if exclude:
            occupied[before["date"]] = [x for x in occupied.get(before["date"], []) if x["id"] != exclude]
        occupied.setdefault(after["date"], []).append({"id": sid or f"new-{len(changes)}", **after_view})
        changes.append({"action": action, "sessionId": sid, "before": before, "after": after_view, "reason": reason})
    return {"summary": str((ai or {}).get("summary_vi") or "").strip()[:1000], "changes": changes}


def _int(v: Any) -> Optional[int]:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


@router.post("/adjust")
async def adjust_plan(body: Optional[AdjustBody] = None, user=Depends(schedule_user)):
    _allowed(user)
    uid = user["id"]
    today = today_vn()
    target_monday = _target_monday(body.weekStart if body else None)
    target_sunday = target_monday + dt.timedelta(days=6)
    plan = await asyncio.to_thread(_active_plan, uid)
    if not plan:
        raise HTTPException(status_code=409, detail="Bạn chưa có kế hoạch học đang hoạt động.")
    target = await asyncio.to_thread(_sessions_between, uid, target_monday, target_sunday)
    if not target:
        raise HTTPException(status_code=422, detail="Chưa có buổi học nào trong tuần cần điều chỉnh.")
    last_monday = target_monday - dt.timedelta(days=7)
    last = await asyncio.to_thread(_sessions_between, uid, last_monday, last_monday + dt.timedelta(days=6))
    accuracy = await asyncio.to_thread(_accuracy_by_part, uid, last_monday, last_monday + dt.timedelta(days=6))
    payload = {
        "context": {"goal": plan.get("goal") or "", "plan_title": plan["title"], "today": today.isoformat(),
                    "target_week_start": target_monday.isoformat()},
        "last_week": {"sessions": [{"date": s["date"], "weekday": sch.to_date(s["date"]).isoweekday(),
                                    "start_time": s["startTime"], "minutes": s["minutes"], "activity": s["activity"],
                                    "part": s["part"], "level": s["level"], "title": s["title"],
                                    "status": s["status"]} for s in last],
                      "completion": _completion(last), "accuracy_by_part": accuracy},
        "sessions": [{"index": i, "weekday": sch.to_date(s["date"]).isoweekday(), "start_time": s["startTime"],
                      "minutes": s["minutes"], "activity": s["activity"], "part": s["part"], "level": s["level"],
                      "title": s["title"], "status": s["status"]} for i, s in enumerate(target)],
    }
    try:
        ai = await ai_router.post_task("plan_adjust", payload, timeout=330)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message)
    preview = build_preview(ai, target, target_monday, today)
    preview["weekStart"] = target_monday.isoformat()
    return preview


class ApplyBody(BaseModel):
    changes: List[dict] = Field(default_factory=list, max_length=100)


@router.post("/adjust/apply")
def apply_adjustments(body: ApplyBody, user=Depends(schedule_user)):
    uid = user["id"]
    today = today_vn()
    ops: List[tuple] = []
    seen: set = set()
    plan = None
    for n, ch in enumerate(body.changes, 1):
        action = str(ch.get("action") or "")
        if action not in APPLY_ACTIONS:
            raise HTTPException(status_code=422, detail=f"Thay đổi số {n} có hành động không hợp lệ.")
        if action == "add":
            plan = plan or _active_plan(uid)
            if not plan:
                raise HTTPException(status_code=409, detail="Bạn chưa có kế hoạch học đang hoạt động.")
            sid = None
        else:
            sid = ch.get("sessionId")
            if not isinstance(sid, str) or sid in seen:
                raise HTTPException(status_code=422, detail=f"Thay đổi số {n} thiếu hoặc lặp buổi học.")
            seen.add(sid)
            row = _own_session(uid, sid)
            if row["status"] != "planned":
                continue
        if action == "remove":
            ops.append(("remove", sid, None))
            continue
        try:
            after = _clean_concrete(ch.get("after") if isinstance(ch.get("after"), dict) else {}, today)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"Thay đổi số {n} không hợp lệ: {exc}.")
        ops.append((action, sid, after))
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            for action, sid, after in ops:
                if action == "remove":
                    cursor.execute("DELETE FROM study_sessions WHERE id = %s AND user_id = %s", (sid, uid))
                elif action == "add":
                    cursor.execute(INSERT_SESSION, _insert_params(uid, plan["id"], after))
                else:
                    cursor.execute(
                        "UPDATE study_sessions SET session_date = %s, start_time = %s, minutes = %s, activity = %s, "
                        "part = %s, level = %s, title = %s, note = %s WHERE id = %s AND user_id = %s",
                        (after["date"], after["startTime"] + ":00", after["minutes"], after["activity"], after["part"],
                         after["level"], after["title"], after["note"], sid, uid))
    return {"applied": len(ops)}


# ----------------------------------------------------------------------------- reminders
REMINDER_PREF_JOIN = ("LEFT JOIN notification_preferences p ON p.user_id = s.user_id "
                      "WHERE (p.user_id IS NULL OR p.study_reminders = 1)")
_last_nudge_date: Optional[dt.date] = None


def send_due_reminders(now: dt.datetime) -> int:
    """Notify about planned sessions that start within the next 15 minutes. Returns how many were sent."""
    now = now.replace(tzinfo=None) if now.tzinfo else now
    days = {now.date(), (now + dt.timedelta(minutes=15)).date()}
    marks = ", ".join(["?"] * len(days))
    rows = db.fetch_all(
        "SELECT s.id, s.user_id, s.session_date, s.start_time, s.minutes, s.activity, s.part, s.level, s.title, "
        f"s.status FROM study_sessions s {REMINDER_PREF_JOIN} AND s.status = 'planned' "
        f"AND s.session_date IN ({marks})", tuple(sorted(days)), use_cache=False)
    sessions = []
    for r in rows:
        v = serialize(r)
        v["userId"] = r["user_id"]
        sessions.append(v)
    sent = 0
    for s in sch.due_reminders(sessions, now):
        create_notification(
            s["userId"], "reminder", f"Sắp đến giờ học: {s['title']}",
            f"Buổi học {s['activityLabel']} lúc {s['startTime']}, {s['minutes']} phút.",
            action_url=s["link"], dedupe_key=f"study-session:{s['id']}")
        sent += 1
    return sent


def send_adjust_nudges(now: dt.datetime) -> int:
    """Mondays after 08:00: nudge users whose active plan was under 60% complete last week (>= 3 sessions)."""
    global _last_nudge_date
    now = now.replace(tzinfo=None) if now.tzinfo else now
    if now.weekday() != 0 or now.hour < 8 or _last_nudge_date == now.date():
        return 0
    monday = now.date()
    last_monday = monday - dt.timedelta(days=7)
    rows = db.fetch_all(
        "SELECT s.user_id, COUNT(*) AS total, SUM(s.status = 'done') AS done FROM study_sessions s "
        "JOIN study_plans pl ON pl.id = s.plan_id AND pl.status = 'active' "
        f"LEFT JOIN notification_preferences p ON p.user_id = s.user_id "
        "WHERE (p.user_id IS NULL OR p.study_reminders = 1) AND s.session_date BETWEEN ? AND ? "
        "GROUP BY s.user_id HAVING COUNT(*) >= 3 AND SUM(s.status = 'done') / COUNT(*) < 0.6",
        (last_monday, monday - dt.timedelta(days=1)), use_cache=False)
    for r in rows:
        done, total = int(r["done"] or 0), int(r["total"])
        create_notification(
            r["user_id"], "reminder", "Xem đề xuất điều chỉnh lịch học",
            f"Tuần trước bạn hoàn thành {done}/{total} buổi. Để AI gợi ý lịch nhẹ nhàng hơn cho tuần này.",
            action_url="/schedule", dedupe_key=f"plan-adjust:{monday.isoformat()}")
    _last_nudge_date = now.date()
    return len(rows)


def _reminder_tick(now: dt.datetime) -> None:
    send_due_reminders(now)
    send_adjust_nudges(now)


async def reminder_loop():
    """Every minute: study-session reminders (+ Monday nudge). Never raises, so it can never take the app down."""
    last_error = None
    while True:
        await asyncio.sleep(60)
        try:
            await asyncio.to_thread(_reminder_tick, now_vn())
            last_error = None
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if str(exc) != last_error:
                logger.warning("Study reminder tick failed (check study_sessions migration): %s", exc)
            last_error = str(exc)
