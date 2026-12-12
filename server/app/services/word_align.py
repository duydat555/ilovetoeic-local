"""Map a flat list of timed words (from speech recognition) onto existing sentence windows. Pure functions, no I/O."""
from __future__ import annotations

import re
from typing import Dict, List, Optional

MAX_WORDS = 120
EDGE_TOLERANCE = 0.15  # seconds a word may stick out of its sentence window (recognition jitter)


def _tokens(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9À-ỹ']+", text or ""))


def align_words(windows: List[dict], words: List[dict]) -> Dict[str, Optional[List[dict]]]:
    """windows: [{"id", "start", "end", "text"?}] ; words: [{"word", "start", "end"}] in any order, absolute seconds.

    Returns {window id: [{"word","start","end"}] or None}. A word belongs to the window that contains its midpoint
    (with a small tolerance, the nearest window wins). A window gets None (skipped) when it has no words, more than
    MAX_WORDS, or, if `text` is given, when the number of words differs a lot from the words of the text: the audio
    then does not match the sentence and wrong karaoke is worse than none.
    """
    result: Dict[str, Optional[List[dict]]] = {str(w["id"]): None for w in windows}
    buckets: Dict[str, List[dict]] = {k: [] for k in result}
    clean = []
    for item in words:
        try:
            text = re.sub(r"\s+", " ", str(item.get("word") or "")).strip()
            start, end = float(item["start"]), float(item["end"])
        except (KeyError, TypeError, ValueError):
            continue
        if text and end >= start >= 0:
            clean.append({"word": text[:40], "start": start, "end": end})
    clean.sort(key=lambda w: (w["start"], w["end"]))
    for word in clean:
        mid = (word["start"] + word["end"]) / 2
        best, best_gap = None, None
        for win in windows:
            ws, we = float(win["start"]), float(win["end"])
            gap = 0.0 if ws <= mid <= we else min(abs(mid - ws), abs(mid - we))
            if gap <= EDGE_TOLERANCE and (best_gap is None or gap < best_gap):
                best, best_gap = win, gap
        if best is not None:
            buckets[str(best["id"])].append(word)
    for win in windows:
        key, found = str(win["id"]), buckets[str(win["id"])]
        if not found or len(found) > MAX_WORDS:
            continue
        expected = _tokens(win.get("text") or "")
        if expected and abs(len(found) - expected) > max(2, expected * 0.4):
            continue
        ws, we = float(win["start"]), float(win["end"])
        out, cursor = [], ws
        for word in found:
            start = min(max(word["start"], cursor, ws), we)
            end = min(max(word["end"], start), we)
            out.append({"word": word["word"], "start": round(start, 3), "end": round(end, 3)})
            cursor = start
        result[key] = out
    return result
