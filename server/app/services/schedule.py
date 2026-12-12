"""Study timetable: pure logic (validation, AI-plan normalisation, auto-completion, .ics export, reminder selection).

Nothing here touches the database or network, so it is cheap to unit test.
"""
from __future__ import annotations

import datetime as dt
import re
from typing import Any, Dict, Iterable, List, Optional, Tuple

ACTIVITIES = (
    "practice_level", "mock_test", "listening", "vocabulary", "flashcards",
    "grammar", "speaking", "writing", "voice", "custom",
)
ACTIVITY_LABELS = {
    "practice_level": "Luyện theo Level",
    "mock_test": "Thi thử",
    "listening": "Luyện nghe",
    "vocabulary": "Từ vựng",
    "flashcards": "Flashcard",
    "grammar": "Ngữ pháp",
    "speaking": "Luyện nói",
    "writing": "Luyện viết",
    "voice": "Hội thoại giọng nói",
    "custom": "Tự đặt",
}
STATUSES = ("planned", "done", "skipped")

MIN_MINUTES, MAX_MINUTES = 10, 180
EARLIEST_START = 5 * 60          # 05:00
LATEST_START = 23 * 60 + 30      # 23:30
MAX_WEEKS = 8
TITLE_MAX, NOTE_MAX = 120, 500
AUTO_COMPLETE_ANSWERS = 10
VN_TZID = "Asia/Ho_Chi_Minh"

_HHMM = re.compile(r"^(\d{1,2}):(\d{2})(?::\d{2})?$")


def activity_link(activity: str, part: Optional[int] = None, level: Optional[int] = None) -> str:
    if activity == "practice_level":
        if part and level:
            return f"/practice-by-level?part={part}&level={level}"
        return "/practice-by-level"
    return {
        "mock_test": "/mock-test",
        "listening": "/listening",
        "vocabulary": "/vocabulary",
        "flashcards": "/ai-flashcards",
        "grammar": "/grammar",
        "speaking": "/listening",
        "writing": "/assistant",
        "voice": "/assistant",
    }.get(activity, "/schedule")


# ----------------------------------------------------------------------------- small helpers
def to_date(value: Any) -> Optional[dt.date]:
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    if isinstance(value, str):
        try:
            return dt.date.fromisoformat(value.strip()[:10])
        except ValueError:
            return None
    return None


