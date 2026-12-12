import json
import logging
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator

from app.db import db
from app.notifications import create_notification
from app.services.cache_service import cache_service
from app.services.study_progress_service import record_study_activity
from app.services.xp_service import (
    award_level_completion_xp,
    award_practice_answer_xp,
    award_test_completion_xp,
)
from app.security import (
    active_streak_days,
    get_current_user,
    get_dicebear_avatar,
    get_vietnam_today,
    normalize_date,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", tags=["User data"])


def parse_datetime(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None)
    except (TypeError, ValueError):
        return datetime.utcnow()


def parse_json(value, fallback):
    if value is None:
        return fallback
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return fallback


def record_practice_streak(user: dict, seconds_spent: int = 0) -> None:
    """Mark a day active when at least one practice answer reaches the database."""
    try:
        record_study_activity(
            user_id=user.get("id"),
            seconds_spent=seconds_spent,
            source="practice_question",
            user_dict=user,
        )
    except Exception as exc:
        logger.warning(f"Failed to record practice streak for user {user.get('id')}: {exc}")


class StudyAttemptPayload(BaseModel):
    id: str = Field(max_length=36)
    userId: Optional[str] = None
    testId: Optional[str] = None
    testName: Optional[str] = None
    testYear: Optional[int] = None
    mode: Literal["practice", "exam"]
    part: Optional[int] = Field(default=None, ge=1, le=7)
    level: Optional[int] = Field(default=None, ge=1, le=5)
    totalQuestions: int = 0
    answeredQuestions: int = 0
    correctAnswers: int = 0
    accuracyRate: float = 0
    timeSpentSeconds: int = 0
    listeningCorrect: int = 0
    readingCorrect: int = 0
    listeningScore: int = 0
    readingScore: int = 0
    totalScore: int = 0
    answers: Dict[str, str] = Field(default_factory=dict)
    questionIds: List[str] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    completedAt: str


def _is_official_level_pass(
    *,
    mode: str,
    part: Optional[int],
    level: Optional[int],
    metadata: dict,
    correct_answers: int,
    answered_questions: int,
    total_questions: int,
) -> bool:
    """Return whether an attempt legitimately completes a Practice-by-Level set."""
    is_retry = bool(
        metadata.get("is_wrong_retry")
        or metadata.get("wrong_source")
        or metadata.get("review_attempt_id")
        or metadata.get("source") == "wrong_practice"
    )
    return bool(
        mode == "practice"
        and part is not None
        and 1 <= part <= 7
        and level is not None
        and 1 <= level <= 5
        and metadata.get("source") == "level_practice"
        and not is_retry
        and total_questions > 0
        and answered_questions == total_questions
        and 0 <= correct_answers <= total_questions
        and correct_answers * 100 >= total_questions * 70
    )


class QuestionActivityItem(BaseModel):
    questionId: str = Field(min_length=1, max_length=220)
    selectedAnswer: str = Field(min_length=1, max_length=5)
    answeredAt: Optional[str] = None


MAX_QUESTION_ACTIVITY_BATCH_SIZE = 50


class QuestionActivityPayload(BaseModel):
    attemptId: str = Field(min_length=1, max_length=36)
    sourceType: Literal["test", "level", "grammar"]
    testId: Optional[str] = Field(default=None, max_length=100)
    level: Optional[int] = Field(default=None, ge=1, le=5)
    answers: List[QuestionActivityItem] = Field(min_length=1)
    answeredAt: str

    @field_validator("answers")
    @classmethod
    def validate_batch_size(cls, v: List[QuestionActivityItem]) -> List[QuestionActivityItem]:
        if len(v) > MAX_QUESTION_ACTIVITY_BATCH_SIZE:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Kích thước batch vượt quá giới hạn cho phép (tối đa {MAX_QUESTION_ACTIVITY_BATCH_SIZE} câu/request). "
                    "Vui lòng chia nhỏ danh sách câu trả lời."
                ),
            )
        return v


class VocabularyPayload(BaseModel):
    id: str = Field(max_length=36)
    word: str = Field(min_length=1, max_length=255)
    phonetic: str = ""
    partOfSpeech: str = ""
    meaningVi: str
    definitionEn: str = ""
    exampleEn: str = ""
    exampleVi: str = ""
    synonyms: List[str] = Field(default_factory=list)
    personalNote: str = ""
    aiSource: Literal["local", "gemini"] = "gemini"
    topicId: str = "ai"
    topicName: str = "Từ đã tra bằng AI"
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    remembered: bool = False
    bookmarked: bool = True
    createdAt: Optional[str] = None


class VocabularyBatchPayload(BaseModel):
    items: List[VocabularyPayload] = Field(min_length=1, max_length=20)


class VocabularyDeleteBatchPayload(BaseModel):
    word_ids: List[str] = Field(min_length=1, max_length=500)


class TopicOverridePayload(BaseModel):
    wordKey: str = Field(min_length=1, max_length=255)
    topicId: str = Field(min_length=1, max_length=100)
    topicName: str = Field(min_length=1, max_length=255)


class VocabularyTopicPayload(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=255)
    icon: str = Field(default="briefcase", max_length=50)
    description: str = Field(default="", max_length=500)
    wordIds: Optional[List[str]] = None
    createdAt: Optional[str] = None


class PracticeSessionPayload(BaseModel):
    sessionKey: str = Field(min_length=1, max_length=190)
    attemptId: str = Field(min_length=1, max_length=36)
    sourceType: str = Field(default="test", max_length=20)
    testId: Optional[str] = Field(default=None, max_length=100)
    level: Optional[int] = Field(default=None, ge=1, le=5)
    partScope: str = Field(default="all", max_length=50)
    currentGroupIndex: int = Field(default=0, ge=0)
    secondsSpent: int = Field(default=0, ge=0)
    answers: Dict[str, str] = Field(default_factory=dict)
    checkedGroupIds: List[str] = Field(default_factory=list)
    notes: Dict[str, str] = Field(default_factory=dict)
    annotations: Dict[str, Any] = Field(default_factory=dict)


def _handle_study_attempt_side_effects(
    user: dict,
    attempt_id: str,
    mode: str,
    part: Optional[int],
    level: Optional[int],
    test_name: Optional[str],
    metadata: dict,
    correct_answers: int,
    answered_questions: int,
    total_questions: int,
    accuracy_rate: float,
    time_spent_seconds: int = 0,
) -> None:
    """Execute streak/time update, exam score recalculation, and notification in the background."""
    try:
        record_study_activity(
            user_id=user["id"],
            seconds_spent=time_spent_seconds,
            source=f"attempt_{mode}",
            user_dict=user,
        )

        # Only the best fully answered, non-Part TOEIC exam contributes to the goal.
        # Recalculation also clears legacy scores produced by practice/partial work.
        score_row = db.fetch_one(
            """
            SELECT COALESCE(MAX(total_score), 0) AS best_score
            FROM test_attempts
            WHERE user_id = ?
              AND mode = 'exam'
              AND total_questions = 200
              AND answered_questions = 200
              AND part IS NULL
              AND COALESCE(
                  JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_partial')),
                  'false'
              ) <> 'true'
            """,
            (user["id"],),
            use_cache=False,
        )
        new_score = int((score_row or {}).get("best_score") or 0)
        db.execute(
            """
            UPDATE users
            SET current_score = ?
            WHERE id = ?
            """,
            (new_score, user["id"]),
        )
        user["current_score"] = new_score
    except Exception as exc:
        logger.warning(f"Failed to update user score/streak in background for {user.get('id')}: {exc}")

    is_wrong_retry = bool(
        metadata.get("is_wrong_retry")
        or metadata.get("wrong_source")
        or metadata.get("review_attempt_id")
        or metadata.get("source") == "wrong_practice"
    )
    is_official_level_pass = _is_official_level_pass(
        mode=mode,
        part=part,
        level=level,
        metadata=metadata,
        correct_answers=correct_answers,
        answered_questions=answered_questions,
        total_questions=total_questions,
    )

    try:
        activity_name = test_name or metadata.get("test_name") or (
            f"Part {part}" if part else "bài TOEIC"
        )
        notification_title = (
            "Đã hoàn thành đề thi"
            if mode == "exam"
            else "Đã hoàn thành luyện lại câu sai"
            if is_wrong_retry
            else "Đã hoàn thành bài luyện tập"
        )
        create_notification(
            user["id"],
            "achievement",
            notification_title,
            (
                f"{activity_name}: đúng {correct_answers}/{total_questions} câu, "
                f"độ chính xác {round(accuracy_rate)}%."
            ),
            action_url="/history",
            dedupe_key=f"study-attempt:{attempt_id}",
        )

        if mode == "exam":
            is_partial = total_questions < 200 or metadata.get("is_partial") is True
            award_test_completion_xp(
                user_id=user["id"],
                attempt_id=attempt_id,
                total_score=metadata.get("total_score") or 0,
                is_partial=is_partial,
                test_name=activity_name,
            )
        elif mode == "practice":
            # For practice sessions, per-question XP is already awarded during answering (+5 correct, +1 incorrect).
            # Completion bonus (+30 XP) is ONLY awarded when passing a genuine Level practice set (accuracy >= 70%).
            # Retrying wrong questions, reviews, or failing (< 70%) NEVER awards completion bonus.
            if is_official_level_pass:
                award_level_completion_xp(
                    user_id=user["id"],
                    attempt_id=attempt_id,
                    part=part,
                    level=level,
                    accuracy_rate=accuracy_rate,
                )
    except Exception as exc:
        logger.warning(f"Failed to create notification or award XP in background for {user.get('id')}: {exc}")


