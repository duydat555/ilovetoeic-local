"""Backfill of per-word timings (`listening_sentences.words`) for lessons that have none.

Audio comes from the media dir only (remote URLs are skipped); the file goes to ai-service `/media/transcribe` and the
returned word timestamps are mapped onto the existing sentences by time. Existing sentences are never rewritten,
only their empty `words` column is filled.
"""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import unquote, urlparse

from app import config
from app.db import db
from app.services.ai_client import AiTaskError, ai_router
from app.services.word_align import align_words

MAX_FILE_BYTES = 300 * 1024 * 1024  # ai-service refuses bigger files

state: Dict[str, Any] = {"running": False, "setsDone": 0, "setsTotal": 0, "sentencesUpdated": 0, "sentencesSkipped": 0, "error": None}


def resolve_media(audio_url: Optional[str]) -> Optional[Path]:
    """/media/<path> (or the same path on any host named like our media dir) -> a readable file under MEDIA_DIR, else None."""
    if not audio_url:
        return None
    parts = urlparse(audio_url)
    if parts.scheme in ("http", "https"):
        return None  # remote (R2 etc.): not readable here
    path = unquote(parts.path)
    if not path.startswith("/media/"):
        return None
    root = Path(config.MEDIA_DIR).resolve()
    target = (root / path[len("/media/"):]).resolve()
    if root not in target.parents or not target.is_file():
        return None
    return target


def _pending_rows(set_id: Optional[str]) -> List[dict]:
    sql = ("SELECT id, set_id, audio_url, start_time, end_time, text FROM listening_sentences "
           "WHERE (words IS NULL OR JSON_LENGTH(words) = 0)")
    params: tuple = ()
    if set_id:
        sql += " AND set_id = ?"
        params = (set_id,)
    return db.fetch_all(sql + " ORDER BY set_id, order_index", params, use_cache=False) or []


async def backfill(set_id: Optional[str] = None, limit: Optional[int] = None) -> None:
    """Runs until done; progress and the outcome live in `state`. Never raises."""
    state.update(running=True, setsDone=0, setsTotal=0, sentencesUpdated=0, sentencesSkipped=0, error=None)
    try:
        rows = await asyncio.to_thread(_pending_rows, set_id)
        by_set: Dict[str, List[dict]] = {}
        for row in rows:
            by_set.setdefault(row["set_id"], []).append(row)
        sets = list(by_set.items())[:limit] if limit else list(by_set.items())
        state["setsTotal"] = len(sets)
        for _sid, sentences in sets:
            try:
                await _backfill_set(sentences)
            except AiTaskError as exc:
                state["sentencesSkipped"] += len(sentences)
                state["error"] = exc.message[:300]
                if exc.status in (503, 404):  # ai-service down or without the word-timing feature: stop, do not burn through
                    break
            state["setsDone"] += 1
    except Exception as exc:  # pragma: no cover - defensive
        state["error"] = f"{type(exc).__name__}: {exc}"[:300]
    finally:
        state["running"] = False


async def _backfill_set(sentences: List[dict]) -> None:
    by_file: Dict[Path, List[dict]] = {}
    for s in sentences:
        file = resolve_media(s["audio_url"])
        if file is None or file.stat().st_size > MAX_FILE_BYTES:
            state["sentencesSkipped"] += 1
            continue
        by_file.setdefault(file, []).append(s)
    for file, group in by_file.items():
        raw = await asyncio.to_thread(file.read_bytes)
        found = await ai_router.request("/media/transcribe", content=raw, params={"language": "en", "suffix": file.suffix.lower()},
                                        timeout=1800.0)
        flat = [w for seg in found.get("segments", []) for w in (seg.get("words") or [])]
        if not flat:
            state["sentencesSkipped"] += len(group)
            raise AiTaskError(422, "ai-service chưa trả mốc thời gian từng từ (cần bản ai-service mới).")
        windows = [{"id": s["id"], "start": s["start_time"], "end": s["end_time"], "text": s["text"]} for s in group]
        aligned = align_words(windows, flat)
        for s in group:
            words = aligned.get(str(s["id"]))
            if not words:
                state["sentencesSkipped"] += 1
                continue
            await asyncio.to_thread(db.execute, "UPDATE listening_sentences SET words = ? WHERE id = ?",
                                    (json.dumps(words, ensure_ascii=False), s["id"]))
            state["sentencesUpdated"] += 1
