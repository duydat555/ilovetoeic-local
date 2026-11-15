"""AI moderation for the community chat. Fails open: if the AI is down, chatting keeps working."""
from __future__ import annotations

import re
import uuid
from typing import Dict

from app.db import db
from app.routers.features import global_flags
from app.services.ai_client import AiTaskError, ai_router

TIMEOUT_SECONDS = 6.0
_TRIVIAL = re.compile(r"^[\W_]*$|^.{0,3}$", re.S)   # emoji/punctuation only, or up to 3 characters


def log(user_id: str, content: str, verdict: Dict[str, str]) -> None:
    db.execute("INSERT INTO chat_moderation_log (id, user_id, content, verdict, category, reason) VALUES (?, ?, ?, ?, ?, ?)",
               (str(uuid.uuid4()), user_id, content[:1000], verdict["verdict"], verdict["category"], verdict["reason"][:255]),
               invalidate_cache=False)


async def check(user: dict, content: str) -> Dict[str, str]:
    """Returns {"verdict": ok|warn|block, "category", "reason"}. Admins and trivial messages are never checked."""
    ok = {"verdict": "ok", "category": "none", "reason": ""}
    if user.get("role") == "admin" or _TRIVIAL.match(content) or not ai_router.enabled or not global_flags().get("ai_voice"):
        return ok
    try:
        verdict = await ai_router.post_task("moderate", {"text": content}, timeout=TIMEOUT_SECONDS)
    except Exception:  # AiTaskError, timeout, network: let the message through
        return ok
    if verdict.get("verdict") in ("warn", "block"):
        try:
            log(user["id"], content, verdict)
        except Exception:
            pass
    return verdict
