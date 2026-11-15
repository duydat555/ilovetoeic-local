"""Pure learning-science helpers for Phase 5: spaced repetition, knowledge tracing, vector search.

No database or network here, so every rule can be unit tested.
"""
from __future__ import annotations

import hashlib
import math
import struct
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

# ----------------------------------------------------------------------------- spaced repetition (SM-2 style)
GRADES = ("again", "hard", "good", "easy")
MIN_EASE = 1.3


def schedule(ease: float, interval_days: int, reps: int, lapses: int, grade: str) -> Dict[str, float]:
    """Next state of a flashcard after a review. `due_minutes` is how long until it comes back."""
    if grade not in GRADES:
        raise ValueError(f"unknown grade {grade!r}")
    if grade == "again":
        return {"ease": max(MIN_EASE, ease - 0.2), "interval_days": 0, "reps": 0, "lapses": lapses + 1, "due_minutes": 10}
    if grade == "hard":
        interval = max(1, round(max(interval_days, 1) * 1.2))
        ease = max(MIN_EASE, ease - 0.15)
    else:
        if reps == 0:
            interval = 1 if grade == "good" else 3
        elif reps == 1:
            interval = 3 if grade == "good" else 5
        else:
            interval = round(interval_days * ease * (1.3 if grade == "easy" else 1.0))
        interval = max(interval, interval_days + 1)
        if grade == "easy":
            ease += 0.15
    return {"ease": round(ease, 3), "interval_days": interval, "reps": reps + 1, "lapses": lapses, "due_minutes": interval * 1440}


# ----------------------------------------------------------------------------- knowledge tracing (BKT)
P_INIT, P_LEARN, P_SLIP, P_GUESS = 0.25, 0.12, 0.10, 0.25   # 4-option multiple choice: guessing gives 25%


def bkt_mastery(answers: Iterable[bool]) -> float:
    """Probability that the learner knows a skill, after a chronological list of right/wrong answers."""
    known = P_INIT
    for correct in answers:
        if correct:
            evidence = known * (1 - P_SLIP) / (known * (1 - P_SLIP) + (1 - known) * P_GUESS)
        else:
            evidence = known * P_SLIP / (known * P_SLIP + (1 - known) * (1 - P_GUESS))
        known = evidence + (1 - evidence) * P_LEARN
    return known


MASTERED = 0.8
MIN_ANSWERS = 5


def recommend(history: Dict[Tuple[int, int], List[bool]], parts: Sequence[int] = (1, 2, 3, 4, 5, 6, 7)) -> List[dict]:
    """For every part: mastery per level, the level to practise next, and why.

    A learner moves up a level once the level below is mastered; otherwise they stay and consolidate.
    `history[(part, level)]` is the chronological list of answers.
    """
    out = []
    for part in parts:
        levels = {lv: bkt_mastery(history.get((part, lv), [])) for lv in range(1, 6)}
        counts = {lv: len(history.get((part, lv), [])) for lv in range(1, 6)}
        answered = sum(counts.values())
        if answered < MIN_ANSWERS:
            out.append({"part": part, "level": 1, "mastery": None, "answered": answered,
                        "reason": "Bạn chưa làm đủ câu ở Part này, hãy bắt đầu từ Level 1 để hệ thống hiểu trình độ của bạn."})
            continue
        level = 1
        for lv in range(1, 5):
            if counts[lv] >= MIN_ANSWERS and levels[lv] >= MASTERED:
                level = lv + 1
            else:
                break
        mastery = levels[level] if counts[level] else levels[max(1, level - 1)]
        if counts[level] < MIN_ANSWERS:
            reason = f"Bạn đã vững Level {level - 1}, hãy thử Level {level}." if level > 1 else "Hãy làm thêm vài câu Level 1."
        elif mastery >= MASTERED:
            reason = f"Level {level} đã vững, bạn đang ở mức cao nhất."
        elif mastery < 0.45:
            reason = f"Level {level} còn khó, hãy ôn kỹ lại các câu sai rồi luyện thêm."
        else:
            reason = f"Level {level} đang tiến bộ, luyện thêm để chắc hơn."
        out.append({"part": part, "level": level, "mastery": round(mastery, 3), "answered": answered, "reason": reason})
    return out


def pick_focus(items: List[dict]) -> Optional[dict]:
    """The part to practise first: the one with the lowest mastery, or one not started yet."""
    if not items:
        return None
    return min(items, key=lambda it: (-1.0 if it["mastery"] is None else it["mastery"], it["part"]))


# ----------------------------------------------------------------------------- vectors
def text_hash(text: str) -> str:
    return hashlib.md5(text.encode("utf-8")).hexdigest()


def pack(vector: Sequence[float]) -> bytes:
    return struct.pack(f"<{len(vector)}f", *vector)


def unpack(blob: bytes) -> List[float]:
    return list(struct.unpack(f"<{len(blob) // 4}f", blob))


def normalise(vector: Sequence[float]) -> List[float]:
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]
