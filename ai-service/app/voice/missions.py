"""Mission bookkeeping in pure code: phrase matching and the unlock rule for hidden goals."""
from __future__ import annotations

import re
from typing import Dict, Iterable, List, Set


def norm(text: str) -> str:
    """Lowercase, punctuation-free, single-spaced, with apostrophes dropped (I'd -> id) so ASR spellings match."""
    return " ".join(re.sub(r"[^\w\s]", " ", (text or "").lower().replace("'", "").replace("’", "")).split())


def phrase_in(text: str, phrase: str) -> bool:
    p = norm(phrase)
    return bool(p) and f" {p} " in f" {norm(text)} "


def matched_phrases(text: str, phrases: Iterable[str]) -> List[str]:
    return [p for p in phrases if isinstance(p, str) and phrase_in(text, p)]


class Missions:
    def __init__(self, goals: Iterable[dict]):
        self.goals: List[Dict] = []
        for g in goals if isinstance(goals, (list, tuple)) else []:
            if isinstance(g, dict) and str(g.get("text") or "").strip():
                self.goals.append({
                    "id": str(g.get("id") or f"g{len(self.goals) + 1}")[:20], "text": str(g["text"]).strip()[:200],
                    "hidden": bool(g.get("hidden")), "done": False,
                    "phrases": [str(p)[:80] for p in (g.get("phrases") or []) if isinstance(p, str) and p.strip()][:6]})
        self.unlocked: Set[str] = set()
        self.unlock_order: List[str] = []

    def __bool__(self) -> bool:
        return bool(self.goals)

    def is_visible(self, goal: dict) -> bool:
        return not goal["hidden"] or goal["id"] in self.unlocked

    def visible(self) -> List[dict]:
        return [g for g in self.goals if self.is_visible(g)]

    def payload(self) -> List[dict]:
        return [{"id": g["id"], "text": g["text"], "done": g["done"], "hidden": g["hidden"]} for g in self.visible()]

    def update_unlocks(self) -> List[str]:
        """Hidden goals open once every plainly visible goal is done, or two are done when there are more than two."""
        base = [g for g in self.goals if not g["hidden"]]
        done = sum(1 for g in base if g["done"])
        if base and (done == len(base) or (len(base) > 2 and done >= 2)):
            new = [g["id"] for g in self.goals if g["hidden"] and g["id"] not in self.unlocked]
            self.unlocked.update(new)
            return new
        return []

    def pending(self) -> List[dict]:
        return [g for g in self.visible() if not g["done"]]

    def apply_phrases(self, text: str) -> bool:
        """Mark visible goals done when the learner said one of the goal's phrases. True if anything changed."""
        changed = False
        for g in self.pending():
            if g["phrases"] and matched_phrases(text, g["phrases"]):
                g["done"] = changed = True
        return changed

    def mark_done(self, ids: Iterable[str]) -> bool:
        wanted, changed = set(ids), False
        for g in self.pending():
            if g["id"] in wanted:
                g["done"] = changed = True
        return changed

    def needing_llm(self) -> List[dict]:
        """Open goals without phrases can only be judged by the model; goals with phrases are code-only."""
        return [g for g in self.pending() if not g["phrases"]]

    def stars(self, learner_turns: int):
        visible = [g for g in self.goals if not g["hidden"]] or self.goals   # a bonus goal never lowers the stars
        if not visible:
            return None
        done = sum(1 for g in visible if g["done"])
        if done == 0:
            return 1 if learner_turns >= 2 else None
        if done == len(visible):
            return 3
        return 2 if done * 2 >= len(visible) else 1
