import json
import math
import random
import re
import time
from typing import Any, Dict, List, Optional
from datetime import datetime, timedelta, timezone, date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.db import db
from app.security import VIETNAM_TZ, get_current_user, get_optional_current_user, get_vietnam_today
from app.services.xp_service import award_xp


router = APIRouter(prefix="/api/v1/listening", tags=["Listening Practice"])

# Scoped in-memory cache for categories to prevent DB load
_CATEGORIES_CACHE: Dict[str, Any] = {"data": None, "timestamp": 0}
CATEGORIES_CACHE_TTL = 300  # 5 minutes


class ProgressUpdateRequest(BaseModel):
    set_id: str
    mode: str = Field("dictation", pattern="^[a-z_]{1,30}$")
    sentence_id: str = Field("", max_length=100)
    sentence_index: int = 0
    completed: bool = True
    score: int = 10
    hint_count: int = 0
    # Gỡ một câu khỏi danh sách đã hoàn thành ("làm lại câu này"). `completed:false, score:0` KHÔNG kèm reset là lưu vị trí.
    reset: bool = False


class SaveNoteRequest(BaseModel):
    sentence_id: Optional[str] = None
    word: str = Field(min_length=1, max_length=200)
    note: str = Field(min_length=1, max_length=1000)


def check_is_pro_user(user: Optional[Dict[str, Any]]) -> bool:
    # Hệ thống mở khóa toàn bộ tính năng cho mọi người dùng
    return True



# ---------------------------------------------------------------------------
# Luyện nghe v2: phân loại bài, tiến độ 5 kỹ năng, "Ôn lại", tổng quan (docs/agents/listening-v2.md)
# ---------------------------------------------------------------------------
_ETS_ID_RE = re.compile(r"^set-\d+-t\d+-p(\d+)$")
_ETS_ID_SQL = "^set-[0-9]+-t[0-9]+-p[0-9]+$"
SHADOW_MODE = "shadowing"
CHOOSE_MODES = ("mean_select", "word_select", "listen_check")
SKILL_MODES = {"shadowing": ("shadowing",), "dictation": ("dictation",), "choose": CHOOSE_MODES,
               "copy": ("transcribe",), "full": ("listen_full",)}
WEAK_SHADOW_BELOW = 50      # thang 0-100
WEAK_OTHER_BELOW = 5        # thang 1-10
REVIEW_AFTER_DAYS = 2
DAILY_GOAL = 20
STREAK_LOOKBACK_DAYS = 365
LIBRARY_KINDS = ("ets", "video", "podcast", "other")


# Thumbnail of a lesson: its own cover, else (YouTube lessons published without one) the picture YouTube shows for the video.
_YT_WATCH_RE = re.compile(r"^https://www\.youtube\.com/watch\?v=([A-Za-z0-9_-]{11})$")
COVER_SQL = (
    "COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN "
    "(SELECT ls.video_url FROM listening_sentences ls WHERE ls.set_id = s.id AND ls.video_url IS NOT NULL LIMIT 1) END)"
)


def cover_url(value: Any) -> str:
    """`cover_image` as stored, or a YouTube watch link (from COVER_SQL) turned into YouTube's thumbnail address."""
    text = str(value or "")
    match = _YT_WATCH_RE.match(text)
    return f"https://i.ytimg.com/vi/{match.group(1)}/hqdefault.jpg" if match else text


def set_kind(set_id: str, has_video: Any) -> str:
    if has_video:
        return "video"
    if str(set_id or "").startswith("studio-"):
        return "podcast"
    if _ETS_ID_RE.match(str(set_id or "")):
        return "ets"
    return "other"


def set_part(set_id: str, part_col: Any) -> Optional[int]:
    """Part 1-4 của bài ETS (ưu tiên id `set-<năm>-t<n>-p<m>`, rồi cột part). Bài Xưởng/khác: None."""
    sid = str(set_id or "")
    m = _ETS_ID_RE.match(sid)
    if m:
        n = int(m.group(1))
        return n if 1 <= n <= 4 else None
    if sid.startswith("studio-"):
        return None
    mm = re.search(r"([1-4])\s*$", str(part_col or ""))
    return int(mm.group(1)) if mm else None


def _json_obj(raw: Any, default: Any) -> Any:
    if raw is None:
        return default
    if isinstance(raw, (dict, list)):
        return raw
    try:
        val = json.loads(raw)
    except (TypeError, ValueError):
        return default
    return val if isinstance(val, type(default)) else default


def _as_utc(value: Any) -> Optional[datetime]:
    """Datetime/ISO từ DB (UTC, không tz) -> datetime có tz UTC; hỏng -> None."""
    if value is None or value == "":
        return None
    if not isinstance(value, datetime):
        try:
            value = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _vn_day(value: Any) -> Optional[date]:
    dt = _as_utc(value)
    return dt.astimezone(VIETNAM_TZ).date() if dt else None


def _iso(value: Any) -> Optional[str]:
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value) if value else None


def _entry_score(entry: Any) -> Optional[float]:
    if not isinstance(entry, dict):
        return None
    try:
        return float(entry.get("score"))
    except (TypeError, ValueError):
        return None


def _weak_sentence_ids(mode: str, scores: Dict[str, Any]) -> set:
    limit = WEAK_SHADOW_BELOW if mode == SHADOW_MODE else WEAK_OTHER_BELOW
    weak = set()
    for sid, entry in scores.items():
        sc = _entry_score(entry)
        if sc is not None and sc < limit:
            weak.add(sid)
    return weak


def _row_stat(row: Dict[str, Any]) -> Dict[str, Any]:
    scores = _json_obj(row.get("sentence_scores"), {})
    completed = _json_obj(row.get("completed_sentences"), [])
    best_vals = [v for v in (_entry_score(e) for e in scores.values()) if v is not None]
    rate = 0.0
    try:
        rate = max(0.0, min(1.0, float(row.get("completion_rate") or 0) / 100.0))
    except (TypeError, ValueError):
        pass
    return {"rate": round(rate, 4), "done": len(completed),
            "best": (int(max(best_vals)) if best_vals else None), "scores": scores}


