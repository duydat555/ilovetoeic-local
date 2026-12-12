"""Assemble the Speaking Hub `summary.report` from what code measured plus the LLM's judgement (pure)."""
from __future__ import annotations

from typing import Dict, List, Optional

SCORE_NAMES = ("fluency", "grammar", "vocabulary", "pronunciation", "argument")


def build_report(*, kind: str, goals: List[dict], stars: Optional[int], fluency: dict, weak_sounds: List[dict],
                 pronunciation: Optional[int], judged: Optional[dict]) -> dict:
    """judged = cleaned output of the `session_report` task, or None when it failed (scores then stay null)."""
    scores: Optional[Dict[str, Optional[int]]] = None
    if judged is not None:
        scores = {name: judged["scores"].get(name) for name in SCORE_NAMES}
        scores["pronunciation"] = pronunciation          # measured by the phoneme model, or null: never invented
        if kind != "debate":
            scores["argument"] = None
    return {
        "scores": scores,
        "fluency": fluency,
        "mistakes": list(judged["mistakes"])[:5] if judged else [],
        "phrases": list(judged["phrases"])[:5] if judged else [],
        "weak_sounds": weak_sounds[:5],
        "goals": [{"id": g["id"], "text": g["text"], "done": bool(g["done"])} for g in goals],
        "stars": stars if kind in ("mission", "story") else None,
        "tips": list(judged["tips"])[:3] if judged else [],
    }
