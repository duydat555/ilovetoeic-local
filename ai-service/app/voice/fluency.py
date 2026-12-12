"""Speaking fluency measured by code from the learner's own turns (never estimated by the LLM).

A turn is {"text", "lang", "seconds": float | None, "words": [{"word", "start", "end"}] | None}.
Only English turns are measured: Vietnamese rescue turns say nothing about English fluency."""
from __future__ import annotations

import re
from typing import Dict, Iterable, List, Optional

PAUSE_SECONDS = 1.0

# Longest first so "you know" is not counted as two things. "like" is a filler only when it is not a verb, which a
# pure function cannot know, so it counts when it opens a clause or sits between commas/pauses.
_MULTI = ("you know", "i mean")
_SINGLE = ("um", "umm", "uh", "uhh", "er", "erm", "hmm")
_CANON = {"umm": "um", "uhh": "uh", "erm": "er"}
_WORD = re.compile(r"[a-z']+")


def tokens(text: str) -> List[str]:
    return _WORD.findall((text or "").lower())


def count_fillers(text: str) -> Dict[str, int]:
    """{'um': 2, 'like': 1, ...}: English hesitation fillers in `text`."""
    lowered = (text or "").lower()
    found: Dict[str, int] = {}

    def add(name: str, n: int = 1) -> None:
        name = _CANON.get(name, name)
        found[name] = found.get(name, 0) + n

    for phrase in _MULTI:
        n = len(re.findall(rf"\b{phrase}\b", lowered))
        if n:
            add(phrase, n)
            lowered = re.sub(rf"\b{phrase}\b", " ", lowered)
    words = tokens(lowered)
    for word in words:
        if word in _SINGLE:
            add(word)
    # "like" as a filler: after a comma or at the start of a sentence ("Like, I went..."), or ", like,".
    n = len(re.findall(r"(?:^|[,.!?]\s*)like\s*,", lowered))
    n += len(re.findall(r",\s*like\b(?!\s*,)", lowered))
    if n:
        add("like", n)
    return found


def fluency_stats(turns: Iterable[dict]) -> dict:
    words = timed_words = 0
    seconds = 0.0
    pauses: Optional[int] = None
    fillers: Dict[str, int] = {}
    for turn in turns:
        if turn.get("lang") not in (None, "en"):
            continue
        count = len(tokens(turn.get("text", "")))
        words += count
        for name, n in count_fillers(turn.get("text", "")).items():
            fillers[name] = fillers.get(name, 0) + n
        turn_seconds = turn.get("seconds")
        if turn_seconds:
            seconds += float(turn_seconds)
            timed_words += count
        timings = turn.get("words")
        if timings and len(timings) > 1:
            gaps = sum(1 for a, b in zip(timings, timings[1:]) if float(b["start"]) - float(a["end"]) > PAUSE_SECONDS)
            pauses = (pauses or 0) + gaps
    wpm = round(timed_words / seconds * 60) if seconds > 0 else 0
    return {"words": words, "speaking_seconds": round(seconds, 1), "wpm": wpm, "pauses": pauses,
            "fillers": fillers, "filler_total": sum(fillers.values())}
