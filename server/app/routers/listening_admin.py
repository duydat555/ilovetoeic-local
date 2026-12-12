"""Admin-only maintenance for listening lessons: background backfill of per-word timings (karaoke)."""
from __future__ import annotations

import asyncio
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.routers.features import require_admin
from app.services import listening_backfill
from app.services.ai_client import ai_router

router = APIRouter(prefix="/api/v1/listening/admin", tags=["Listening Admin"])
_background: set = set()


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)


class BackfillRequest(BaseModel):
    setId: Optional[str] = Field(default=None, max_length=100)
    limit: Optional[int] = Field(default=None, ge=1, le=5000)


@router.post("/backfill-words")
async def start_backfill(req: BackfillRequest, user=Depends(require_admin)):
    if listening_backfill.state["running"]:
        raise HTTPException(status_code=409, detail="Đang có một lượt căn mốc từ chạy, hãy chờ xong.")
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")
    listening_backfill.state.update(running=True, setsDone=0, setsTotal=0, sentencesUpdated=0, sentencesSkipped=0, error=None)
    _spawn(listening_backfill.backfill(req.setId, req.limit))
    return dict(listening_backfill.state)


@router.get("/backfill-words")
def backfill_status(user=Depends(require_admin)):
    return dict(listening_backfill.state)
