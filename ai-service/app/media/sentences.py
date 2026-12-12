"""Turn Whisper's timed words into sentence-sized subtitle segments for dictation practice."""
from __future__ import annotations

import re
from typing import Dict, List

TERMINAL = re.compile(r"[.!?…]['\")\]]*$")
PAUSE_SPLIT_SECONDS = 0.9          # a long silence is a natural break even without punctuation


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def sentences_from_words(words: List[Dict], max_seconds: float = 14.0, max_words: int = 28,
                         min_seconds: float = 1.2) -> List[Dict]:
    """words: [{"word": " Hello", "start": 0.0, "end": 0.4}, ...] in order.

    Segments end at sentence punctuation, at a long pause, or when they get too long. Segments shorter than
    `min_seconds` are merged into their neighbour so the learner never gets a one-word clip.
    """
    segments: List[Dict] = []
    current: List[Dict] = []

    def flush() -> None:
        if current:
            text = _clean("".join(w["word"] if w["word"].startswith(" ") else " " + w["word"] for w in current))
            if text:
                segments.append({"start": round(float(current[0]["start"]), 2), "end": round(float(current[-1]["end"]), 2), "text": text,
                                 "words": [{"word": _clean(w["word"]), "start": round(float(w["start"]), 3), "end": round(float(w["end"]), 3)}
                                           for w in current if _clean(w["word"])]})
            current.clear()

    for index, word in enumerate(words):
        if not _clean(word.get("word", "")):
            continue
        current.append(word)
        text = word["word"].strip()
        following = words[index + 1] if index + 1 < len(words) else None
        pause = following is not None and float(following["start"]) - float(word["end"]) >= PAUSE_SPLIT_SECONDS
        too_long = float(word["end"]) - float(current[0]["start"]) >= max_seconds or len(current) >= max_words
        if TERMINAL.search(text) or pause or too_long:
            flush()
    flush()

    merged: List[Dict] = []
    for segment in segments:
        if merged and (segment["end"] - segment["start"] < min_seconds or merged[-1]["end"] - merged[-1]["start"] < min_seconds) \
                and segment["end"] - merged[-1]["start"] <= max_seconds * 1.3:
            merged[-1] = {"start": merged[-1]["start"], "end": segment["end"], "text": f"{merged[-1]['text']} {segment['text']}",
                         "words": merged[-1]["words"] + segment["words"]}
        else:
            merged.append(segment)
    return merged