@router.put("/study-attempts/{attempt_id}")
def save_study_attempt(
    attempt_id: str,
    payload: StudyAttemptPayload,
    background_tasks: BackgroundTasks,
    request: Request,
    user=Depends(get_current_user),
):
    if attempt_id != payload.id:
        raise HTTPException(status_code=400, detail="Attempt ID không khớp.")
    level_val = payload.level
    if level_val is None and payload.metadata:
        raw_lvl = payload.metadata.get("selected_level") or payload.metadata.get("level")
        if raw_lvl is not None:
            try:
                level_val = int(raw_lvl)
            except (ValueError, TypeError):
                level_val = None

    metadata = {
        **payload.metadata,
        **({"test_name": payload.testName} if payload.testName else {}),
        **({"test_year": payload.testYear} if payload.testYear else {}),
        **({"selected_level": level_val} if level_val is not None else {}),
    }
    is_official_level_attempt = bool(
        payload.mode == "practice"
        and payload.part is not None
        and level_val is not None
        and metadata.get("source") == "level_practice"
    )
    is_official_level_pass = _is_official_level_pass(
        mode=payload.mode,
        part=payload.part,
        level=level_val,
        metadata=metadata,
        correct_answers=payload.correctAnswers,
        answered_questions=payload.answeredQuestions,
        total_questions=payload.totalQuestions,
    )
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO test_attempts (
                    id, user_id, test_id, mode, part, level, total_questions, answered_questions,
                    correct_answers, accuracy_rate, time_spent_seconds, listening_correct,
                    reading_correct, listening_score, reading_score, total_score, answers,
                    question_ids, metadata, completed_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    test_id = VALUES(test_id), mode = VALUES(mode), part = VALUES(part),
                    level = VALUES(level),
                    total_questions = VALUES(total_questions),
                    answered_questions = VALUES(answered_questions),
                    correct_answers = VALUES(correct_answers),
                    accuracy_rate = VALUES(accuracy_rate),
                    time_spent_seconds = VALUES(time_spent_seconds),
                    listening_correct = VALUES(listening_correct),
                    reading_correct = VALUES(reading_correct),
                    listening_score = VALUES(listening_score),
                    reading_score = VALUES(reading_score),
                    total_score = VALUES(total_score), answers = VALUES(answers),
                    question_ids = VALUES(question_ids), metadata = VALUES(metadata),
                    completed_at = VALUES(completed_at)
                """,
                (
                    payload.id,
                    user["id"],
                    payload.testId,
                    payload.mode,
                    payload.part,
                    level_val,
                    payload.totalQuestions,
                    payload.answeredQuestions,
                    payload.correctAnswers,
                    payload.accuracyRate,
                    payload.timeSpentSeconds,
                    payload.listeningCorrect,
                    payload.readingCorrect,
                    payload.listeningScore,
                    payload.readingScore,
                    payload.totalScore,
                    json.dumps(payload.answers, ensure_ascii=False),
                    json.dumps(payload.questionIds, ensure_ascii=False),
                    json.dumps(metadata, ensure_ascii=False),
                    parse_datetime(payload.completedAt),
                ),
            )
            if is_official_level_pass:
                cursor.execute(
                    """
                    INSERT INTO user_level_stats (user_id, part, max_level_achieved, updated_at)
                    VALUES (%s, %s, %s, NOW())
                    ON DUPLICATE KEY UPDATE
                        max_level_achieved = GREATEST(max_level_achieved, VALUES(max_level_achieved)),
                        updated_at = NOW()
                    """,
                    (user["id"], payload.part, level_val),
                )
            elif is_official_level_attempt:
                cursor.execute(
                    "DELETE FROM user_level_stats WHERE user_id = %s AND part = %s",
                    (user["id"], payload.part),
                )
                cursor.execute(
                    """
                    INSERT INTO user_level_stats (user_id, part, max_level_achieved, updated_at)
                    SELECT user_id, part, MAX(level), NOW()
                    FROM test_attempts
                    WHERE user_id = %s
                      AND mode = 'practice'
                      AND part = %s
                      AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.source')) = 'level_practice'
                      AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_wrong_retry')), 'false') NOT IN ('true', '1')
                      AND JSON_EXTRACT(metadata, '$.wrong_source') IS NULL
                      AND JSON_EXTRACT(metadata, '$.review_attempt_id') IS NULL
                      AND level BETWEEN 1 AND 5
                      AND total_questions > 0
                      AND answered_questions = total_questions
                      AND correct_answers BETWEEN 0 AND total_questions
                      AND correct_answers * 100 >= total_questions * 70
                    GROUP BY user_id, part
                    """,
                    (user["id"], payload.part),
                )
    if is_official_level_attempt:
        try:
            cache_service.delete(f"user:level_stats:{user['id']}")
        except Exception as exc:
            logger.warning(f"Failed to invalidate level_stats cache for {user.get('id')}: {exc}")
    if request.headers.get("x-test-force-sync") == "1":
        _handle_study_attempt_side_effects(
            user=user,
            attempt_id=payload.id,
            mode=payload.mode,
            part=payload.part,
            level=level_val,
            test_name=payload.testName,
            metadata=metadata,
            correct_answers=payload.correctAnswers,
            answered_questions=payload.answeredQuestions,
            total_questions=payload.totalQuestions,
            accuracy_rate=payload.accuracyRate,
            time_spent_seconds=payload.timeSpentSeconds,
        )
    else:
        background_tasks.add_task(
            _handle_study_attempt_side_effects,
            user=user,
            attempt_id=payload.id,
            mode=payload.mode,
            part=payload.part,
            level=level_val,
            test_name=payload.testName,
            metadata=metadata,
            correct_answers=payload.correctAnswers,
            answered_questions=payload.answeredQuestions,
            total_questions=payload.totalQuestions,
            accuracy_rate=payload.accuracyRate,
            time_spent_seconds=payload.timeSpentSeconds,
        )
    return {"success": True}



@router.get("/study-attempts")
def get_study_attempts(
    test_id: Optional[str] = Query(default=None),
    mode: Optional[str] = Query(default=None),
    user=Depends(get_current_user),
):
    query = """
        SELECT a.*, t.name AS test_name, t.year AS test_year
        FROM test_attempts a
        LEFT JOIN tests t ON t.id = a.test_id
        WHERE a.user_id = ?
    """
    params = [user["id"]]
    if test_id:
        query += " AND a.test_id = ?"
        params.append(test_id)
    if mode and mode != "all":
        query += " AND a.mode = ?"
        params.append(mode)
    query += " ORDER BY a.completed_at DESC"
    rows = db.fetch_all(query, tuple(params), use_cache=False)
    data = []
    missing_part_stats_qids = []
    parsed_rows = []
    for row in rows:
        metadata = parse_json(row.get("metadata"), {})
        question_ids = parse_json(row.get("question_ids"), [])
        answers = parse_json(row.get("answers"), {})
        parsed_rows.append((row, metadata, question_ids, answers))
        # If metadata already has partStats, skip expensive question table lookup
        if not metadata.get("partStats"):
            missing_part_stats_qids.extend(str(question_id) for question_id in question_ids)

    question_lookup = {}
    unique_question_ids = list(dict.fromkeys(missing_part_stats_qids))
    if unique_question_ids:
        placeholders = ", ".join("?" for _ in unique_question_ids)
        question_rows = db.fetch_all(
            f"""
            SELECT q.id, q.part, q.correct_answer, q.test_id,
                   t.name AS test_name, t.year AS test_year
            FROM questions q
            LEFT JOIN tests t ON t.id = q.test_id
            WHERE q.id IN ({placeholders})
            """,
            tuple(unique_question_ids),
            use_cache=False,
        )
        question_lookup = {str(item["id"]): item for item in question_rows}

    for row, metadata, question_ids, answers in parsed_rows:
        completed_at = row.get("completed_at")
        test_years = set()
        if row.get("test_year") is not None:
            test_years.add(int(row["test_year"]))
        elif metadata.get("test_year") is not None:
            test_years.add(int(metadata["test_year"]))

        # Check if pre-computed partStats exist in metadata
        cached_part_stats = metadata.get("partStats")
        if cached_part_stats and isinstance(cached_part_stats, list):
            part_stats_list = cached_part_stats
        else:
            part_totals = defaultdict(lambda: {
                "total": 0, "answered": 0, "correct": 0, "wrong": 0, "skipped": 0,
            })
            for question_id in question_ids:
                question = question_lookup.get(str(question_id))
                if not question:
                    continue
                part = int(question.get("part") or 0)
                if not 1 <= part <= 7:
                    continue
                selected_answer = str(answers.get(str(question_id)) or "").upper()
                correct_answer = str(question.get("correct_answer") or "").upper()
                stats = part_totals[part]
                stats["total"] += 1
                if not selected_answer:
                    stats["skipped"] += 1
                elif selected_answer == correct_answer:
                    stats["answered"] += 1
                    stats["correct"] += 1
                else:
                    stats["answered"] += 1
                    stats["wrong"] += 1
                if question.get("test_year") is not None:
                    test_years.add(int(question["test_year"]))
            part_stats_list = [
                {"part": part, **part_totals[part]}
                for part in sorted(part_totals)
            ]

        data.append({
            "id": row["id"],
            "userId": row["user_id"],
            "testId": row.get("test_id"),
            "testName": row.get("test_name") or metadata.get("test_name"),
            "testYear": row.get("test_year") or metadata.get("test_year"),
            "mode": row.get("mode") or "exam",
            "part": row.get("part"),
            "level": row.get("level"),
            "totalQuestions": int(row.get("total_questions") or 0),
            "answeredQuestions": int(row.get("answered_questions") or 0),
            "correctAnswers": int(row.get("correct_answers") or 0),
            "accuracyRate": float(row.get("accuracy_rate") or 0),
            "timeSpentSeconds": int(row.get("time_spent_seconds") or 0),
            "listeningCorrect": int(row.get("listening_correct") or 0),
            "readingCorrect": int(row.get("reading_correct") or 0),
            "listeningScore": int(row.get("listening_score") or 0),
            "readingScore": int(row.get("reading_score") or 0),
            "totalScore": int(row.get("total_score") or 0),
            "answers": answers,
            "questionIds": question_ids,
            "partStats": part_stats_list,
            "testYears": sorted(test_years, reverse=True),
            "metadata": metadata,
            "completedAt": completed_at.isoformat() if completed_at else "",
        })
    return {"data": data}


@router.get("/study-summary")
def get_study_summary(user=Depends(get_current_user)):
    """Return all-time answered/correct totals without double-counting synced attempts."""
    row = db.fetch_one(
        """
        WITH answer_events AS (
            SELECT user_id, COUNT(*) AS question_count, SUM(is_correct) AS correct_count
            FROM user_question_activity
            WHERE user_id = ?
            GROUP BY user_id
            UNION ALL
            SELECT user_id, COUNT(*) AS question_count, SUM(is_correct) AS correct_count
            FROM user_grammar_question_activity
            WHERE user_id = ?
            GROUP BY user_id
            UNION ALL
            SELECT ta.user_id, SUM(ta.answered_questions), SUM(ta.correct_answers)
            FROM test_attempts ta
            WHERE ta.user_id = ? AND NOT EXISTS (
                SELECT 1 FROM user_question_activity uqa
                WHERE uqa.user_id = ta.user_id AND uqa.attempt_id = ta.id
            )
            GROUP BY ta.user_id
        )
        SELECT COALESCE(SUM(question_count), 0) AS total_questions,
               COALESCE(SUM(correct_count), 0) AS correct_questions
        FROM answer_events
        """,
        (user["id"], user["id"], user["id"]),
        use_cache=False,
    ) or {}
    total_questions = int(row.get("total_questions") or 0)
    correct_questions = int(row.get("correct_questions") or 0)
    return {
        "totalQuestions": total_questions,
        "correctQuestions": correct_questions,
        "accuracyRate": round(correct_questions * 100 / total_questions, 1) if total_questions else 0,
    }


@router.get("/recent-active-students")
def get_recent_active_students():
    """Return list of students who recently accessed/visited the platform."""
    rows = db.fetch_all(
        """
        SELECT u.id, u.full_name, u.avatar_url, u.role, u.current_score, u.streak_days,
               u.last_active_at
        FROM users u
        WHERE u.role = 'student' OR u.role IS NULL
        ORDER BY u.last_active_at DESC
        LIMIT 10
        """,
        use_cache=True,
    )
    now = datetime.utcnow()
    students = []
    for row in rows or []:
        name = row.get("full_name") or "Học viên TOEIC"
        avatar = row.get("avatar_url") or get_dicebear_avatar(name)
        last_active = row.get("last_active_at") or row.get("updated_at") or row.get("created_at")

        is_online = False
        if last_active and isinstance(last_active, datetime):
            diff_sec = (now - last_active).total_seconds()
            if diff_sec <= 300:  # Active within 5 minutes
                is_online = True

        students.append({
            "id": str(row["id"]),
            "name": name,
            "avatar": avatar,
            "role": row.get("role") or "student",
            "currentScore": int(row.get("current_score") or 0),
            "streakDays": active_streak_days(row),
            "lastActiveAt": last_active.isoformat() if isinstance(last_active, datetime) else "",
            "isOnline": is_online,
        })
    return {"data": students}


@router.get("/study-attempts/{attempt_id}")
def get_study_attempt_detail(
    attempt_id: str,
    user=Depends(get_current_user),
):
    attempt = db.fetch_one(
        """
        SELECT a.*, t.name AS test_name, t.year AS test_year
        FROM test_attempts a
        LEFT JOIN tests t ON t.id = a.test_id
        WHERE a.id = ? AND a.user_id = ?
        """,
        (attempt_id, user["id"]),
        use_cache=False,
    )
    if not attempt:
        raise HTTPException(status_code=404, detail="Không tìm thấy lượt làm bài này.")

    question_ids = [str(value) for value in parse_json(attempt.get("question_ids"), [])]
    answers = parse_json(attempt.get("answers"), {})
    question_rows = []
    if question_ids:
        placeholders = ", ".join("?" for _ in question_ids)
        question_rows = db.fetch_all(
            f"""
            SELECT q.id, q.test_id, q.passage_id, q.part, q.question_number,
                   q.question_text, q.option_a, q.option_b, q.option_c, q.option_d,
                   q.correct_answer, q.explanation_vi, q.explanation_en,
                   q.dich_nghia, q.dich_nghia_dap_an, q.audio_url, q.image_url,
                   q.difficulty_level, t.name AS test_name, t.year AS test_year,
                   p.passage_text, p.passage_text_2, p.passage_text_3,
                   p.transcript, p.audio_url AS passage_audio_url,
                   p.image_url AS passage_image_url, p.passage_text_vi_html,
                   p.passage_text_2_vi_html, p.passage_text_3_vi_html,
                   p.passage_sentence_pairs
            FROM questions q
            LEFT JOIN tests t ON t.id = q.test_id
            LEFT JOIN passages p ON p.id = q.passage_id AND p.test_id = q.test_id
            WHERE q.id IN ({placeholders})
            """,
            tuple(question_ids),
            use_cache=False,
        )

    row_lookup = {str(row["id"]): row for row in question_rows}
    review_questions = []
    for display_index, question_id in enumerate(question_ids, start=1):
        question = row_lookup.get(question_id)
        if not question:
            continue
        selected_answer = str(answers.get(question_id) or "").upper()
        correct_answer = str(question.get("correct_answer") or "").upper()
        status = (
            "skipped" if not selected_answer
            else "correct" if selected_answer == correct_answer
            else "wrong"
        )
        choices = [
            {"id": choice_id, "text": question.get(f"option_{choice_id.lower()}") or f"({choice_id})"}
            for choice_id in (["A", "B", "C"] if int(question.get("part") or 0) == 2 else ["A", "B", "C", "D"])
        ]
        passage_parts = [
            question.get("passage_text"),
            question.get("passage_text_2"),
            question.get("passage_text_3"),
        ]
        review_questions.append({
            "id": question_id,
            "displayNumber": display_index,
            "questionNumber": int(question.get("question_number") or display_index),
            "testId": question.get("test_id"),
            "testName": question.get("test_name"),
            "testYear": question.get("test_year"),
            "part": int(question.get("part") or 0),
            "level": question.get("difficulty_level"),
            "promptText": question.get("question_text") or "",
            "choices": choices,
            "selectedAnswer": selected_answer or None,
            "correctAnswer": correct_answer,
            "status": status,
            "explanation": question.get("explanation_vi") or "",
            "explanationEn": question.get("explanation_en") or "",
            "translation": question.get("dich_nghia") or "",
            "optionsTranslation": question.get("dich_nghia_dap_an") or "",
            "passageText": "\n\n".join(str(value) for value in passage_parts if value),
            "passageTranslationHtml": "\n".join(str(value) for value in [
                question.get("passage_text_vi_html"),
                question.get("passage_text_2_vi_html"),
                question.get("passage_text_3_vi_html"),
            ] if value),
            "passageSentencePairs": parse_json(question.get("passage_sentence_pairs"), None),
            "transcript": question.get("transcript") or "",
            "audioUrl": question.get("audio_url") or question.get("passage_audio_url"),
            "imageUrl": question.get("image_url") or question.get("passage_image_url"),
        })

    metadata = parse_json(attempt.get("metadata"), {})
    completed_at = attempt.get("completed_at")
    attempt_summary = {
        "id": attempt["id"],
        "userId": attempt["user_id"],
        "testId": attempt.get("test_id"),
        "testName": attempt.get("test_name") or metadata.get("test_name"),
        "testYear": attempt.get("test_year") or metadata.get("test_year"),
        "mode": attempt.get("mode") or "exam",
        "part": attempt.get("part"),
        "level": attempt.get("level"),
        "totalQuestions": int(attempt.get("total_questions") or 0),
        "answeredQuestions": int(attempt.get("answered_questions") or 0),
        "correctAnswers": int(attempt.get("correct_answers") or 0),
        "accuracyRate": float(attempt.get("accuracy_rate") or 0),
        "timeSpentSeconds": int(attempt.get("time_spent_seconds") or 0),
        "listeningCorrect": int(attempt.get("listening_correct") or 0),
        "readingCorrect": int(attempt.get("reading_correct") or 0),
        "listeningScore": int(attempt.get("listening_score") or 0),
        "readingScore": int(attempt.get("reading_score") or 0),
        "totalScore": int(attempt.get("total_score") or 0),
        "answers": answers,
        "questionIds": question_ids,
        "metadata": metadata,
        "completedAt": completed_at.isoformat() if completed_at else "",
    }

    return {"success": True, "questions": review_questions, "attempt": attempt_summary}


@router.delete("/study-attempts/{attempt_id}")
def delete_single_study_attempt(
    attempt_id: str,
    user=Depends(get_current_user),
):
    user_id = user["id"]
    attempt = db.fetch_one(
        """
        SELECT id, test_id, mode, part, level, metadata
        FROM test_attempts
        WHERE id = ? AND user_id = ?
        """,
        (attempt_id, user_id),
        use_cache=False,
    )
    if not attempt:
        return {"success": True, "message": "Lượt làm bài không tồn tại hoặc đã được xoá trước đó."}

    attempt_metadata = parse_json(attempt.get("metadata"), {})
    affected_level_part = (
        int(attempt["part"])
        if attempt.get("mode") == "practice"
        and attempt.get("part") is not None
        and (attempt.get("level") is not None or attempt_metadata.get("selected_level") is not None)
        and (
            attempt_metadata.get("source") == "level_practice"
            or attempt_metadata.get("selected_level") is not None
        )
        else None
    )

    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*), COALESCE(SUM(is_correct), 0) FROM user_question_activity WHERE attempt_id = %s AND user_id = %s",
                (attempt_id, user_id),
            )
            count_row = cursor.fetchone()
            del_q = int(list(count_row.values())[0]) if count_row else 0
            del_c = int(list(count_row.values())[1]) if count_row else 0
            if del_q > 0:
                cursor.execute(
                    """
                    UPDATE users
                    SET total_questions_answered = GREATEST(0, total_questions_answered - %s),
                        total_correct_answers = GREATEST(0, total_correct_answers - %s)
                    WHERE id = %s
                    """,
                    (del_q, del_c, user_id),
                )
            cursor.execute(
                "DELETE FROM user_question_activity WHERE attempt_id = %s AND user_id = %s",
                (attempt_id, user_id),
            )
            cursor.execute(
                "DELETE FROM user_notifications WHERE user_id = %s AND dedupe_key = %s",
                (user_id, f"study-attempt:{attempt_id}"),
            )
            cursor.execute(
                "DELETE FROM test_attempts WHERE id = %s AND user_id = %s",
                (attempt_id, user_id),
            )
            if affected_level_part is not None:
                cursor.execute(
                    "DELETE FROM user_level_stats WHERE user_id = %s AND part = %s",
                    (user_id, affected_level_part),
                )
                cursor.execute(
                    """
                    INSERT INTO user_level_stats (user_id, part, max_level_achieved, updated_at)
                    SELECT user_id, part, MAX(level), NOW()
                    FROM test_attempts
                    WHERE user_id = %s
                      AND mode = 'practice'
                      AND part = %s
                      AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.source')) = 'level_practice'
                      AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_wrong_retry')), 'false') NOT IN ('true', '1')
                      AND JSON_EXTRACT(metadata, '$.wrong_source') IS NULL
                      AND JSON_EXTRACT(metadata, '$.review_attempt_id') IS NULL
                      AND level BETWEEN 1 AND 5
                      AND total_questions > 0
                      AND answered_questions = total_questions
                      AND correct_answers BETWEEN 0 AND total_questions
                      AND correct_answers * 100 >= total_questions * 70
                    GROUP BY user_id, part
                    """,
                    (user_id, affected_level_part),
                )
            # Recompute user current_score to ensure goal score is updated if the deleted attempt was their best
            cursor.execute(
                """
                UPDATE users
                SET current_score = COALESCE((
                    SELECT MAX(total_score)
                    FROM test_attempts
                    WHERE user_id = %s
                      AND mode = 'exam'
                      AND total_questions = 200
                      AND answered_questions = 200
                      AND part IS NULL
                      AND COALESCE(
                          JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_partial')),
                          'false'
                      ) <> 'true'
                ), 0)
                WHERE id = %s
                """,
                (user_id, user_id),
            )
    if affected_level_part is not None:
        try:
            cache_service.delete(f"user:level_stats:{user_id}")
        except Exception as exc:
            logger.warning(f"Failed to invalidate level_stats cache for {user_id}: {exc}")
    return {"success": True, "message": "Đã xoá lượt làm bài thành công."}


@router.delete("/study-attempts")
def delete_study_attempts(
    test_id: Optional[str] = Query(default=None, min_length=1, max_length=100),
    source_type: Literal["test", "level", "all"] = Query(default="test"),
    part: Optional[int] = Query(default=None, ge=1, le=7),
    level: Optional[int] = Query(default=None, ge=1, le=5),
    user=Depends(get_current_user),
):
    if source_type == "test" and not test_id:
        raise HTTPException(status_code=400, detail="Thiếu mã đề thi cần xoá lịch sử.")
    if source_type == "level" and (part is None or level is None):
        raise HTTPException(status_code=400, detail="Thiếu Part hoặc Level cần xoá lịch sử.")

    user_id = user["id"]
    attempt_clauses = ["attempt.user_id = %s"]
    attempt_params: List[Any] = [user_id]
    if source_type == "all":
        pass  # Delete all attempts of this user
    elif source_type == "test":
        if test_id != "all":
            attempt_clauses.append("attempt.test_id = %s")
            attempt_params.append(test_id)
        else:
            attempt_clauses.append("attempt.test_id IS NOT NULL")
    else:
        attempt_clauses.extend([
            "attempt.mode = 'practice'",
            "attempt.part = %s",
            "attempt.level = %s",
        ])
        attempt_params.extend([part, level])
    attempt_where = " AND ".join(attempt_clauses)

    with db.transaction() as conn:
        with conn.cursor() as cursor:
            # Question activity has no attempt foreign key, so remove it before
            # deleting the matching submitted attempts.
            cursor.execute(
                """
                DELETE activity
                FROM user_question_activity activity
                INNER JOIN test_attempts attempt
                    ON attempt.id = activity.attempt_id
                   AND attempt.user_id = activity.user_id
                WHERE """ + attempt_where,
                tuple(attempt_params),
            )
            cursor.execute(
                """
                DELETE notification
                FROM user_notifications notification
                INNER JOIN test_attempts attempt
                    ON attempt.user_id = notification.user_id
                   AND notification.dedupe_key = CONCAT('study-attempt:', attempt.id)
                WHERE """ + attempt_where,
                tuple(attempt_params),
            )
            cursor.execute(
                "DELETE attempt FROM test_attempts attempt WHERE " + attempt_where,
                tuple(attempt_params),
            )
            deleted_count = cursor.rowcount

            # Clean up matching in-progress question activities, practice sessions, and wrong questions
            if source_type == "all":
                cursor.execute(
                    "DELETE FROM user_question_activity WHERE user_id = %s",
                    (user_id,),
                )
                cursor.execute(
                    "DELETE FROM user_grammar_question_activity WHERE user_id = %s",
                    (user_id,),
                )
                cursor.execute(
                    "DELETE FROM user_practice_sessions WHERE user_id = %s",
                    (user_id,),
                )
                cursor.execute(
                    "DELETE FROM user_wrong_questions WHERE user_id = %s",
                    (user_id,),
                )
                cursor.execute(
                    "UPDATE users SET total_questions_answered = 0, total_correct_answers = 0 WHERE id = %s",
                    (user_id,),
                )
            elif source_type == "level":
                cursor.execute(
                    """
                    DELETE activity
                    FROM user_question_activity activity
                    JOIN questions q ON q.id = activity.question_id
                    WHERE activity.user_id = %s
                      AND q.part = %s
                      AND q.difficulty_level = %s
                    """,
                    (user_id, part, level),
                )
                cursor.execute(
                    """
                    DELETE FROM user_practice_sessions
                    WHERE user_id = %s
                      AND (
                          (source_type = 'level' AND part_scope = %s AND level = %s)
                          OR session_key = %s
                          OR session_key LIKE %s
                          OR session_key LIKE %s
                      )
                    """,
                    (
                        user_id,
                        str(part),
                        level,
                        f"toeic-practice:level-{level}:{part}",
                        f"toeic-practice:wrong-level-{part}-{level}:%",
                        f"%level-{level}%:{part}",
                    ),
                )
                cursor.execute(
                    """
                    DELETE FROM user_wrong_questions
                    WHERE user_id = %s AND source_type = 'level' AND part = %s AND level = %s
                    """,
                    (user_id, part, level),
                )
            elif source_type == "test":
                if test_id == "all":
                    cursor.execute(
                        """
                        DELETE activity
                        FROM user_question_activity activity
                        JOIN questions q ON q.id = activity.question_id
                        WHERE activity.user_id = %s
                          AND q.test_id IS NOT NULL
                        """,
                        (user_id,),
                    )
                    cursor.execute(
                        """
                        DELETE FROM user_practice_sessions
                        WHERE user_id = %s
                          AND (test_id IS NOT NULL OR session_key LIKE 'toeic-practice:%')
                        """,
                        (user_id,),
                    )
                    cursor.execute(
                        """
                        DELETE FROM user_wrong_questions
                        WHERE user_id = %s AND source_type = 'test'
                        """,
                        (user_id,),
                    )
                else:
                    cursor.execute(
                        """
                        DELETE activity
                        FROM user_question_activity activity
                        JOIN questions q ON q.id = activity.question_id
                        WHERE activity.user_id = %s
                          AND q.test_id = %s
                        """,
                        (user_id, test_id),
                    )
                    cursor.execute(
                        """
                        DELETE FROM user_practice_sessions
                        WHERE user_id = %s
                          AND (
                              test_id = %s
                              OR session_key = %s
                              OR session_key LIKE %s
                          )
                        """,
                        (
                            user_id,
                            test_id,
                            test_id,
                            f"toeic-practice:%{test_id}%",
                        ),
                    )
                    cursor.execute(
                        """
                        DELETE FROM user_wrong_questions
                        WHERE user_id = %s AND source_type = 'test' AND test_id = %s
                        """,
                        (user_id, test_id),
                    )

            # Recompute materialized totals from the surviving authoritative rows.
            # This handles both submitted-attempt activity and in-progress activity
            # removed by the scope cleanup without fragile delta bookkeeping.
            cursor.execute(
                """
                UPDATE users
                SET total_questions_answered = (
                        SELECT COUNT(*) FROM user_question_activity WHERE user_id = %s
                    ) + (
                        SELECT COUNT(*) FROM user_grammar_question_activity WHERE user_id = %s
                    ),
                    total_correct_answers = (
                        SELECT COALESCE(SUM(is_correct), 0)
                        FROM user_question_activity WHERE user_id = %s
                    ) + (
                        SELECT COALESCE(SUM(is_correct), 0)
                        FROM user_grammar_question_activity WHERE user_id = %s
                    ),
                    current_score = COALESCE((
                        SELECT MAX(total_score)
                        FROM test_attempts
                        WHERE user_id = %s
                          AND mode = 'exam'
                          AND total_questions = 200
                          AND answered_questions = 200
                          AND part IS NULL
                          AND COALESCE(
                              JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_partial')),
                              'false'
                          ) <> 'true'
                    ), 0)
                WHERE id = %s
                """,
                (user_id, user_id, user_id, user_id, user_id, user_id),
            )

            # If level attempts or all attempts were deleted, refresh user_level_stats
            if source_type in ("all", "level"):
                if source_type == "all":
                    cursor.execute("DELETE FROM user_level_stats WHERE user_id = %s", (user_id,))
                elif source_type == "level" and part is not None:
                    cursor.execute(
                        "DELETE FROM user_level_stats WHERE user_id = %s AND part = %s",
                        (user_id, part),
                    )
                    cursor.execute(
                        """
                        INSERT INTO user_level_stats (user_id, part, max_level_achieved, updated_at)
                        SELECT user_id, part, MAX(level), NOW()
                        FROM test_attempts
                        WHERE user_id = %s
                          AND mode = 'practice'
                          AND part = %s
                          AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.source')) = 'level_practice'
                          AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.is_wrong_retry')), 'false') NOT IN ('true', '1')
                          AND JSON_EXTRACT(metadata, '$.wrong_source') IS NULL
                          AND JSON_EXTRACT(metadata, '$.review_attempt_id') IS NULL
                          AND level BETWEEN 1 AND 5
                          AND total_questions > 0
                          AND answered_questions = total_questions
                          AND correct_answers BETWEEN 0 AND total_questions
                          AND correct_answers * 100 >= total_questions * 70
                        GROUP BY user_id, part
                        """,
                        (user_id, part),
                    )

    if source_type in ("all", "level"):
        try:
            cache_service.delete(f"user:level_stats:{user_id}")
        except Exception as exc:
            logger.warning(f"Failed to invalidate level_stats cache for {user_id}: {exc}")

    return {"success": True, "deletedCount": deleted_count}


def _award_batch_questions_xp(user_id: str, attempt_id: str, items: list, qid_index: int = 2, is_correct_index: int = 5) -> None:
    for row in items:
        q_id = str(row[qid_index])
        is_corr = bool(row[is_correct_index])
        try:
            award_practice_answer_xp(
                user_id=user_id,
                attempt_id=attempt_id,
                question_id=q_id,
                is_correct=is_corr,
            )
        except Exception:
            pass


@router.put("/study-activity/questions")
@router.post("/user-question-activity/batch")
def save_question_activity(
    payload: QuestionActivityPayload,
    background_tasks: BackgroundTasks,
    request: Request,
    user=Depends(get_current_user),
):
    if payload.sourceType == "test" and not payload.testId:
        raise HTTPException(status_code=400, detail="Thiếu mã đề thi.")
    if payload.sourceType == "level" and payload.level is None:
        raise HTTPException(status_code=400, detail="Thiếu Level luyện tập.")

    question_ids = sorted(list(dict.fromkeys(item.questionId for item in payload.answers)))
    placeholders = ", ".join("?" for _ in question_ids)
    cursor_placeholders = ", ".join("%s" for _ in question_ids)
    answer_map = {item.questionId: item.selectedAnswer.strip().upper() for item in payload.answers}
    answered_at_map = {
        item.questionId: parse_datetime(item.answeredAt or payload.answeredAt)
        for item in payload.answers
    }

    if payload.sourceType == "grammar":
        grammar_rows = db.fetch_all(
            f"""
            SELECT m.id AS membership_id, m.question_id, q.correct_answer
            FROM grammar_question_memberships m
            JOIN grammar_questions q ON q.id = m.question_id
            WHERE m.id IN ({placeholders})
            """,
            tuple(question_ids),
            use_cache=False,
        )
        grammar_map = {str(row["membership_id"]): row for row in grammar_rows}
        if len(grammar_map) != len(question_ids):
            raise HTTPException(status_code=400, detail="Danh sách câu hỏi ngữ pháp không hợp lệ.")
        values = [
            (
                user["id"], payload.attemptId, membership_id,
                str(grammar_map[membership_id]["question_id"]), answer_map[membership_id],
                1 if answer_map[membership_id] == str(grammar_map[membership_id].get("correct_answer") or "").upper() else 0,
                answered_at_map[membership_id],
            )
            for membership_id in question_ids
        ]
        with db.transaction() as conn:
            with conn.cursor() as cursor:
                # Idempotent delta computation for grammar questions
                cursor.execute(
                    f"""
                    SELECT membership_id, is_correct
                    FROM user_grammar_question_activity
                    WHERE user_id = %s AND attempt_id = %s AND membership_id IN ({cursor_placeholders})
                    """,
                    (user["id"], payload.attemptId, *question_ids),
                )
                prev_grammar_rows = cursor.fetchall()
                prev_grammar_map = {
                    str(r["membership_id"]): bool(r["is_correct"])
                    for r in prev_grammar_rows
                } if prev_grammar_rows else {}

                delta_g_answered = 0
                delta_g_correct = 0
                for mid in question_ids:
                    is_c = 1 if answer_map[mid] == str(grammar_map[mid].get("correct_answer") or "").upper() else 0
                    if mid not in prev_grammar_map:
                        delta_g_answered += 1
                        if is_c:
                            delta_g_correct += 1
                    else:
                        prev_c = 1 if prev_grammar_map[mid] else 0
                        delta_g_correct += (is_c - prev_c)

                cursor.executemany(
                    """
                    INSERT INTO user_grammar_question_activity (
                        user_id, attempt_id, membership_id, question_id,
                        selected_answer, is_correct, answered_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        question_id = VALUES(question_id), selected_answer = VALUES(selected_answer),
                        is_correct = VALUES(is_correct), answered_at = VALUES(answered_at)
                    """,
                    values,
                )
                if delta_g_answered or delta_g_correct:
                    cursor.execute(
                        """
                        UPDATE users
                        SET total_questions_answered = GREATEST(0, total_questions_answered + %s),
                            total_correct_answers = GREATEST(0, total_correct_answers + %s)
                        WHERE id = %s
                        """,
                        (delta_g_answered, delta_g_correct, user["id"]),
                    )
        if normalize_date(user.get("last_study_date")) != get_vietnam_today():
            background_tasks.add_task(record_practice_streak, user)
        background_tasks.add_task(_award_batch_questions_xp, user["id"], payload.attemptId, values, 3, 5)
        return {"success": True, "saved": len(values)}

    question_rows = db.fetch_all(
        f"SELECT id, test_id, part, difficulty_level, correct_answer FROM questions WHERE id IN ({placeholders})",
        tuple(question_ids),
        use_cache=False,
    )
    question_map = {str(row["id"]): row for row in question_rows}
    if len(question_map) != len(question_ids):
        raise HTTPException(status_code=400, detail="Danh sách câu hỏi luyện tập không hợp lệ.")
    if payload.sourceType == "test" and any(
        str(question_map[question_id]["test_id"]) != payload.testId
        for question_id in question_ids
    ):
        raise HTTPException(status_code=400, detail="Câu hỏi không thuộc đề thi đã chọn.")
    if payload.sourceType == "level" and any(
        int(question_map[question_id]["difficulty_level"]) != payload.level
        for question_id in question_ids
    ):
        raise HTTPException(status_code=400, detail="Câu hỏi không thuộc Level đã chọn.")

    existing_rows = db.fetch_all(
        f"""
        SELECT question_id, is_correct
        FROM user_question_activity
        WHERE user_id = ? AND attempt_id = ? AND question_id IN ({placeholders})
        """,
        tuple([user["id"], payload.attemptId, *question_ids]),
        use_cache=False,
    )
    previous_correctness = {
        str(row["question_id"]): bool(row["is_correct"])
        for row in existing_rows
    }

    # Query existing wrong questions to avoid executing DELETE on non-existent rows
    # (which creates unnecessary InnoDB gap locks and causes deadlocks under high concurrency)
    existing_wrong_rows = db.fetch_all(
        f"""
        SELECT question_id
        FROM user_wrong_questions
        WHERE user_id = ? AND source_type = ? AND question_id IN ({placeholders})
        """,
        tuple([user["id"], payload.sourceType, *question_ids]),
        use_cache=False,
    )
    existing_wrong_ids = {str(row["question_id"]) for row in existing_wrong_rows}

    delta_answered = 0
    delta_correct = 0
    values = []
    for question_id in question_ids:
        question = question_map[question_id]
        selected_answer = answer_map[question_id]
        is_corr = 1 if selected_answer == str(question.get("correct_answer") or "").upper() else 0
        if question_id not in previous_correctness:
            delta_answered += 1
            if is_corr:
                delta_correct += 1
        else:
            prev_corr = 1 if previous_correctness[question_id] else 0
            delta_correct += (is_corr - prev_corr)

        values.append((
            user["id"],
            payload.attemptId,
            question_id,
            int(question["part"]),
            selected_answer,
            is_corr,
            answered_at_map[question_id],
        ))
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.executemany(
                """
                INSERT INTO user_question_activity (
                    user_id, attempt_id, question_id, part, selected_answer, is_correct, answered_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    part = VALUES(part), selected_answer = VALUES(selected_answer),
                    is_correct = VALUES(is_correct), answered_at = VALUES(answered_at)
                """,
                values,
            )
            if delta_answered or delta_correct:
                cursor.execute(
                    """
                    UPDATE users
                    SET total_questions_answered = GREATEST(0, total_questions_answered + %s),
                        total_correct_answers = GREATEST(0, total_correct_answers + %s)
                    WHERE id = %s
                    """,
                    (delta_answered, delta_correct, user["id"]),
                )

            # Delete only rows that actually exist in user_wrong_questions (exact row lock, zero gap lock)
            to_delete_wrong = [
                qid for qid in question_ids
                if (answer_map[qid] == str(question_map[qid].get("correct_answer") or "").upper())
                and qid in existing_wrong_ids
            ]
            if to_delete_wrong:
                del_placeholders = ", ".join("%s" for _ in to_delete_wrong)
                cursor.execute(
                    f"""
                    DELETE FROM user_wrong_questions
                    WHERE user_id = %s AND source_type = %s AND question_id IN ({del_placeholders})
                    """,
                    (user["id"], payload.sourceType, *to_delete_wrong),
                )

            # Insert/update wrong questions in deterministic sorted order
            for question_id in question_ids:
                question = question_map[question_id]
                selected_answer = answer_map[question_id]
                is_correct = selected_answer == str(question.get("correct_answer") or "").upper()
                answered_at = answered_at_map[question_id]
                if not is_correct:
                    increment_wrong_count = (
                        question_id not in previous_correctness
                        or previous_correctness[question_id]
                    )
                    duplicate_update = (
                        "wrong_count = wrong_count + 1, last_wrong_at = VALUES(last_wrong_at)"
                        if increment_wrong_count
                        else "last_wrong_at = VALUES(last_wrong_at)"
                    )
                    cursor.execute(
                        f"""
                        INSERT INTO user_wrong_questions (
                            user_id, question_id, source_type, test_id, part, level,
                            wrong_count, first_wrong_at, last_wrong_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, 1, %s, %s)
                        ON DUPLICATE KEY UPDATE
                            test_id = VALUES(test_id), part = VALUES(part), level = VALUES(level),
                            {duplicate_update}
                        """,
                        (
                            user["id"], question_id, payload.sourceType,
                            str(question["test_id"]), int(question["part"]),
                            payload.level if payload.sourceType == "level" else None,
                            answered_at, answered_at,
                        ),
                    )
    if normalize_date(user.get("last_study_date")) != date.today():
        if request.headers.get("x-test-force-sync") == "1":
            record_practice_streak(user)
        else:
            background_tasks.add_task(record_practice_streak, user)
    background_tasks.add_task(_award_batch_questions_xp, user["id"], payload.attemptId, values, 2, 5)
    return {"success": True, "saved": len(values)}


@router.get("/wrong-questions")
def get_wrong_questions(
    source_type: Literal["test", "level"] = Query(...),
    test_id: Optional[str] = Query(default=None, max_length=100),
    part: Optional[int] = Query(default=None, ge=1, le=7),
    level: Optional[int] = Query(default=None, ge=1, le=5),
    user=Depends(get_current_user),
):
    clauses = ["w.user_id = ?", "w.source_type = ?"]
    params: List[Any] = [user["id"], source_type]
    if test_id:
        clauses.append("w.test_id = ?")
        params.append(test_id)
    if part is not None:
        clauses.append("w.part = ?")
        params.append(part)
    if level is not None:
        clauses.append("w.level = ?")
        params.append(level)
    rows = db.fetch_all(
        f"""
        SELECT w.question_id, w.test_id, w.source_type, w.part, w.level,
               w.wrong_count, w.first_wrong_at, w.last_wrong_at,
               t.name AS test_name, t.year AS test_year
        FROM user_wrong_questions w
        LEFT JOIN tests t ON t.id = w.test_id
        WHERE {' AND '.join(clauses)}
        ORDER BY w.last_wrong_at DESC
        """,
        tuple(params),
        use_cache=False,
    )
    return {
        "success": True,
        "data": [
            {
                "questionId": str(row["question_id"]),
                "testId": str(row["test_id"]) if row.get("test_id") else None,
                "sourceType": str(row["source_type"]),
                "part": int(row["part"]),
                "level": int(row["level"]) if row.get("level") is not None else None,
                "wrongCount": int(row["wrong_count"]),
                "firstWrongAt": row["first_wrong_at"].isoformat() if hasattr(row.get("first_wrong_at"), "isoformat") else str(row.get("first_wrong_at") or ""),
                "lastWrongAt": row["last_wrong_at"].isoformat() if hasattr(row.get("last_wrong_at"), "isoformat") else str(row.get("last_wrong_at") or ""),
                "testName": row.get("test_name"),
                "testYear": int(row["test_year"]) if row.get("test_year") else None,
            }
            for row in rows
        ],
    }


@router.delete("/wrong-questions")
def delete_wrong_questions(
    source_type: Literal["test", "level", "all"] = Query(...),
    test_id: Optional[str] = Query(default=None, max_length=100),
    part: Optional[int] = Query(default=None, ge=1, le=7),
    level: Optional[int] = Query(default=None, ge=1, le=5),
    user=Depends(get_current_user),
):
    if source_type == "test" and not test_id:
        raise HTTPException(status_code=400, detail="Thiếu mã đề thi cần xoá câu sai.")
    if source_type == "level" and (part is None or level is None):
        raise HTTPException(status_code=400, detail="Thiếu Part hoặc Level cần xoá câu sai.")

    clauses = ["user_id = %s"]
    params: List[Any] = [user["id"]]
    if source_type == "all":
        pass
    elif source_type == "test":
        clauses.append("source_type = 'test'")
        if test_id != "all":
            clauses.append("test_id = %s")
            params.append(test_id)
    else:
        clauses.extend(["source_type = 'level'", "part = %s", "level = %s"])
        params.extend([part, level])

    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                f"DELETE FROM user_wrong_questions WHERE {' AND '.join(clauses)}",
                tuple(params),
            )
            deleted_count = cursor.rowcount
    return {"success": True, "deletedCount": deleted_count}


@router.get("/study-activity")
def get_study_activity(
    year: int = Query(..., ge=2000, le=2100),
    student_id: Optional[str] = Query(default=None),
    user=Depends(get_current_user),
):
    """Return database-backed daily question counts, split by TOEIC Part."""
    target_user_id = user["id"]
    if student_id and student_id != user["id"]:
        if user.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Bạn không có quyền xem dữ liệu luyện tập này.")
        student = db.fetch_one(
            "SELECT id FROM users WHERE id = ? AND role = 'student'",
            (student_id,),
            use_cache=False,
        )
        if not student:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản Học sinh.")
        target_user_id = student["id"]

    # Attempts are stored as UTC-naive datetimes. Include a one-day buffer, then
    # convert to the product timezone before assigning an activity date.
    range_start = datetime(year, 1, 1) - timedelta(hours=7)
    range_end = datetime(year + 1, 1, 1) - timedelta(hours=7)
    rows = db.fetch_all(
        """
        SELECT id, mode, part, answered_questions, answers, question_ids, completed_at
        FROM test_attempts
        WHERE user_id = ? AND completed_at >= ? AND completed_at < ?
        ORDER BY completed_at ASC
        """,
        (target_user_id, range_start, range_end),
        use_cache=False,
    )
    activity_rows = db.fetch_all(
        """
        SELECT attempt_id, question_id, part, answered_at, 0 AS is_grammar
        FROM user_question_activity
        WHERE user_id = ? AND answered_at >= ? AND answered_at < ?
        ORDER BY answered_at ASC
        """,
        (target_user_id, range_start, range_end),
        use_cache=False,
    )
    grammar_activity_rows = db.fetch_all(
        """
        SELECT attempt_id, membership_id AS question_id, 5 AS part, answered_at, 1 AS is_grammar
        FROM user_grammar_question_activity
        WHERE user_id = ? AND answered_at >= ? AND answered_at < ?
        ORDER BY answered_at ASC
        """,
        (target_user_id, range_start, range_end),
        use_cache=False,
    )
    activity_rows.extend(grammar_activity_rows)
    synced_attempt_ids = {str(row["attempt_id"]) for row in activity_rows}
    synced_question_ids_by_attempt = defaultdict(set)
    for activity in activity_rows:
        synced_question_ids_by_attempt[str(activity["attempt_id"])].add(str(activity["question_id"]))

    parsed_rows = []
    all_question_ids = set()
    for row in rows:
        question_ids = [str(value) for value in parse_json(row.get("question_ids"), []) if value]
        answers = parse_json(row.get("answers"), {})
        answered_ids = {
            str(question_id)
            for question_id, answer in answers.items()
            if answer is not None and str(answer).strip()
        }
        # Old records occasionally have no answer object. Their answered count is
        # still usable for a single-Part attempt, handled by the fallback below.
        already_counted = synced_question_ids_by_attempt.get(str(row.get("id")), set())
        countable_ids = [
            question_id
            for question_id in question_ids
            if question_id in answered_ids and question_id not in already_counted
        ]
        all_question_ids.update(countable_ids)
        parsed_rows.append((row, countable_ids))

    question_parts = {}
    question_id_list = list(all_question_ids)
    for offset in range(0, len(question_id_list), 500):
        chunk = question_id_list[offset:offset + 500]
        placeholders = ", ".join("?" for _ in chunk)
        question_rows = db.fetch_all(
            f"SELECT id, part FROM questions WHERE id IN ({placeholders})",
            tuple(chunk),
            use_cache=False,
        )
        question_parts.update({str(item["id"]): int(item["part"]) for item in question_rows})

    days = defaultdict(lambda: {
        "totalQuestions": 0,
        "practiceQuestions": 0,
        "grammarQuestions": 0,
        "examQuestions": 0,
        "attempts": 0,
        "parts": {part: 0 for part in range(1, 8)},
    })
    activity_attempts_by_day = defaultdict(set)
    for activity in activity_rows:
        answered_at = activity.get("answered_at")
        if isinstance(answered_at, str):
            answered_at = parse_datetime(answered_at)
        if not answered_at:
            continue
        local_date = (answered_at + timedelta(hours=7)).date()
        if local_date.year != year:
            continue
        date_key = local_date.isoformat()
        part = int(activity["part"])
        day = days[date_key]
        day["parts"][part] += 1
        day["totalQuestions"] += 1
        day["practiceQuestions"] += 1
        if activity.get("is_grammar"):
            day["grammarQuestions"] += 1
        activity_attempts_by_day[date_key].add(str(activity["attempt_id"]))

    for row, countable_ids in parsed_rows:
        completed_at = row.get("completed_at")
        if not completed_at:
            continue
        if isinstance(completed_at, str):
            completed_at = parse_datetime(completed_at)
        local_date = (completed_at + timedelta(hours=7)).date()
        if local_date.year != year:
            continue

        day = days[local_date.isoformat()]
        part_counts = defaultdict(int)
        for question_id in countable_ids:
            part = question_parts.get(question_id)
            if part and 1 <= part <= 7:
                part_counts[part] += 1

        mapped_total = sum(part_counts.values())
        if mapped_total == 0 and row.get("part") and str(row.get("id")) not in synced_attempt_ids:
            # Backward compatibility for legacy single-Part rows without IDs.
            fallback_total = max(0, int(row.get("answered_questions") or 0))
            part_counts[int(row["part"])] += fallback_total
            mapped_total = fallback_total

        for part, count in part_counts.items():
            day["parts"][part] += count
        day["totalQuestions"] += mapped_total
        if row.get("mode") == "exam":
            day["examQuestions"] += mapped_total
        else:
            day["practiceQuestions"] += mapped_total
        if str(row.get("id")) not in synced_attempt_ids:
            day["attempts"] += 1

    for date_key, attempt_ids in activity_attempts_by_day.items():
        days[date_key]["attempts"] += len(attempt_ids)

    data = []
    for activity_date, values in sorted(days.items()):
        data.append({
            "date": activity_date,
            **{key: values[key] for key in (
                "totalQuestions", "practiceQuestions", "grammarQuestions",
                "examQuestions", "attempts"
            )},
            "parts": [
                {"part": part, "questions": values["parts"][part]}
                for part in range(1, 8)
            ],
        })

    return {
        "year": year,
        "timezone": "Asia/Bangkok",
        "updatedAt": datetime.utcnow().isoformat() + "Z",
        "data": data,
    }


@router.get("/vocabulary")
def get_vocabulary(user=Depends(get_current_user)):
    rows = db.fetch_all(
        "SELECT * FROM user_vocabulary WHERE user_id = ? ORDER BY created_at DESC",
        (user["id"],),
        use_cache=False,
    )
    for row in rows:
        row["synonyms"] = parse_json(row.get("synonyms"), [])
        row["remembered"] = bool(row.get("remembered"))
        row["bookmarked"] = bool(row.get("bookmarked"))
        if row.get("created_at"):
            row["created_at"] = row["created_at"].isoformat()
    return {"data": rows}


def _lock_vocabulary_owners(cursor, word_ids, user_id):
    """Only the owning student may upsert an existing global word ID."""
    if not word_ids:
        return
    placeholders = ", ".join("%s" for _ in word_ids)
    cursor.execute(
        f"SELECT id, user_id FROM user_vocabulary WHERE id IN ({placeholders}) FOR UPDATE",
        tuple(word_ids),
    )
    if any(str(row["user_id"]) != str(user_id) for row in cursor.fetchall()):
        raise HTTPException(status_code=404, detail="Không tìm thấy từ vựng.")


@router.put("/vocabulary/batch")
def save_vocabulary_batch(
    payload: VocabularyBatchPayload,
    user=Depends(get_current_user),
):
    unique_items: List[VocabularyPayload] = []
    seen_words = set()
    for item in payload.items:
        normalized_word = " ".join(item.word.strip().split()).lower()
        if normalized_word in seen_words:
            continue
        seen_words.add(normalized_word)
        unique_items.append(item)

    values = []
    for item in unique_items:
        created_at = parse_datetime(item.createdAt) if item.createdAt else datetime.utcnow()
        values.append((
            item.id,
            user["id"],
            " ".join(item.word.strip().split()),
            item.phonetic,
            item.partOfSpeech,
            item.meaningVi,
            item.definitionEn,
            item.exampleEn,
            item.exampleVi,
            json.dumps(item.synonyms, ensure_ascii=False),
            item.personalNote,
            item.aiSource,
            item.topicId,
            item.topicName,
            item.difficulty,
            int(item.remembered),
            int(item.bookmarked),
            created_at,
        ))

    with db.transaction() as conn:
        with conn.cursor() as cursor:
            _lock_vocabulary_owners(cursor, [item.id for item in unique_items], user["id"])
            cursor.executemany(
                """
                INSERT INTO user_vocabulary (
                    id, user_id, word, phonetic, part_of_speech, meaning_vi, definition_en,
                    example_en, example_vi, synonyms, personal_note, ai_source, topic_id,
                    topic_name, difficulty, remembered, bookmarked, created_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    id = IF(user_id = VALUES(user_id), VALUES(id), id), phonetic = IF(user_id = VALUES(user_id), VALUES(phonetic), phonetic),
                    part_of_speech = IF(user_id = VALUES(user_id), VALUES(part_of_speech), part_of_speech), meaning_vi = IF(user_id = VALUES(user_id), VALUES(meaning_vi), meaning_vi),
                    definition_en = IF(user_id = VALUES(user_id), VALUES(definition_en), definition_en), example_en = IF(user_id = VALUES(user_id), VALUES(example_en), example_en),
                    example_vi = IF(user_id = VALUES(user_id), VALUES(example_vi), example_vi), synonyms = IF(user_id = VALUES(user_id), VALUES(synonyms), synonyms),
                    personal_note = IF(user_id = VALUES(user_id), VALUES(personal_note), personal_note), ai_source = IF(user_id = VALUES(user_id), VALUES(ai_source), ai_source),
                    topic_id = IF(user_id = VALUES(user_id), VALUES(topic_id), topic_id), topic_name = IF(user_id = VALUES(user_id), VALUES(topic_name), topic_name),
                    difficulty = IF(user_id = VALUES(user_id), VALUES(difficulty), difficulty), remembered = IF(user_id = VALUES(user_id), VALUES(remembered), remembered),
                    bookmarked = IF(user_id = VALUES(user_id), VALUES(bookmarked), bookmarked)
                """,
                values,
            )
            override_values = [
                (
                    user["id"],
                    " ".join(item.word.strip().split()).lower(),
                    item.topicId,
                    item.topicName,
                )
                for item in unique_items
                if item.topicId != "ai"
            ]
            if override_values:
                cursor.executemany(
                    """
                    INSERT INTO user_vocabulary_topic_overrides (
                        user_id, word_key, topic_id, topic_name
                    ) VALUES (%s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        topic_id = IF(user_id = VALUES(user_id), VALUES(topic_id), topic_id), topic_name = IF(user_id = VALUES(user_id), VALUES(topic_name), topic_name)
                    """,
                    override_values,
                )

    return {
        "success": True,
        "syncedCount": len(unique_items),
        "duplicateInputCount": len(payload.items) - len(unique_items),
    }


@router.put("/vocabulary/{word_id}")
def save_vocabulary(
    word_id: str,
    payload: VocabularyPayload,
    user=Depends(get_current_user),
):
    if word_id != payload.id:
        raise HTTPException(status_code=400, detail="Vocabulary ID không khớp.")
    created_at = parse_datetime(payload.createdAt) if payload.createdAt else datetime.utcnow()
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            _lock_vocabulary_owners(cursor, [payload.id], user["id"])
            cursor.execute(
                """
                INSERT INTO user_vocabulary (
                    id, user_id, word, phonetic, part_of_speech, meaning_vi, definition_en,
                    example_en, example_vi, synonyms, personal_note, ai_source, topic_id,
                    topic_name, difficulty, remembered, bookmarked, created_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    id = IF(user_id = VALUES(user_id), VALUES(id), id), phonetic = IF(user_id = VALUES(user_id), VALUES(phonetic), phonetic),
                    part_of_speech = IF(user_id = VALUES(user_id), VALUES(part_of_speech), part_of_speech), meaning_vi = IF(user_id = VALUES(user_id), VALUES(meaning_vi), meaning_vi),
                    definition_en = IF(user_id = VALUES(user_id), VALUES(definition_en), definition_en), example_en = IF(user_id = VALUES(user_id), VALUES(example_en), example_en),
                    example_vi = IF(user_id = VALUES(user_id), VALUES(example_vi), example_vi), synonyms = IF(user_id = VALUES(user_id), VALUES(synonyms), synonyms),
                    personal_note = IF(user_id = VALUES(user_id), VALUES(personal_note), personal_note), ai_source = IF(user_id = VALUES(user_id), VALUES(ai_source), ai_source),
                    topic_id = IF(user_id = VALUES(user_id), VALUES(topic_id), topic_id), topic_name = IF(user_id = VALUES(user_id), VALUES(topic_name), topic_name),
                    difficulty = IF(user_id = VALUES(user_id), VALUES(difficulty), difficulty), remembered = IF(user_id = VALUES(user_id), VALUES(remembered), remembered),
                    bookmarked = IF(user_id = VALUES(user_id), VALUES(bookmarked), bookmarked)
                """,
                (
                    payload.id,
                    user["id"],
                    payload.word.strip(),
                    payload.phonetic,
                    payload.partOfSpeech,
                    payload.meaningVi,
                    payload.definitionEn,
                    payload.exampleEn,
                    payload.exampleVi,
                    json.dumps(payload.synonyms, ensure_ascii=False),
                    payload.personalNote,
                    payload.aiSource,
                    payload.topicId,
                    payload.topicName,
                    payload.difficulty,
                    int(payload.remembered),
                    int(payload.bookmarked),
                    created_at,
                ),
            )
    return {"success": True}


@router.delete("/vocabulary/{word_id}")
def delete_vocabulary(word_id: str, user=Depends(get_current_user)):
    db.execute(
        "DELETE FROM user_vocabulary WHERE id = ? AND user_id = ?",
        (word_id, user["id"]),
    )
    return {"success": True}


@router.post("/vocabulary/batch-delete")
def delete_vocabulary_batch(
    payload: VocabularyDeleteBatchPayload,
    user=Depends(get_current_user),
):
    if not payload.word_ids:
        return {"success": True, "deleted_count": 0}

    unique_ids = list(dict.fromkeys(payload.word_ids))
    placeholders = ", ".join(["?"] * len(unique_ids))
    params = [user["id"]] + unique_ids
    db.execute(
        f"DELETE FROM user_vocabulary WHERE user_id = ? AND id IN ({placeholders})",
        tuple(params),
    )
    return {"success": True}


@router.get("/vocabulary/topic-overrides")
def get_topic_overrides(user=Depends(get_current_user)):
    rows = db.fetch_all(
        """
        SELECT word_key, topic_id, topic_name
        FROM user_vocabulary_topic_overrides
        WHERE user_id = ?
        """,
        (user["id"],),
        use_cache=False,
    )
    return {"data": rows}


@router.put("/vocabulary/topic-overrides/{word_key}")
def save_topic_override(
    word_key: str,
    payload: TopicOverridePayload,
    user=Depends(get_current_user),
):
    normalized_key = payload.wordKey.strip().lower()
    if normalized_key != word_key.strip().lower():
        raise HTTPException(status_code=400, detail="Word key không khớp.")
    db.execute(
        """
        INSERT INTO user_vocabulary_topic_overrides (
            user_id, word_key, topic_id, topic_name
        ) VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            topic_id = VALUES(topic_id), topic_name = VALUES(topic_name)
        """,
        (user["id"], normalized_key, payload.topicId, payload.topicName),
    )
    return {"success": True}


@router.get("/vocabulary/topics")
def get_vocabulary_topics(user=Depends(get_current_user)):
    rows = db.fetch_all(
        """
        SELECT id, name, icon, description, word_ids, created_at
        FROM user_vocabulary_topics
        WHERE user_id = ?
        ORDER BY created_at DESC
        """,
        (user["id"],),
        use_cache=False,
    )
    data = []
    for row in rows:
        created_at = row.get("created_at")
        data.append({
            "id": str(row["id"]),
            "name": row.get("name") or "Chủ đề cá nhân",
            "icon": row.get("icon") or "briefcase",
            "description": row.get("description") or "",
            "wordIds": parse_json(row.get("word_ids"), []),
            "createdAt": created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at or ""),
        })
    return {"data": data}


@router.put("/vocabulary/topics/{topic_id}")
def save_vocabulary_topic(
    topic_id: str,
    payload: VocabularyTopicPayload,
    user=Depends(get_current_user),
):
    if topic_id != payload.id:
        raise HTTPException(status_code=400, detail="Topic ID không khớp.")

    created_at = parse_datetime(payload.createdAt) if payload.createdAt else datetime.utcnow()
    word_ids_json = (
        json.dumps(list(dict.fromkeys(payload.wordIds)), ensure_ascii=False)
        if payload.wordIds is not None
        else None
    )

    if word_ids_json is not None:
        db.execute(
            """
            INSERT INTO user_vocabulary_topics (
                id, user_id, name, icon, description, word_ids, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                icon = VALUES(icon),
                description = VALUES(description),
                word_ids = VALUES(word_ids)
            """,
            (
                payload.id,
                user["id"],
                payload.name.strip(),
                payload.icon.strip() or "briefcase",
                payload.description.strip(),
                word_ids_json,
                created_at,
            ),
        )
    else:
        db.execute(
            """
            INSERT INTO user_vocabulary_topics (
                id, user_id, name, icon, description, word_ids, created_at
            ) VALUES (?, ?, ?, ?, ?, '[]', ?)
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                icon = VALUES(icon),
                description = VALUES(description)
            """,
            (
                payload.id,
                user["id"],
                payload.name.strip(),
                payload.icon.strip() or "briefcase",
                payload.description.strip(),
                created_at,
            ),
        )
    return {"success": True}


@router.delete("/vocabulary/topics/{topic_id}")
def delete_vocabulary_topic(topic_id: str, user=Depends(get_current_user)):
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "DELETE FROM user_vocabulary_topics WHERE user_id = %s AND id = %s",
                (user["id"], topic_id),
            )
            cursor.execute(
                """
                UPDATE user_vocabulary
                SET topic_id = 'ai', topic_name = 'Từ đã tra bằng AI'
                WHERE user_id = %s AND topic_id = %s
                """,
                (user["id"], topic_id),
            )
            cursor.execute(
                "DELETE FROM user_vocabulary_topic_overrides WHERE user_id = %s AND topic_id = %s",
                (user["id"], topic_id),
            )
    return {"success": True}


@router.get("/practice-sessions/{session_key:path}")
def get_practice_session(
    session_key: str,
    user=Depends(get_current_user),
):
    row = db.fetch_one(
        """
        SELECT *
        FROM user_practice_sessions
        WHERE user_id = ? AND session_key = ?
        """,
        (user["id"], session_key),
        use_cache=False,
    )
    if not row:
        return {"session": None}
    return {
        "session": {
            "sessionKey": row["session_key"],
            "attemptId": row["attempt_id"],
            "sourceType": row["source_type"],
            "testId": row["test_id"],
            "level": row["level"],
            "partScope": row["part_scope"],
            "currentGroupIndex": row["current_group_index"],
            "secondsSpent": row["seconds_spent"],
            "answers": parse_json(row["answers"], {}),
            "checkedGroupIds": parse_json(row["checked_group_ids"], []),
            "notes": parse_json(row["notes"], {}),
            "annotations": parse_json(row["annotations"], {}),
            "updatedAt": row["updated_at"].isoformat() if row.get("updated_at") else None,
        }
    }


@router.put("/practice-sessions/{session_key:path}")
def save_practice_session(
    session_key: str,
    payload: PracticeSessionPayload,
    user=Depends(get_current_user),
):
    db.execute(
        """
        INSERT INTO user_practice_sessions (
            user_id, session_key, attempt_id, source_type, test_id, level,
            part_scope, current_group_index, seconds_spent, answers,
            checked_group_ids, notes, annotations, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
        ON DUPLICATE KEY UPDATE
            attempt_id = VALUES(attempt_id),
            source_type = VALUES(source_type),
            test_id = VALUES(test_id),
            level = VALUES(level),
            part_scope = VALUES(part_scope),
            current_group_index = VALUES(current_group_index),
            seconds_spent = VALUES(seconds_spent),
            answers = VALUES(answers),
            checked_group_ids = VALUES(checked_group_ids),
            notes = VALUES(notes),
            annotations = VALUES(annotations),
            updated_at = UTC_TIMESTAMP()
        """,
        (
            user["id"],
            session_key,
            payload.attemptId,
            payload.sourceType,
            payload.testId,
            payload.level,
            payload.partScope,
            payload.currentGroupIndex,
            payload.secondsSpent,
            json.dumps(payload.answers, ensure_ascii=False),
            json.dumps(payload.checkedGroupIds, ensure_ascii=False),
            json.dumps(payload.notes, ensure_ascii=False),
            json.dumps(payload.annotations, ensure_ascii=False),
        ),
    )
    return {"status": "saved"}


@router.delete("/practice-sessions/{session_key:path}")
def delete_practice_session(
    session_key: str,
    user=Depends(get_current_user),
):
    db.execute(
        """
        DELETE FROM user_practice_sessions
        WHERE user_id = ? AND session_key = ?
        """,
        (user["id"], session_key),
    )
    return {"status": "deleted"}


@router.delete("/practice-sessions")
def clear_practice_sessions(
    test_id: Optional[str] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    part: Optional[int] = Query(default=None),
    level: Optional[int] = Query(default=None),
    all_sessions: bool = Query(default=False),
    user=Depends(get_current_user),
):
    if all_sessions:
        db.execute(
            "DELETE FROM user_practice_sessions WHERE user_id = ?",
            (user["id"],),
        )
    elif source_type == "level" and part is not None and level is not None:
        db.execute(
            """
            DELETE FROM user_practice_sessions
            WHERE user_id = ?
              AND (
                  (source_type = 'level' AND part_scope = ? AND level = ?)
                  OR session_key = ?
                  OR session_key LIKE ?
                  OR session_key LIKE ?
              )
            """,
            (
                user["id"],
                str(part),
                level,
                f"toeic-practice:level-{level}:{part}",
                f"toeic-practice:wrong-level-{part}-{level}:%",
                f"%level-{level}%:{part}",
            ),
        )
    elif test_id:
        db.execute(
            """
            DELETE FROM user_practice_sessions
            WHERE user_id = ?
              AND (
                  test_id = ?
                  OR session_key = ?
                  OR session_key LIKE ?
              )
            """,
            (
                user["id"],
                test_id,
                test_id,
                f"toeic-practice:%{test_id}%",
            ),
        )
    return {"status": "deleted"}


class BulkWrongQuestionsSyncPayload(BaseModel):
    items: List[Dict[str, Any]] = Field(default_factory=list)


@router.post("/wrong-questions/bulk-sync")
def bulk_sync_wrong_questions(
    payload: BulkWrongQuestionsSyncPayload,
    user=Depends(get_current_user),
):
    if not payload.items:
        return {"success": True, "syncedCount": 0}

    question_ids = list(dict.fromkeys(
        str(item.get("questionId") or item.get("question_id") or "")
        for item in payload.items
        if item.get("questionId") or item.get("question_id")
    ))
    if not question_ids:
        return {"success": True, "syncedCount": 0}

    placeholders = ", ".join("?" for _ in question_ids)
    question_rows = db.fetch_all(
        f"SELECT id, test_id, part, difficulty_level FROM questions WHERE id IN ({placeholders})",
        tuple(question_ids),
        use_cache=False,
    )
    question_map = {str(row["id"]): row for row in question_rows}

    values = []
    for item in payload.items:
        qid = str(item.get("questionId") or item.get("question_id") or "")
        if qid not in question_map:
            continue
        q = question_map[qid]
        source_type = "level" if item.get("sourceType") == "level" else "test"
        test_id = str(item.get("testId") or q.get("test_id") or "")
        part = int(item.get("part") or q.get("part") or 1)
        level = int(item.get("level") or q.get("difficulty_level") or 1) if source_type == "level" else None
        updated_at = parse_datetime(item.get("updatedAt") or item.get("last_wrong_at") or "")
        values.append((
            user["id"], qid, source_type, test_id, part, level, updated_at, updated_at
        ))

    if values:
        with db.transaction() as conn:
            with conn.cursor() as cursor:
                cursor.executemany(
                    """
                    INSERT INTO user_wrong_questions (
                        user_id, question_id, source_type, test_id, part, level,
                        wrong_count, first_wrong_at, last_wrong_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, 1, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        test_id = VALUES(test_id), part = VALUES(part), level = VALUES(level),
                        last_wrong_at = VALUES(last_wrong_at)
                    """,
                    values,
                )
    return {"success": True, "syncedCount": len(values)}