def to_minutes_of_day(value: Any) -> Optional[int]:
    """'HH:MM', datetime.time or the timedelta MySQL returns for TIME columns -> minutes since midnight."""
    if isinstance(value, dt.timedelta):
        return int(value.total_seconds() // 60) % (24 * 60)
    if isinstance(value, dt.time):
        return value.hour * 60 + value.minute
    if isinstance(value, str):
        m = _HHMM.match(value.strip())
        if m:
            h, mi = int(m.group(1)), int(m.group(2))
            if h < 24 and mi < 60:
                return h * 60 + mi
    return None


def hhmm(minutes_of_day: int) -> str:
    return f"{minutes_of_day // 60:02d}:{minutes_of_day % 60:02d}"


def time_text(value: Any) -> str:
    m = to_minutes_of_day(value)
    return hhmm(m) if m is not None else "00:00"


def _int_or_none(value: Any, lo: int, hi: int) -> Optional[int]:
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if lo <= n <= hi else None


def week_bounds(day: dt.date) -> Tuple[dt.date, dt.date]:
    monday = day - dt.timedelta(days=day.weekday())
    return monday, monday + dt.timedelta(days=6)


def completion_rate(sessions: Iterable[dict]) -> float:
    items = list(sessions)
    if not items:
        return 0.0
    return sum(1 for s in items if s.get("status") == "done") / len(items)


# ----------------------------------------------------------------------------- validation
def clean_session(*, activity: Any, start_time: Any, minutes: Any, part: Any = None, level: Any = None,
                  title: Any = "", note: Any = "") -> dict:
    """Validate one session; returns normalised fields or raises ValueError with a Vietnamese reason."""
    activity = str(activity or "").strip()
    if activity not in ACTIVITIES:
        raise ValueError("loại hoạt động không hợp lệ")
    start = to_minutes_of_day(start_time)
    if start is None:
        raise ValueError("giờ bắt đầu không hợp lệ")
    if not EARLIEST_START <= start <= LATEST_START:
        raise ValueError("giờ bắt đầu phải trong khoảng 05:00-23:30")
    try:
        mins = int(minutes)
    except (TypeError, ValueError):
        mins = 30
    mins = max(MIN_MINUTES, min(MAX_MINUTES, mins))
    p = _int_or_none(part, 1, 7)
    lv = _int_or_none(level, 1, 5)
    if activity == "practice_level" and (p is None or lv is None):
        raise ValueError("luyện theo Level cần Part 1-7 và Level 1-5")
    title = re.sub(r"\s+", " ", str(title or "")).strip()[:TITLE_MAX]
    if not title:
        title = f"Luyện Part {p} - Level {lv}" if activity == "practice_level" else ACTIVITY_LABELS[activity]
    note = str(note or "").strip()[:NOTE_MAX]
    return {"startTime": hhmm(start), "minutes": mins, "activity": activity, "part": p, "level": lv,
            "title": title, "note": note}


def _apply_day_rules(day_sessions: List[dict], daily_cap: int, label: str, warnings: List[str]) -> List[dict]:
    """Within one day: drop overlaps (earlier wins), then drop sessions beyond the daily minutes cap."""
    ordered = sorted(day_sessions, key=lambda s: to_minutes_of_day(s["startTime"]))
    kept: List[dict] = []
    end_prev = -1
    for s in ordered:
        start = to_minutes_of_day(s["startTime"])
        if start < end_prev:
            warnings.append(f"Đã bỏ buổi \"{s['title']}\" ({label} {s['startTime']}) vì trùng giờ với buổi khác.")
            continue
        kept.append(s)
        end_prev = start + s["minutes"]
    result: List[dict] = []
    total = 0
    for s in kept:
        if total + s["minutes"] > daily_cap:
            warnings.append(f"Đã bỏ buổi \"{s['title']}\" ({label} {s['startTime']}) vì vượt quá {daily_cap} phút học/ngày.")
            continue
        total += s["minutes"]
        result.append(s)
    return result


def daily_cap(daily_minutes: Any) -> int:
    try:
        d = int(daily_minutes)
    except (TypeError, ValueError):
        d = 30
    return max(60, 2 * d)


def normalize_plan(raw: dict, start_date: dt.date, daily_minutes: int) -> dict:
    """Turn the AI's weekly template into a validated, concrete plan. See docs/agents/study-schedule.md."""
    raw = raw if isinstance(raw, dict) else {}
    warnings: List[str] = []
    try:
        weeks = int(raw.get("weeks"))
    except (TypeError, ValueError):
        weeks = 4
    weeks = max(1, min(MAX_WEEKS, weeks))

    by_weekday: Dict[int, List[dict]] = {}
    items = raw.get("sessions")
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        weekday = _int_or_none(item.get("weekday"), 1, 7)
        if weekday is None:
            warnings.append("Đã bỏ một buổi học vì thứ trong tuần không hợp lệ.")
            continue
        try:
            s = clean_session(activity=item.get("activity"), start_time=item.get("start_time", item.get("startTime")),
                              minutes=item.get("minutes"), part=item.get("part"), level=item.get("level"),
                              title=item.get("title"), note=item.get("note"))
        except ValueError as exc:
            warnings.append(f"Đã bỏ một buổi học ({str(item.get('title') or item.get('activity') or '?')[:40]}): {exc}.")
            continue
        s["weekday"] = weekday
        by_weekday.setdefault(weekday, []).append(s)

    cap = daily_cap(daily_minutes)
    template: List[dict] = []
    for weekday in sorted(by_weekday):
        template.extend(_apply_day_rules(by_weekday[weekday], cap, f"thứ {weekday + 1}" if weekday < 7 else "Chủ nhật", warnings))

    monday, _ = week_bounds(start_date)
    sessions: List[dict] = []
    for w in range(weeks):
        for s in template:
            day = monday + dt.timedelta(days=7 * w + s["weekday"] - 1)
            if day < start_date:
                continue
            sessions.append({"date": day.isoformat(), "weekday": s["weekday"], "startTime": s["startTime"],
                             "minutes": s["minutes"], "activity": s["activity"], "part": s["part"],
                             "level": s["level"], "title": s["title"], "note": s["note"]})
    if not sessions:
        raise ValueError("Kế hoạch không có buổi học hợp lệ.")
    sessions.sort(key=lambda s: (s["date"], s["startTime"]))
    end_date = monday + dt.timedelta(days=7 * weeks - 1)
    title = re.sub(r"\s+", " ", str(raw.get("title") or "")).strip()[:120] or "Kế hoạch học TOEIC"
    summary = str(raw.get("summary_vi") or raw.get("summary") or "").strip()[:2000]
    return {"title": title, "summary": summary, "weeks": weeks, "startDate": start_date.isoformat(),
            "endDate": end_date.isoformat(), "sessions": sessions, "warnings": warnings}


# ----------------------------------------------------------------------------- auto completion
def auto_complete(sessions: Iterable[dict], activity_counts: Dict[Tuple[Any, int], int],
                  flashcard_review_dates: Iterable[Any], today: Optional[dt.date] = None,
                  speaking_dates: Iterable[Any] = (), listening_dates: Iterable[Any] = ()) -> List[str]:
    """Ids of planned sessions (date <= today) that the learner's real activity already satisfies.

    `speaking_dates`: days with a speaking session (shadowing); they complete `voice` and `speaking` sessions of that day.
    `listening_dates`: days with any Listening Practice progress (VN time); they complete `listening` sessions.
    """
    today = today or (dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date())
    counts: Dict[Tuple[dt.date, int], int] = {}
    for (d, part), n in (activity_counts or {}).items():
        day = to_date(d)
        if day is not None:
            counts[(day, int(part))] = counts.get((day, int(part)), 0) + int(n)
    reviewed = {to_date(d) for d in flashcard_review_dates or []}
    spoke = {to_date(d) for d in speaking_dates or []}
    listened = {to_date(d) for d in listening_dates or []}
    done: List[str] = []
    for s in sessions:
        if s.get("status") != "planned":
            continue
        day = to_date(s.get("date"))
        if day is None or day > today:
            continue
        if s.get("activity") == "practice_level" and s.get("part") is not None \
                and counts.get((day, int(s["part"])), 0) >= AUTO_COMPLETE_ANSWERS:
            done.append(s["id"])
        elif s.get("activity") == "flashcards" and day in reviewed:
            done.append(s["id"])
        elif s.get("activity") in ("voice", "speaking") and day in spoke:
            done.append(s["id"])
        elif s.get("activity") == "listening" and day in listened:
            done.append(s["id"])
    return done


# ----------------------------------------------------------------------------- reminders
def _naive(now: dt.datetime) -> dt.datetime:
    return now.replace(tzinfo=None) if now.tzinfo else now


def session_start(s: dict) -> Optional[dt.datetime]:
    day = to_date(s.get("date"))
    m = to_minutes_of_day(s.get("startTime"))
    if day is None or m is None:
        return None
    return dt.datetime.combine(day, dt.time(m // 60, m % 60))


def due_reminders(sessions: Iterable[dict], now_vn: dt.datetime, window_minutes: int = 15) -> List[dict]:
    """Planned sessions whose start lies in (now, now + window]."""
    now = _naive(now_vn)
    limit = now + dt.timedelta(minutes=window_minutes)
    out = []
    for s in sessions:
        if s.get("status") != "planned":
            continue
        start = session_start(s)
        if start is not None and now < start <= limit:
            out.append(s)
    return out


# ----------------------------------------------------------------------------- .ics
def ics_escape(text: str) -> str:
    return (str(text).replace("\\", "\\\\").replace(";", "\;").replace(",", "\\,")
            .replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n"))


def fold_line(line: str) -> List[str]:
    """RFC 5545 folding: at most 75 octets per physical line, never splitting a UTF-8 character."""
    parts: List[str] = []
    current = ""
    size = 0
    limit = 75
    for ch in line:
        n = len(ch.encode("utf-8"))
        if size + n > limit:
            parts.append(current)
            current, size, limit = " " + ch, 1 + n, 75
        else:
            current += ch
            size += n
    parts.append(current)
    return parts


def build_ics(sessions: Iterable[dict], now: Optional[dt.datetime] = None) -> str:
    now = now or dt.datetime.now(dt.timezone.utc)
    stamp = (now.astimezone(dt.timezone.utc) if now.tzinfo else now).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ilovetoeic//Study Schedule//VI", "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH", f"X-WR-CALNAME:{ics_escape('Thời khóa biểu ilovetoeic')}", f"X-WR-TIMEZONE:{VN_TZID}",
        "BEGIN:VTIMEZONE", f"TZID:{VN_TZID}", "BEGIN:STANDARD", "DTSTART:19700101T000000",
        "TZOFFSETFROM:+0700", "TZOFFSETTO:+0700", "TZNAME:ICT", "END:STANDARD", "END:VTIMEZONE",
    ]
    for s in sessions:
        day = to_date(s.get("date"))
        start = to_minutes_of_day(s.get("startTime"))
        if day is None or start is None:
            continue
        label = ACTIVITY_LABELS.get(s.get("activity"), "")
        desc = (s.get("note") or "").strip()
        if label:
            desc = f"{label}. {desc}".strip()
        lines += [
            "BEGIN:VEVENT",
            f"UID:{s['id']}@ilovetoeic",
            f"DTSTAMP:{stamp}",
            f"DTSTART;TZID={VN_TZID}:{day.strftime('%Y%m%d')}T{start // 60:02d}{start % 60:02d}00",
            f"DURATION:PT{int(s.get('minutes') or 30)}M",
            f"SUMMARY:{ics_escape(s.get('title') or label or 'Buổi học')}",
            f"DESCRIPTION:{ics_escape(desc)}",
            "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Sắp đến giờ học", "TRIGGER:-PT15M", "END:VALARM",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    out: List[str] = []
    for line in lines:
        out.extend(fold_line(line))
    return "\r\n".join(out) + "\r\n"
