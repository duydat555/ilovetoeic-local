"""Aggregate per-word pronunciation results into the learner's weakest sounds (pure, no model)."""
from __future__ import annotations

from collections import Counter
from typing import Dict, Iterable, List, Optional

from ..pronunciation.align import TIPS_VI

WEAK_BELOW = 70
MAX_SOUNDS = 5


def aggregate_weak_sounds(words: Iterable[dict], limit: int = MAX_SOUNDS) -> List[Dict[str, str]]:
    """words: scorer output items {word, score, tip, phonemes:[{expected, heard, ok}]}.
    A sound counts only in a word that scored under 70 and where the heard phoneme really differs."""
    counts: Counter = Counter()
    example: Dict[str, tuple] = {}     # phoneme -> (score, word, tip): keep the worst-scoring word as the example
    for w in words:
        score = w.get("score", 100)
        if score >= WEAK_BELOW:
            continue
        for p in w.get("phonemes") or []:
            expected = p.get("expected")
            if not expected or p.get("ok") or p.get("heard") == expected:
                continue
            counts[expected] += 1
            if expected not in example or score < example[expected][0]:
                example[expected] = (score, str(w.get("word", "")).lower(), w.get("tip") or "")
    ranked = sorted(counts, key=lambda ph: (-counts[ph], example[ph][0], ph))
    return [{"phoneme": ph, "example": example[ph][1], "tip": TIPS_VI.get(ph) or example[ph][2]} for ph in ranked[:limit]]


def mean_word_score(words: Iterable[dict]) -> Optional[float]:
    scores = [w["score"] for w in words if isinstance(w.get("score"), (int, float))]
    return sum(scores) / len(scores) if scores else None


def pronunciation_score_0_5(words: Iterable[dict]) -> Optional[int]:
    mean = mean_word_score(words)
    return None if mean is None else min(5, max(0, round(mean / 20)))