def build_mode_progress(rows: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """5 kỹ năng từ các dòng tiến độ (mode) của một bộ bài. `choose` lấy mode có rate cao nhất."""
    by_mode = {r.get("mode"): _row_stat(r) for r in rows}
    out: Dict[str, Dict[str, Any]] = {}
    for skill, modes in SKILL_MODES.items():
        stats = [by_mode[m] for m in modes if m in by_mode]
        pick = max(stats, key=lambda x: (x["rate"], x["done"])) if stats else None
        out[skill] = ({"rate": pick["rate"], "done": pick["done"], "best": pick["best"]}
                      if pick else {"rate": 0, "done": 0, "best": None})
    return out


def review_info(rows: List[Dict[str, Any]], today: Optional[date] = None) -> Dict[str, Any]:
    """Câu yếu (Shadowing < 50/100, chế độ khác < 5/10) và có cần ôn lại (lần luyện gần nhất cách >= 2 ngày VN)."""
    today = today or get_vietnam_today()
    weak: set = set()
    last: Optional[datetime] = None
    for r in rows:
        weak |= _weak_sentence_ids(r.get("mode"), _json_obj(r.get("sentence_scores"), {}))
        dt = _as_utc(r.get("last_studied_at"))
        if dt and (last is None or dt > last):
            last = dt
    needs = False
    if weak and last is not None:
        needs = (today - last.astimezone(VIETNAM_TZ).date()).days >= REVIEW_AFTER_DAYS
    return {"needsReview": needs, "weakCount": len(weak)}


def _latest_row(rows: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    best, best_dt = None, None
    for r in rows:
        dt = _as_utc(r.get("last_studied_at"))
        if dt and (best_dt is None or dt > best_dt):
            best, best_dt = r, dt
    return best


def _normalize_part_filter(part: Optional[str]) -> Optional[str]:
    if not part or not part.strip() or part.strip().lower() == "all":
        return None
    m = re.search(r"([1-4])\s*$", part.strip())
    return f"Part {m.group(1)}" if m else part.strip()


def _kind_clause(kind: str) -> Optional[str]:
    if kind == "video":
        return "s.has_video = 1"
    if kind == "podcast":
        return "(s.has_video = 0 AND LEFT(s.id, 7) = 'studio-')"
    if kind == "ets":
        return f"(s.has_video = 0 AND s.id REGEXP '{_ETS_ID_SQL}')"
    if kind == "other":
        return f"(s.has_video = 0 AND LEFT(s.id, 7) <> 'studio-' AND s.id NOT REGEXP '{_ETS_ID_SQL}')"
    return None


def _group_by_set(rows: List[Dict[str, Any]]) -> Dict[str, List[Dict[str, Any]]]:
    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for r in rows:
        if r.get("set_id") is not None:
            grouped.setdefault(r["set_id"], []).append(r)
    return grouped


@router.get("/categories")
def get_listening_categories(response: Response):
    """Lấy danh sách các category luyện nghe động từ DB."""
    now = time.time()
    if _CATEGORIES_CACHE["data"] and (now - _CATEGORIES_CACHE["timestamp"] < CATEGORIES_CACHE_TTL):
        response.headers["Cache-Control"] = "public, max-age=180, stale-while-revalidate=300"
        return _CATEGORIES_CACHE["data"]

    categories = db.fetch_all("""
        SELECT c.id, c.name, c.description, c.icon, c.order_index,
               COUNT(s.id) AS set_count
        FROM listening_categories c
        LEFT JOIN listening_sets s ON s.category_id = c.id
               AND NOT (LEFT(c.id, 4) = 'ets-' AND LEFT(s.id, 7) = 'studio-')
        GROUP BY c.id, c.name, c.description, c.icon, c.order_index
        ORDER BY c.order_index ASC
    """)

    # Tổng số bộ đề cho category "all"
    total_sets = db.fetch_one("SELECT COUNT(*) AS total FROM listening_sets")
    total_count = int(total_sets["total"]) if total_sets else 0

    for cat in categories:
        if cat["id"] == "all":
            cat["set_count"] = total_count
        else:
            cat["set_count"] = int(cat.get("set_count") or 0)

    result = {
        "success": True,
        "categories": categories,
    }
    _CATEGORIES_CACHE["data"] = result
    _CATEGORIES_CACHE["timestamp"] = now
    return result


@router.get("/tests-summary")
def get_listening_tests_summary(
    year: int = Query(2026),
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Lấy danh sách 10 đề thi ETS của năm (mặc định 2026) kèm thống kê số bài,
    số câu, phân bổ theo Part, và tiến độ hoàn thành của người dùng.
    """
    user_id = user["id"] if user else None
    category_id = f"ets-{year}"

    sql = """
        SELECT 
            CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(s.id, '-t', -1), '-', 1) AS UNSIGNED) AS test_number,
            COUNT(s.id) AS set_count,
            COALESCE(SUM(s.sentence_count), 0) AS sentence_count,
            SUM(CASE WHEN s.part = 'Part 1' THEN 1 ELSE 0 END) AS part1_count,
            SUM(CASE WHEN s.part = 'Part 2' THEN 1 ELSE 0 END) AS part2_count,
            SUM(CASE WHEN s.part = 'Part 3' THEN 1 ELSE 0 END) AS part3_count,
            SUM(CASE WHEN s.part = 'Part 4' THEN 1 ELSE 0 END) AS part4_count,
            COUNT(CASE WHEN p.completion_rate >= 100 THEN 1 END) AS completed_sets,
            ROUND(AVG(COALESCE(p.completion_rate, 0)), 1) AS completion_rate
        FROM listening_sets s
        LEFT JOIN user_listening_progress p 
            ON p.set_id = s.id AND p.user_id = ? AND p.mode = 'dictation'
        WHERE s.category_id = ?
          AND s.id REGEXP '^set-[0-9]+-t[0-9]+-'
        GROUP BY test_number
        ORDER BY test_number ASC
    """
    rows = db.fetch_all(sql, (user_id or "ANONYMOUS_USER", category_id), use_cache=False)

    tests = []
    for r in rows:
        test_num = int(r["test_number"])
        tests.append({
            "testNumber": test_num,
            "title": f"Test {test_num}",
            "year": year,
            "setCount": int(r["set_count"]),
            "sentenceCount": int(r["sentence_count"]),
            "partCounts": {
                "part1": int(r["part1_count"]),
                "part2": int(r["part2_count"]),
                "part3": int(r["part3_count"]),
                "part4": int(r["part4_count"]),
            },
            "completedSets": int(r["completed_sets"]),
            "completionRate": float(r["completion_rate"] or 0.0),
        })

    return {
        "success": True,
        "year": year,
        "tests": tests,
    }


@router.get("/sets")
def get_listening_sets(
    view_mode: str = Query("study", pattern="^(study|difficulty|needs_review|progress)$"),
    category_id: Optional[str] = Query(None),
    test_number: Optional[int] = Query(None),
    part: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    uncompleted_only: bool = Query(False),
    continue_only: bool = Query(False),
    kind: Optional[str] = Query(None, pattern="^(all|ets|video|podcast|other)$"),
    status: Optional[str] = Query(None, pattern="^(all|learning|new|done|review)$"),
    sort: Optional[str] = Query(None, pattern="^(suggested|recent|difficulty|title)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Lấy danh sách các bộ đề luyện nghe theo bộ lọc, chế độ xem và tiến độ của học viên (có phân trang).
    Mọi bộ lọc/sắp xếp chạy phía server trước khi phân trang, `total` đúng với bộ lọc.
    """
    user_id = user["id"] if user else None

    # Base WHERE clauses
    where_clauses = ["1=1"]
    where_params: List[Any] = []

    # Filter category
    if category_id and category_id != "all":
        if category_id == "part1-photographs":
            where_clauses.append("(s.category_id = ? OR (s.part = 'Part 1' AND LEFT(s.id, 7) <> 'studio-'))")
            where_params.append(category_id)
        elif category_id == "part2-q-and-a":
            where_clauses.append("(s.category_id = ? OR (s.part = 'Part 2' AND LEFT(s.id, 7) <> 'studio-'))")
            where_params.append(category_id)
        elif category_id == "part3-conversations":
            where_clauses.append("(s.category_id = ? OR (s.part = 'Part 3' AND LEFT(s.id, 7) <> 'studio-'))")
            where_params.append(category_id)
        elif category_id == "part4-talks":
            where_clauses.append("(s.category_id = ? OR (s.part = 'Part 4' AND LEFT(s.id, 7) <> 'studio-'))")
            where_params.append(category_id)
        else:
            where_clauses.append("s.category_id = ?")
            where_params.append(category_id)
            if category_id.startswith("ets-"):
                where_clauses.append("LEFT(s.id, 7) <> 'studio-'")  # bài Xưởng không phải một Part ETS

    # Filter test number (e.g. Test 1 to Test 10)
    if test_number is not None:
        where_clauses.append("s.id LIKE ?")
        where_params.append(f"set-%-t{test_number}-%")

    # Filter part (Part 1, Part 2, Part 3, Part 4)
    part_value = _normalize_part_filter(part)
    if part_value:
        where_clauses.append("s.part = ? AND LEFT(s.id, 7) <> 'studio-'")  # bài Xưởng có Part giả, không tính
        where_params.append(part_value)

    if kind and kind != "all":
        where_clauses.append(_kind_clause(kind))

    # Trạng thái học: dựa trên tiến độ cao nhất của bộ bài ở mọi chế độ (pa)
    if status == "learning":
        where_clauses.append("pa.mx > 0 AND pa.mx < 100")
    elif status == "new":
        where_clauses.append("(pa.set_id IS NULL OR pa.mx <= 0)")
    elif status == "done":
        where_clauses.append("pa.mx >= 100")
    elif status == "review":
        if user_id:
            review_rows = db.fetch_all(
                "SELECT set_id, mode, sentence_scores, last_studied_at FROM user_listening_progress WHERE user_id = ?",
                (user_id,), use_cache=False)
            today = get_vietnam_today()
            ids = [sid for sid, rs in _group_by_set(review_rows).items() if review_info(rs, today)["needsReview"]]
        else:
            ids = []
        if ids:
            where_clauses.append("s.id IN (" + ",".join(["?"] * len(ids)) + ")")
            where_params.extend(ids)
        else:
            where_clauses.append("1 = 0")

    # Filter search
    if search and search.strip():
        term = f"%{search.strip()}%"
        where_clauses.append("(s.title LIKE ? OR s.description LIKE ?)")
        where_params.extend([term, term])

    # Filter uncompleted_only
    if uncompleted_only:
        where_clauses.append("(p.completion_rate IS NULL OR p.completion_rate < 100)")

    # Bài đang học dở (Shadowing hoặc Nghe chép), dùng cho dải "Tiếp tục học"
    if continue_only:
        where_clauses.append(
            "((p.completion_rate > 0 AND p.completion_rate < 100) "
            "OR (ps.completion_rate > 0 AND ps.completion_rate < 100))"
        )

    # Filter by view mode
    if view_mode == "needs_review":
        if user_id:
            where_clauses.append("(p.completion_rate > 0 AND (p.completion_rate < 100 OR p.last_studied_at < DATE_SUB(NOW(), INTERVAL 3 DAY)))")
        else:
            where_clauses.append("s.difficulty IN ('medium', 'hard')")

    where_sql = " AND ".join(where_clauses)
    base_join = """
        FROM listening_sets s
        JOIN listening_categories c ON c.id = s.category_id
        LEFT JOIN user_listening_progress p 
          ON p.set_id = s.id AND p.user_id = ? AND p.mode = 'dictation'
        LEFT JOIN user_listening_progress ps
          ON ps.set_id = s.id AND ps.user_id = ? AND ps.mode = 'shadowing'
        LEFT JOIN (
            SELECT set_id, MAX(completion_rate) AS mx, MAX(last_studied_at) AS la
            FROM user_listening_progress WHERE user_id = ? GROUP BY set_id
        ) pa ON pa.set_id = s.id
    """
    join_user = user_id or "ANONYMOUS_USER"
    count_params = [join_user, join_user, join_user] + where_params

    # 1. Count query for total matched items
    count_sql = f"SELECT COUNT(*) AS total {base_join} WHERE {where_sql}"
    total_row = db.fetch_one(count_sql, tuple(count_params))
    total_count = int(total_row["total"]) if total_row else 0

    # 2. Sorting
    if sort == "suggested":
        order_sql = (
            " ORDER BY CASE WHEN pa.mx > 0 AND pa.mx < 100 THEN 0 WHEN pa.mx IS NULL OR pa.mx <= 0 THEN 1 ELSE 2 END ASC, "
            "CASE WHEN pa.mx > 0 AND pa.mx < 100 THEN UNIX_TIMESTAMP(pa.la) END DESC, s.order_index ASC, s.created_at DESC"
        )
    elif sort == "recent":
        order_sql = " ORDER BY (pa.la IS NULL) ASC, pa.la DESC, s.order_index ASC"
    elif sort == "difficulty":
        order_sql = " ORDER BY s.difficulty_level ASC, s.order_index ASC"
    elif sort == "title":
        order_sql = " ORDER BY s.title ASC, s.order_index ASC"
    elif view_mode == "difficulty":
        order_sql = " ORDER BY s.difficulty_level ASC, s.order_index ASC"
    elif view_mode == "progress":
        order_sql = " ORDER BY COALESCE(p.completion_rate, 0) DESC, s.order_index ASC"
    elif view_mode == "needs_review":
        order_sql = " ORDER BY COALESCE(p.completion_rate, 0) ASC, p.last_studied_at ASC, s.order_index ASC"
    elif continue_only:
        order_sql = (
            " ORDER BY GREATEST(COALESCE(p.last_studied_at, '1970-01-01'), "
            "COALESCE(ps.last_studied_at, '1970-01-01')) DESC, s.order_index ASC"
        )
    else:  # 'study' default
        order_sql = " ORDER BY s.order_index ASC, s.created_at DESC"

    # 3. Data query with LIMIT and OFFSET
    offset = (page - 1) * page_size
    data_sql = f"""
        SELECT s.id, s.category_id, s.title, s.description, s.part, s.difficulty,
               s.difficulty_level, s.audio_url,
               s.is_pro, s.has_video, s.video_source_type, COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN (SELECT yv.video_url FROM listening_sentences yv WHERE yv.set_id = s.id AND yv.video_url IS NOT NULL LIMIT 1) END) AS cover_image,
               s.sentence_count, s.order_index, s.created_at,
               c.name AS category_name,
               COALESCE(p.completion_rate, 0) AS completion_rate,
               COALESCE(p.current_sentence_index, 0) AS last_sentence_index,
               p.total_score,
               p.last_studied_at,
               COALESCE(ps.completion_rate, 0) AS shadow_completion_rate,
               ps.current_sentence_index AS shadow_sentence_index,
               ps.last_studied_at AS shadow_last_studied_at,
               CASE
                   WHEN p.completion_rate >= 100 THEN 'completed'
                   WHEN p.completion_rate > 0 THEN 'in_progress'
                   ELSE 'not_started'
               END AS progress_status,
               CASE 
                   WHEN p.notes IS NOT NULL THEN JSON_LENGTH(p.notes)
                   ELSE 0
               END AS notes_count,
               (SELECT MAX(COALESCE(ls.end_time, ls.start_time)) FROM listening_sentences ls
                 WHERE ls.set_id = s.id) AS duration_s
        {base_join}
        WHERE {where_sql}
        {order_sql}
        LIMIT ? OFFSET ?
    """
    data_params = [join_user, join_user, join_user] + where_params + [page_size, offset]
    sets = db.fetch_all(data_sql, tuple(data_params))

    # Tiến độ mọi chế độ của các bộ trong trang: MỘT truy vấn gộp (không N+1).
    page_progress: Dict[str, List[Dict[str, Any]]] = {}
    if user_id and sets:
        ids = [r["id"] for r in sets]
        page_progress = _group_by_set(db.fetch_all(
            "SELECT set_id, mode, current_sentence_index, completed_sentences, sentence_scores, completion_rate, "
            "last_studied_at FROM user_listening_progress WHERE user_id = ? AND set_id IN ("
            + ",".join(["?"] * len(ids)) + ")",
            tuple([user_id] + ids), use_cache=False))
    today_vn = get_vietnam_today()

    # Format output
    formatted = []
    for row in sets:
        prog_rows = page_progress.get(row["id"], [])
        latest = _latest_row(prog_rows)
        latest_at = _iso(latest.get("last_studied_at")) if latest else None
        review = review_info(prog_rows, today_vn)
        duration = row.get("duration_s")
        formatted.append({
            "id": row["id"],
            "categoryId": row["category_id"],
            "categoryName": row["category_name"],
            "title": row["title"],
            "description": row["description"] or "",
            "part": set_part(row["id"], row["part"]),  # v2: số 1-4 (ETS) hoặc null; không còn chuỗi "Part 3"
            "difficulty": row["difficulty"],
            "difficultyLevel": int(row.get("difficulty_level") or 3),
            "audioUrl": row.get("audio_url") or "",
            "isPro": False,
            "isLocked": False,
            "hasVideo": bool(row["has_video"]),
            "videoSourceType": row["video_source_type"],
            "coverImage": cover_url(row["cover_image"]),
            "sentenceCount": int(row["sentence_count"]),
            "orderIndex": int(row["order_index"]),
            "kind": set_kind(row["id"], row["has_video"]),
            "durationS": round(float(duration), 1) if duration else None,
            "noteCount": int(row.get("notes_count") or 0),
            "modeProgress": build_mode_progress(prog_rows),
            "lastMode": latest.get("mode") if latest else None,
            "needsReview": review["needsReview"],
            "weakCount": review["weakCount"],
            "completionRate": round(float(row.get("completion_rate") or 0), 1),
            "lastSentenceIndex": int(latest.get("current_sentence_index") or 0) if latest else None,
            "progressStatus": row.get("progress_status") or "not_started",
            "notesCount": int(row.get("notes_count") or 0),
            "lastStudiedAt": latest_at or (_iso(row.get("last_studied_at")) if row.get("last_studied_at") else None),
            "shadowingRate": round(float(row.get("shadow_completion_rate") or 0), 1),
            "shadowingSentenceIndex": int(row.get("shadow_sentence_index") or 0),
            "shadowingLastStudiedAt": row["shadow_last_studied_at"].isoformat() if isinstance(row.get("shadow_last_studied_at"), datetime) else str(row.get("shadow_last_studied_at") or "") or None,
        })

    total_pages = math.ceil(total_count / page_size) if page_size > 0 else 1
    total_pages = max(1, total_pages)

    return {
        "success": True,
        "viewMode": view_mode,
        "total": total_count,
        "page": page,
        "pageSize": page_size,
        "totalPages": total_pages,
        "sets": formatted,
    }



def _activity_days(rows: List[Dict[str, Any]]) -> Dict[date, int]:
    """Ngày VN -> số câu đạt (completedAt). Ngày chỉ có `last_studied_at` vẫn có mặt với giá trị 0."""
    days: Dict[date, int] = {}
    for r in rows:
        for entry in _json_obj(r.get("sentence_scores"), {}).values():
            if isinstance(entry, dict):
                d = _vn_day(entry.get("completedAt"))
                if d:
                    days[d] = days.get(d, 0) + 1
        d = _vn_day(r.get("last_studied_at"))
        if d:
            days.setdefault(d, 0)
    return days


def compute_streak(active: set, today: date) -> int:
    day = today if today in active else today - timedelta(days=1)
    streak = 0
    while day in active and streak < STREAK_LOOKBACK_DAYS:
        streak += 1
        day -= timedelta(days=1)
    return streak


def build_summary(rows: List[Dict[str, Any]], today: Optional[date] = None) -> Dict[str, Any]:
    today = today or get_vietnam_today()
    days = _activity_days(rows)
    active = set(days)
    week = [{"date": (today - timedelta(days=i)).isoformat(), "done": (today - timedelta(days=i)) in active}
            for i in range(6, -1, -1)]

    counts_sets: Dict[str, set] = {k: set() for k in SKILL_MODES}
    mode_to_skill = {m: k for k, ms in SKILL_MODES.items() for m in ms}
    resume_row, resume_dt = None, None
    for r in rows:
        skill = mode_to_skill.get(r.get("mode"))
        scores = _json_obj(r.get("sentence_scores"), {})
        stat = _row_stat(r)
        if skill and (stat["rate"] > 0 or stat["done"] > 0 or scores):
            counts_sets[skill].add(r["set_id"])
        idx = int(r.get("current_sentence_index") or 0)
        dt = _as_utc(r.get("last_studied_at"))
        if dt and stat["rate"] < 1 and (stat["rate"] > 0 or scores or idx > 0) and (resume_dt is None or dt > resume_dt):
            resume_row, resume_dt = r, dt

    resume = None
    if resume_row and resume_row.get("title") is not None:
        stat = _row_stat(resume_row)
        resume = {
            "setId": resume_row["set_id"], "title": resume_row["title"], "mode": resume_row["mode"],
            "sentenceIndex": int(resume_row.get("current_sentence_index") or 0),
            "total": int(resume_row.get("sentence_count") or 0), "rate": stat["rate"],
            "hasVideo": bool(resume_row.get("has_video")), "coverImage": cover_url(resume_row.get("cover_image")) or None,
            "lastStudiedAt": _iso(resume_row.get("last_studied_at")),
        }
    review_count = sum(1 for rs in _group_by_set(rows).values() if review_info(rs, today)["needsReview"])
    return {
        "todayDone": days.get(today, 0), "dailyGoal": DAILY_GOAL, "streakDays": compute_streak(active, today),
        "week": week, "resume": resume,
        "counts": {k: len(v) for k, v in counts_sets.items()}, "reviewCount": review_count,
    }


@router.get("/summary")
def get_listening_summary(user: Dict[str, Any] = Depends(get_current_user)):
    """Tổng quan thư viện: mục tiêu hôm nay, chuỗi ngày, tuần, "Tiếp tục", số bộ theo kỹ năng, số bộ cần ôn."""
    rows = db.fetch_all("""
        SELECT p.set_id, p.mode, p.current_sentence_index, p.completed_sentences, p.sentence_scores,
               p.completion_rate, p.last_studied_at,
               s.title, s.has_video, COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN (SELECT yv.video_url FROM listening_sentences yv WHERE yv.set_id = s.id AND yv.video_url IS NOT NULL LIMIT 1) END) AS cover_image, s.sentence_count
        FROM user_listening_progress p
        JOIN listening_sets s ON s.id = p.set_id
        WHERE p.user_id = ?
    """, (user["id"],), use_cache=False)
    return {"success": True, **build_summary(rows)}


@router.get("/mix-random")
def get_mix_random(
    count: int = Query(6, ge=2, le=20),
    video_ratio: float = Query(0.5, ge=0.0, le=1.0),
    exclude_ids: Optional[str] = Query(None),
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Tạo tổ hợp bộ đề ngẫu nhiên theo tỉ lệ video/audio cấu hình được và hỗ trợ đổi bộ khác không lặp.
    """
    exclude_list = [x.strip() for x in exclude_ids.split(",") if x.strip()] if exclude_ids else []
    
    target_video = int(round(count * video_ratio))
    target_audio = count - target_video

    is_pro = check_is_pro_user(user)

    def fetch_pool(has_video: Optional[int], limit: int, exclude: List[str]):
        query = """
            SELECT s.id, s.category_id, s.title, s.description, s.part, s.difficulty,
                   s.difficulty_level, s.audio_url,
                   s.is_pro, s.has_video, s.video_source_type, COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN (SELECT yv.video_url FROM listening_sentences yv WHERE yv.set_id = s.id AND yv.video_url IS NOT NULL LIMIT 1) END) AS cover_image,
                   s.sentence_count, s.order_index, c.name AS category_name
            FROM listening_sets s
            JOIN listening_categories c ON c.id = s.category_id
            WHERE 1=1
        """
        p: List[Any] = []
        if has_video is not None:
            query += " AND s.has_video = ?"
            p.append(has_video)
        if exclude:
            placeholders = ",".join(["?"] * len(exclude))
            query += f" AND s.id NOT IN ({placeholders})"
            p.extend(exclude)
        query += " ORDER BY RAND() LIMIT ?"
        p.append(limit)
        return db.fetch_all(query, tuple(p))

    # Try to fetch with exclusion first
    video_sets = fetch_pool(1, target_video, exclude_list)
    audio_sets = fetch_pool(0, target_audio, exclude_list)

    # If not enough due to exclusion, fallback without exclusion to fill quota
    if len(video_sets) < target_video:
        extra_v = fetch_pool(1, target_video - len(video_sets), [s["id"] for s in video_sets])
        video_sets.extend(extra_v)

    if len(audio_sets) < target_audio:
        extra_a = fetch_pool(0, target_audio - len(audio_sets), [s["id"] for s in audio_sets])
        audio_sets.extend(extra_a)

    # Kho video hoặc audio có thể quá ít để đủ hạn ngạch: bù từ bất kỳ bộ nào còn lại cho đủ `count`.
    combined = video_sets + audio_sets
    if len(combined) < count:
        taken = [s["id"] for s in combined]
        fill = fetch_pool(None, count - len(combined), taken + exclude_list)
        if len(fill) < count - len(combined):
            fill.extend(fetch_pool(None, count - len(combined) - len(fill), taken + [s["id"] for s in fill]))
        combined.extend(fill)
    random.shuffle(combined)

    formatted = []
    for row in combined:
        formatted.append({
            "id": row["id"],
            "categoryId": row["category_id"],
            "categoryName": row["category_name"],
            "title": row["title"],
            "description": row["description"] or "",
            "part": row["part"],
            "difficulty": row["difficulty"],
            "difficultyLevel": int(row.get("difficulty_level") or 3),
            "audioUrl": row.get("audio_url") or "",
            "isPro": False,
            "isLocked": False,
            "hasVideo": bool(row["has_video"]),
            "videoSourceType": row["video_source_type"],
            "coverImage": cover_url(row["cover_image"]),
            "sentenceCount": int(row["sentence_count"]),
            "orderIndex": int(row["order_index"]),
            "completionRate": 0,
            "progressStatus": "not_started",
        })

    return {
        "success": True,
        "total": len(formatted),
        "videoCount": len([s for s in formatted if s["hasVideo"]]),
        "audioCount": len([s for s in formatted if not s["hasVideo"]]),
        "sets": formatted,
    }


@router.get("/sets/{set_id}")
def get_listening_set_detail(
    set_id: str,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Lấy thông tin chi tiết bộ đề và danh sách toàn bộ các câu trong bộ đề.
    Kiểm tra quyền truy cập Pro nếu bộ đề là Pro-only.
    """
    set_data = db.fetch_one("""
        SELECT s.*, c.name AS category_name
        FROM listening_sets s
        JOIN listening_categories c ON c.id = s.category_id
        WHERE s.id = ?
    """, (set_id,))

    if not set_data:
        raise HTTPException(status_code=404, detail="Không tìm thấy bộ đề luyện nghe này.")

    # Lấy danh sách câu
    sentences_raw = db.fetch_all("""
        SELECT id, order_index, group_index, audio_url, image_url, video_url, start_time, end_time,
               text, words, words_to_fill, translation_vi, phonetic_us, distractors, check_options
        FROM listening_sentences
        WHERE set_id = ?
        ORDER BY order_index ASC
    """, (set_id,))

    sentences = []
    for s in sentences_raw:
        words_fill = json.loads(s["words_to_fill"]) if isinstance(s["words_to_fill"], str) else (s["words_to_fill"] or [])
        word_timestamps = json.loads(s["words"]) if isinstance(s.get("words"), str) else (s.get("words") or [])
        distractors = json.loads(s["distractors"]) if isinstance(s["distractors"], str) else (s["distractors"] or [])
        check_opts = json.loads(s["check_options"]) if isinstance(s["check_options"], str) else (s["check_options"] or {})

        # Defensive sanitize of option letter prefix from text and words
        raw_text = s["text"] or ""
        clean_text = re.sub(r'^(?:\([A-D]\)|\[[A-D]\]|[A-D][\.\:\)])\s*', '', raw_text, flags=re.IGNORECASE).strip()

        clean_words = word_timestamps
        if clean_words and re.match(r'^(?:\([A-D]\)|\[[A-D]\]|[A-D][\.\:\)]?)$', clean_words[0].get("word", "").strip(), re.IGNORECASE):
            clean_words = clean_words[1:]

        if check_opts and "display_text" in check_opts:
            check_opts["display_text"] = re.sub(r'^(?:\([A-D]\)|\[[A-D]\]|[A-D][\.\:\)])\s*', '', check_opts["display_text"], flags=re.IGNORECASE).strip()

        sentences.append({
            "id": s["id"],
            "orderIndex": int(s["order_index"]),
            "groupIndex": int(s.get("group_index") or 1),
            "audioUrl": s.get("audio_url") or set_data.get("audio_url") or "",
            "imageUrl": s.get("image_url") or set_data.get("cover_image") or "",
            "videoUrl": s["video_url"],
            "startTime": float(s.get("start_time") or 0.0),
            "endTime": float(s["end_time"]) if s.get("end_time") is not None else None,
            "text": clean_text,
            "words": clean_words,
            "wordsToFill": words_fill,
            "translationVi": s["translation_vi"],
            "phoneticUs": s.get("phonetic_us") or "",
            "distractors": distractors,
            "checkOptions": check_opts,
        })

    # Lấy tiến độ của user nếu đã đăng nhập
    user_progress = {}
    if user:
        progress_rows = db.fetch_all("""
            SELECT mode, current_sentence_index, completed_sentences, sentence_scores,
                   completion_rate, total_score, total_hints_used, notes, last_studied_at
            FROM user_listening_progress
            WHERE user_id = ? AND set_id = ?
        """, (user["id"], set_id))

        for p in progress_rows:
            completed = json.loads(p["completed_sentences"]) if isinstance(p["completed_sentences"], str) else (p["completed_sentences"] or [])
            scores = json.loads(p["sentence_scores"]) if isinstance(p["sentence_scores"], str) else (p["sentence_scores"] or {})
            notes = json.loads(p["notes"]) if isinstance(p["notes"], str) else (p["notes"] or [])

            user_progress[p["mode"]] = {
                "currentSentenceIndex": int(p["current_sentence_index"]),
                "completedSentences": completed,
                "sentenceScores": scores,
                "completionRate": round(float(p["completion_rate"]), 1),
                "totalScore": int(p["total_score"]),
                "totalHintsUsed": int(p["total_hints_used"]),
                "notes": notes,
                "lastStudiedAt": p["last_studied_at"].isoformat() if isinstance(p["last_studied_at"], datetime) else str(p["last_studied_at"]),
            }

    return {
        "success": True,
        "set": {
            "id": set_data["id"],
            "categoryId": set_data["category_id"],
            "categoryName": set_data["category_name"],
            "title": set_data["title"],
            "description": set_data["description"] or "",
            "part": set_data["part"],
            "difficulty": set_data["difficulty"],
            "difficultyLevel": int(set_data.get("difficulty_level") or 3),
            "audioUrl": set_data.get("audio_url") or "",
            "isPro": False,
            "hasVideo": bool(set_data["has_video"]),
            "videoSourceType": set_data["video_source_type"],
            "coverImage": cover_url(set_data["cover_image"] or next((r["video_url"] for r in sentences_raw if r.get("video_url")), "") if set_data.get("video_source_type") == "youtube" else set_data["cover_image"]),
            "sentenceCount": len(sentences),
        },
        "sentences": sentences,
        "progress": user_progress,
    }


SHADOW_PASS_SCORE = 70
SHADOW_XP = 3


def _award_shadow_xp(user_id: str, sentence_id: str) -> int:
    """+3 XP the first time a sentence passes on a Vietnam-time day. Never raises: XP must not lose progress."""
    try:
        day = datetime.now(VIETNAM_TZ).strftime("%Y-%m-%d")
        result = award_xp(user_id, SHADOW_XP, "shadowing", dedupe_key=f"shadow:{user_id}:{sentence_id}:{day}",
                          description="Shadowing: đọc đạt một câu")
        return int(result.get("xp_added") or 0) if result.get("awarded") else 0
    except Exception:
        return 0



def _save_position_only(user_id: str, payload: ProgressUpdateRequest, sentence_index: int, total_sentences: int) -> Dict[str, Any]:
    """Chỉ lưu vị trí (câu đang học). Tuyệt đối không đổi điểm, danh sách câu đạt, % hoàn thành, XP."""
    progress_id = f"{user_id}_{payload.set_id}_{payload.mode}"
    db.execute("""
        INSERT INTO user_listening_progress (
            id, user_id, set_id, mode, current_sentence_index, completed_sentences, sentence_scores,
            completion_rate, total_score, total_hints_used
        ) VALUES (?, ?, ?, ?, ?, '[]', '{}', 0, 0, 0)
        ON DUPLICATE KEY UPDATE
            current_sentence_index = VALUES(current_sentence_index),
            last_studied_at = UTC_TIMESTAMP()
    """, (progress_id, user_id, payload.set_id, payload.mode, sentence_index))
    row = db.fetch_one("""
        SELECT completed_sentences, completion_rate, total_score, total_hints_used
        FROM user_listening_progress WHERE user_id = ? AND set_id = ? AND mode = ?
    """, (user_id, payload.set_id, payload.mode), use_cache=False) or {}
    return {
        "success": True,
        "mode": payload.mode,
        "completedCount": len(_json_obj(row.get("completed_sentences"), [])),
        "totalSentences": total_sentences,
        "completionRate": round(float(row.get("completion_rate") or 0), 1),
        "totalScore": int(row.get("total_score") or 0),
        "totalHintsUsed": int(row.get("total_hints_used") or 0),
        "currentSentenceIndex": sentence_index,
        "xp": 0,
    }


@router.post("/progress")
def update_listening_progress(
    payload: ProgressUpdateRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Cập nhật tiến độ hoàn thành câu cho từng chế độ luyện tập.
    """
    user_id = user["id"]

    # Lấy tổng số câu của bộ đề
    set_row = db.fetch_one("SELECT sentence_count FROM listening_sets WHERE id = ?", (payload.set_id,))
    if not set_row:
        raise HTTPException(status_code=404, detail="Không tìm thấy bộ đề.")
    total_sentences = max(1, int(set_row["sentence_count"]))
    sentence_index = max(0, int(payload.sentence_index))

    if not payload.completed and payload.score == 0 and not payload.reset:
        return _save_position_only(user_id, payload, sentence_index, total_sentences)

    # Lấy tiến độ hiện tại
    existing = db.fetch_one("""
        SELECT id, completed_sentences, sentence_scores, total_score, total_hints_used
        FROM user_listening_progress
        WHERE user_id = ? AND set_id = ? AND mode = ?
    """, (user_id, payload.set_id, payload.mode))

    if existing:
        completed_list = json.loads(existing["completed_sentences"]) if isinstance(existing["completed_sentences"], str) else (existing["completed_sentences"] or [])
        scores_map = json.loads(existing["sentence_scores"]) if isinstance(existing["sentence_scores"], str) else (existing["sentence_scores"] or {})
        total_score = int(existing.get("total_score") or 0)
        total_hints = int(existing.get("total_hints_used") or 0)
    else:
        completed_list = []
        scores_map = {}
        total_score = 0
        total_hints = 0

    shadow_xp = 0
    if payload.mode == "shadowing":
        # Chấm tức thì 0-100: giữ điểm cao nhất của từng câu; "đạt" = >= 70 do server quyết định.
        score = max(0, min(100, int(payload.score)))
        prev = scores_map.get(payload.sentence_id) if isinstance(scores_map.get(payload.sentence_id), dict) else {}
        best = max(score, int(prev.get("score") or 0))
        scores_map[payload.sentence_id] = {
            "score": best,
            "lastScore": score,
            "attempts": int(prev.get("attempts") or 0) + 1,
            "hints": 0,
            "completedAt": datetime.utcnow().isoformat(),
        }
        if best >= SHADOW_PASS_SCORE and payload.sentence_id not in completed_list:
            completed_list.append(payload.sentence_id)
        total_score = sum(int(v.get("score") or 0) for v in scores_map.values() if isinstance(v, dict))
        if score >= SHADOW_PASS_SCORE:
            shadow_xp = _award_shadow_xp(user_id, payload.sentence_id)
    elif payload.completed:
        # Gửi lại cùng một câu (làm lại, bấm đúp...) phải thay thế điểm cũ, không cộng dồn.
        prev_entry = scores_map.get(payload.sentence_id)
        if isinstance(prev_entry, dict):
            total_score = max(0, total_score - int(prev_entry.get("score") or 0))
            total_hints = max(0, total_hints - int(prev_entry.get("hints") or 0))
        if payload.sentence_id not in completed_list:
            completed_list.append(payload.sentence_id)
        scores_map[payload.sentence_id] = {
            "score": payload.score,
            "hints": payload.hint_count,
            "completedAt": datetime.utcnow().isoformat(),
        }
        total_score += payload.score
        total_hints += payload.hint_count
    else:
        # Reset / Xoá làm lại (`reset: true`): gỡ câu khỏi danh sách đã hoàn thành
        if payload.sentence_id in completed_list:
            completed_list.remove(payload.sentence_id)
        prev_data = scores_map.pop(payload.sentence_id, None)
        if prev_data:
            total_score = max(0, total_score - int(prev_data.get("score", 0)))
            total_hints = max(0, total_hints - int(prev_data.get("hints", 0)))

    completion_rate = min(100.0, (len(completed_list) / total_sentences) * 100.0)
    progress_id = f"{user_id}_{payload.set_id}_{payload.mode}"

    db.execute("""
        INSERT INTO user_listening_progress (
            id, user_id, set_id, mode, current_sentence_index,
            completed_sentences, sentence_scores, completion_rate,
            total_score, total_hints_used
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            current_sentence_index = VALUES(current_sentence_index),
            completed_sentences = VALUES(completed_sentences),
            sentence_scores = VALUES(sentence_scores),
            completion_rate = VALUES(completion_rate),
            total_score = VALUES(total_score),
            total_hints_used = VALUES(total_hints_used),
            last_studied_at = UTC_TIMESTAMP()
    """, (
        progress_id,
        user_id,
        payload.set_id,
        payload.mode,
        sentence_index,
        json.dumps(completed_list, ensure_ascii=False),
        json.dumps(scores_map, ensure_ascii=False),
        completion_rate,
        total_score,
        total_hints,
    ))

    return {
        "success": True,
        "mode": payload.mode,
        "completedCount": len(completed_list),
        "totalSentences": total_sentences,
        "completionRate": round(completion_rate, 1),
        "totalScore": total_score,
        "totalHintsUsed": total_hints,
        "currentSentenceIndex": sentence_index,
        "xp": shadow_xp,
    }


@router.get("/sets/{set_id}/notes")
def get_set_notes(
    set_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Lấy danh sách ghi chú từ vựng đã lưu khi luyện bộ đề này."""
    user_id = user["id"]
    row = db.fetch_one("""
        SELECT notes FROM user_listening_progress
        WHERE user_id = ? AND set_id = ? AND notes IS NOT NULL
        LIMIT 1
    """, (user_id, set_id))

    if not row or not row.get("notes"):
        return {"success": True, "notes": []}

    notes = json.loads(row["notes"]) if isinstance(row["notes"], str) else (row["notes"] or [])
    return {"success": True, "notes": notes}


@router.post("/sets/{set_id}/notes")
def add_set_note(
    set_id: str,
    payload: SaveNoteRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Lưu thêm một ghi chú từ vựng mới khi luyện bộ đề này."""
    user_id = user["id"]
    row = db.fetch_one("""
        SELECT id, notes FROM user_listening_progress
        WHERE user_id = ? AND set_id = ? AND mode = 'dictation'
    """, (user_id, set_id))

    existing_notes = []
    if row and row.get("notes"):
        existing_notes = json.loads(row["notes"]) if isinstance(row["notes"], str) else (row["notes"] or [])

    new_note = {
        "id": f"note_{int(time.time() * 1000)}",
        "sentenceId": payload.sentence_id,
        "word": payload.word.strip(),
        "note": payload.note.strip(),
        "createdAt": datetime.utcnow().isoformat(),
    }
    existing_notes.append(new_note)
    progress_id = f"{user_id}_{set_id}_dictation"

    db.execute("""
        INSERT INTO user_listening_progress (
            id, user_id, set_id, mode, completed_sentences, sentence_scores, notes
        ) VALUES (?, ?, ?, 'dictation', '[]', '{}', ?)
        ON DUPLICATE KEY UPDATE
            notes = VALUES(notes),
            last_studied_at = UTC_TIMESTAMP()
    """, (
        progress_id,
        user_id,
        set_id,
        json.dumps(existing_notes, ensure_ascii=False),
    ))

    return {
        "success": True,
        "note": new_note,
        "totalNotes": len(existing_notes),
    }


@router.delete("/sets/{set_id}/progress")
def reset_set_progress(
    set_id: str,
    mode: Optional[str] = Query(None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Xóa tiến độ luyện nghe của bộ đề để học viên làm lại từ đầu.

    Ghi chú từ vựng được lưu cùng dòng tiến độ `dictation`; làm lại không được xóa ghi chú của học viên.
    """
    user_id = user["id"]
    if mode:
        db.execute("""
            DELETE FROM user_listening_progress
            WHERE user_id = ? AND set_id = ? AND mode = ?
              AND NOT (mode = 'dictation' AND notes IS NOT NULL AND JSON_LENGTH(notes) > 0)
        """, (user_id, set_id, mode))
    else:
        db.execute("""
            DELETE FROM user_listening_progress
            WHERE user_id = ? AND set_id = ?
              AND NOT (mode = 'dictation' AND notes IS NOT NULL AND JSON_LENGTH(notes) > 0)
        """, (user_id, set_id))

    if mode in (None, "dictation"):
        # Dòng còn lại (có ghi chú): chỉ xóa phần tiến độ, giữ ghi chú.
        db.execute("""
            UPDATE user_listening_progress
            SET current_sentence_index = 0, completed_sentences = '[]', sentence_scores = '{}',
                completion_rate = 0, total_score = 0, total_hints_used = 0
            WHERE user_id = ? AND set_id = ? AND mode = 'dictation'
        """, (user_id, set_id))

    return {
        "success": True,
        "message": "Đã làm mới tiến độ của bộ đề thành công.",
    }


@router.get("/difficulty-overview")
def get_difficulty_overview():
    """
    Lấy thông tin tổng quan 5 cấp độ luyện nghe theo tỷ lệ trả lời sai thực tế.
    Bao gồm tổng lượt luyện tập đã phân tích, timestamp lần cập nhật gần nhất,
    và số lượng bài theo từng Part trong mỗi cấp độ.
    """
    stats_row = db.fetch_one("""
        SELECT total_practice_attempts, total_questions_evaluated,
               update_frequency, level_distribution, last_calculated_at
        FROM listening_difficulty_stats
        WHERE id = 'current'
        LIMIT 1
    """)

    if not stats_row:
        # Fallback or run initial calculation
        from scripts.recalculate_difficulty import recalculate_listening_difficulty
        data = recalculate_listening_difficulty()
        stats_row = db.fetch_one("""
            SELECT total_practice_attempts, total_questions_evaluated,
                   update_frequency, level_distribution, last_calculated_at
            FROM listening_difficulty_stats
            WHERE id = 'current'
            LIMIT 1
        """)

    level_dist = json.loads(stats_row["level_distribution"]) if isinstance(stats_row["level_distribution"], str) else (stats_row.get("level_distribution") or {})
    
    levels_list = []
    for lvl in range(1, 6):
        lvl_key = str(lvl)
        d = level_dist.get(lvl_key, {
            "level": lvl,
            "name": f"Cấp {lvl}",
            "description": "",
            "totalSets": 0,
            "totalSentences": 0,
            "partCounts": {"all": 0, "Part 1": 0, "Part 2": 0, "Part 3": 0, "Part 4": 0}
        })
        levels_list.append(d)

    last_calc = stats_row["last_calculated_at"]
    last_calc_iso = last_calc.isoformat() if isinstance(last_calc, datetime) else str(last_calc or "")

    return {
        "success": True,
        "totalPracticeAttempts": int(stats_row["total_practice_attempts"] or 0),
        "totalQuestionsEvaluated": int(stats_row["total_questions_evaluated"] or 0),
        "updateFrequency": stats_row.get("update_frequency") or "Mỗi đêm lúc 02:00",
        "lastCalculatedAt": last_calc_iso,
        "levels": levels_list,
    }


@router.get("/difficulty-sets")
def get_difficulty_sets(
    level: int = Query(1, ge=1, le=5),
    part: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    uncompleted_only: bool = Query(False),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Lấy danh sách các bài luyện nghe thuộc một cấp độ cụ thể (1-5),
    có thể lọc tiếp theo Part (Part 1, 2, 3, 4 hoặc Tất cả) kèm phân trang.
    """
    user_id = user["id"] if user else None

    where_clauses = ["s.difficulty_level = ?"]
    where_params: List[Any] = [level]

    # Filter Part
    if part and part.strip() and part.lower() != "all":
        where_clauses.append("s.part = ?")
        where_params.append(part.strip())

    # Filter search
    if search and search.strip():
        term = f"%{search.strip()}%"
        where_clauses.append("(s.title LIKE ? OR s.description LIKE ?)")
        where_params.extend([term, term])

    # Filter uncompleted_only
    if uncompleted_only:
        where_clauses.append("(p.completion_rate IS NULL OR p.completion_rate < 100)")

    where_sql = " AND ".join(where_clauses)
    base_join = """
        FROM listening_sets s
        JOIN listening_categories c ON c.id = s.category_id
        LEFT JOIN user_listening_progress p 
          ON p.set_id = s.id AND p.user_id = ? AND p.mode = 'dictation'
    """
    count_params = [user_id or "ANONYMOUS_USER"] + where_params

    # 1. Total count
    count_sql = f"SELECT COUNT(*) AS total {base_join} WHERE {where_sql}"
    total_row = db.fetch_one(count_sql, tuple(count_params))
    total_count = int(total_row["total"]) if total_row else 0

    # 2. Paginated data query
    offset = (page - 1) * page_size
    data_sql = f"""
        SELECT s.id, s.category_id, s.title, s.description, s.part, s.difficulty,
               s.difficulty_level, s.error_rate, s.total_attempts, s.audio_url,
               s.is_pro, s.has_video, s.video_source_type, COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN (SELECT yv.video_url FROM listening_sentences yv WHERE yv.set_id = s.id AND yv.video_url IS NOT NULL LIMIT 1) END) AS cover_image,
               s.sentence_count, s.order_index, s.created_at,
               c.name AS category_name,
               COALESCE(p.completion_rate, 0) AS completion_rate,
               COALESCE(p.current_sentence_index, 0) AS last_sentence_index,
               p.total_score,
               p.last_studied_at,
               CASE
                   WHEN p.completion_rate >= 100 THEN 'completed'
                   WHEN p.completion_rate > 0 THEN 'in_progress'
                   ELSE 'not_started'
               END AS progress_status,
               CASE 
                   WHEN p.notes IS NOT NULL THEN JSON_LENGTH(p.notes)
                   ELSE 0
               END AS notes_count
        {base_join}
        WHERE {where_sql}
        ORDER BY s.order_index ASC
        LIMIT ? OFFSET ?
    """
    data_params = [user_id or "ANONYMOUS_USER"] + where_params + [page_size, offset]
    rows = db.fetch_all(data_sql, tuple(data_params))

    formatted = []
    for row in rows:
        formatted.append({
            "id": row["id"],
            "categoryId": row["category_id"],
            "categoryName": row["category_name"],
            "title": row["title"],
            "description": row["description"] or "",
            "part": row["part"],
            "difficulty": row["difficulty"],
            "difficultyLevel": int(row.get("difficulty_level") or level),
            "errorRate": round(float(row.get("error_rate") or 0.0), 3) if row.get("error_rate") is not None else None,
            "totalAttempts": int(row.get("total_attempts") or 0),
            "audioUrl": row.get("audio_url") or "",
            "isPro": False,
            "isLocked": False,
            "hasVideo": bool(row["has_video"]),
            "videoSourceType": row["video_source_type"],
            "coverImage": cover_url(row["cover_image"]),
            "sentenceCount": int(row["sentence_count"]),
            "orderIndex": int(row["order_index"]),
            "completionRate": round(float(row.get("completion_rate") or 0), 1),
            "lastSentenceIndex": int(row.get("last_sentence_index") or 0),
            "progressStatus": row.get("progress_status") or "not_started",
            "notesCount": int(row.get("notes_count") or 0),
            "lastStudiedAt": row["last_studied_at"].isoformat() if isinstance(row.get("last_studied_at"), datetime) else str(row.get("last_studied_at") or "") or None,
        })

    total_pages = math.ceil(total_count / page_size) if page_size > 0 else 1
    total_pages = max(1, total_pages)

    return {
        "success": True,
        "level": level,
        "part": part or "all",
        "total": total_count,
        "page": page,
        "pageSize": page_size,
        "totalPages": total_pages,
        "sets": formatted,
    }


@router.get("/difficulty-random")
def get_difficulty_random(
    level: int = Query(1, ge=1, le=5),
    part: Optional[str] = Query(None),
    count: int = Query(1, ge=1, le=20),
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """
    Lấy ngẫu nhiên các bộ đề thuộc một cấp độ cụ thể (và Part tùy chọn)
    để phục vụ tính năng 'Luyện ngẫu nhiên'.
    """
    sql = """
        SELECT s.id, s.category_id, s.title, s.description, s.part, s.difficulty,
               s.difficulty_level, s.audio_url, s.has_video, s.video_source_type,
               COALESCE(NULLIF(s.cover_image, ''), CASE WHEN s.video_source_type = 'youtube' THEN (SELECT yv.video_url FROM listening_sentences yv WHERE yv.set_id = s.id AND yv.video_url IS NOT NULL LIMIT 1) END) AS cover_image, s.sentence_count, s.order_index, c.name AS category_name
        FROM listening_sets s
        JOIN listening_categories c ON c.id = s.category_id
        WHERE s.difficulty_level = ?
    """
    params: List[Any] = [level]

    if part and part.strip() and part.lower() != "all":
        sql += " AND s.part = ?"
        params.append(part.strip())

    sql += " ORDER BY RAND() LIMIT ?"
    params.append(count)

    rows = db.fetch_all(sql, tuple(params))
    formatted = []
    for r in rows:
        formatted.append({
            "id": r["id"],
            "categoryId": r["category_id"],
            "categoryName": r["category_name"],
            "title": r["title"],
            "description": r["description"] or "",
            "part": r["part"],
            "difficulty": r["difficulty"],
            "difficultyLevel": int(r.get("difficulty_level") or level),
            "audioUrl": r.get("audio_url") or "",
            "isPro": False,
            "isLocked": False,
            "hasVideo": bool(r["has_video"]),
            "videoSourceType": r["video_source_type"],
            "coverImage": cover_url(r["cover_image"]),
            "sentenceCount": int(r["sentence_count"]),
            "orderIndex": int(r["order_index"]),
            "completionRate": 0,
            "progressStatus": "not_started",
        })

    return {
        "success": True,
        "level": level,
        "part": part or "all",
        "count": len(formatted),
        "sets": formatted,
    }


@router.post("/recalculate-difficulty")
def trigger_recalculate_difficulty(
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Kích hoạt tính toán lại độ khó theo tỷ lệ làm sai thực tế của học viên.
    Thường được chạy tự động mỗi đêm qua cron job. Tác vụ nặng nên chỉ dành cho quản trị viên.
    """
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Chỉ quản trị viên mới được tính lại độ khó.")
    from scripts.recalculate_difficulty import recalculate_listening_difficulty
    result = recalculate_listening_difficulty()
    return result
