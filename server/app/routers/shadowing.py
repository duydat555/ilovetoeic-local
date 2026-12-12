"""Shadowing: relay to the local ai-service pronunciation socket + per-sentence vocabulary hints.

`WS /api/v1/listening/shadow/ws`: first client frame {"type":"start","token":"<session token>","text":"..."}.
Later frames (start without token / stop / cancel / binary PCM16 16 kHz) are forwarded to ai-service `/shadow/ws`,
every upstream frame goes back to the client. Nothing is stored here. See docs/agents/shadowing.md.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.db import db
from app.routers.ai_text import _allowed
from app.routers.features import global_flags
from app.security import get_current_user
from app.services.ai_client import AiEndpoint, AiTaskError, ai_router

router = APIRouter(prefix="/api/v1/listening", tags=["Shadowing"])
logger = logging.getLogger(__name__)

AUTH_TIMEOUT_SECONDS = 8
MAX_TEXT_CHARS = 400
MAX_FRAME_BYTES = 64 * 1024
MAX_TURN_BYTES = 30 * 16000 * 2          # 30 s of PCM16 16 kHz
CLIENT_TYPES = {"start", "stop", "cancel"}
_active_users: set = set()


def _authenticate(token: str) -> dict:
    from app.routers.ai_voice import _authenticate as authenticate
    return authenticate(token)


def _allowed_user(user: dict) -> bool:
    if user.get("role") == "admin":
        return True
    return bool(global_flags().get("ai_voice"))


def shadow_url(endpoint: AiEndpoint) -> str:
    return endpoint.url.replace("https://", "wss://", 1).replace("http://", "ws://", 1) + "/shadow/ws"


def clean_text(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    text = re.sub(r"\s+", " ", value).strip()
    return text if 1 <= len(text) <= MAX_TEXT_CHARS else None


async def connect_upstream(endpoint: AiEndpoint):
    """Open the WebSocket to one ai-service. Patched in tests."""
    from websockets.asyncio.client import connect

    return await connect(shadow_url(endpoint), additional_headers=ai_router.headers(), max_size=2 ** 20,
                         open_timeout=5, ping_interval=20)


async def _send(ws: WebSocket, payload: dict) -> None:
    try:
        await ws.send_text(json.dumps(payload, ensure_ascii=False))
    except Exception:
        pass


async def _open_upstream(first_text: str):
    tried: Optional[str] = None
    for _ in range(2):
        endpoint = await ai_router.pick(exclude=tried)
        if endpoint is None:
            return None
        try:
            upstream = await connect_upstream(endpoint)
        except Exception:
            ai_router.mark_down(endpoint)
            tried = endpoint.key
            continue
        await upstream.send(json.dumps({"type": "start", "text": first_text}, ensure_ascii=False))
        return upstream
    return None


class ShadowRelay:
    def __init__(self, ws: WebSocket, upstream):
        self.ws, self.upstream = ws, upstream
        self.turn_bytes = 0
        self.audio_blocked = False

    async def client_to_upstream(self) -> None:
        try:
            while True:
                message = await self.ws.receive()
                if message["type"] == "websocket.disconnect":
                    return
                if message.get("bytes") is not None:
                    data = message["bytes"]
                    if len(data) > MAX_FRAME_BYTES:
                        await _send(self.ws, {"type": "error", "code": "frame_too_large",
                                              "message": "Khung âm thanh quá lớn."})
                        return
                    if self.audio_blocked:
                        continue
                    self.turn_bytes += len(data)
                    if self.turn_bytes > MAX_TURN_BYTES:
                        self.audio_blocked = True
                        await self._upstream_send(json.dumps({"type": "stop"}))
                        await _send(self.ws, {"type": "error", "code": "audio_too_long",
                                              "message": "Lượt nói quá dài (tối đa 30 giây)."})
                        continue
                    await self._upstream_send(data)
                elif message.get("text") is not None:
                    try:
                        data = json.loads(message["text"])
                    except ValueError:
                        continue
                    if not isinstance(data, dict) or data.get("type") not in CLIENT_TYPES:
                        continue
                    if data["type"] == "start":
                        text = clean_text(data.get("text"))
                        if text is None:
                            await _send(self.ws, {"type": "error", "code": "bad_text",
                                                  "message": "Câu mẫu không hợp lệ."})
                            continue
                        self.turn_bytes, self.audio_blocked = 0, False
                        await self._upstream_send(json.dumps({"type": "start", "text": text}, ensure_ascii=False))
                    else:
                        if data["type"] in ("stop", "cancel"):
                            self.audio_blocked = data["type"] == "stop" or self.audio_blocked
                        await self._upstream_send(json.dumps({"type": data["type"]}))
        except Exception:
            return

    async def _upstream_send(self, data) -> None:
        try:
            await self.upstream.send(data)
        except Exception:
            pass   # the other pump notices a dead upstream

    async def upstream_to_client(self) -> None:
        try:
            async for frame in self.upstream:
                if isinstance(frame, bytes):
                    await self.ws.send_bytes(frame)
                else:
                    await self.ws.send_text(frame)
        except Exception:
            pass

    async def run(self) -> None:
        inbound = asyncio.create_task(self.client_to_upstream())
        outbound = asyncio.create_task(self.upstream_to_client())
        try:
            await asyncio.wait({inbound, outbound}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            # Closing the connection to the ai-service must survive our own cancellation (a cancelled handler would
            # abort every later await here), so it runs as its own task, started before anything is awaited.
            closer = asyncio.ensure_future(self._close_upstream())
            for task in (inbound, outbound):
                task.cancel()
            try:
                await asyncio.gather(inbound, outbound, return_exceptions=True)
                await asyncio.shield(closer)
            except asyncio.CancelledError:
                pass

    async def _close_upstream(self) -> None:
        try:
            await self.upstream.close()
        except Exception:
            pass


@router.websocket("/shadow/ws")
async def shadow_ws(ws: WebSocket):
    await ws.accept()
    try:
        first = json.loads(await asyncio.wait_for(ws.receive_text(), AUTH_TIMEOUT_SECONDS))
        if not isinstance(first, dict) or first.get("type") != "start" or not isinstance(first.get("token"), str):
            raise ValueError("bad first frame")
    except (asyncio.TimeoutError, ValueError, WebSocketDisconnect, RuntimeError):
        try:
            await ws.close(code=4400)
        except Exception:
            pass
        return

    try:
        user = await asyncio.to_thread(_authenticate, first["token"])
    except HTTPException as exc:
        await _send(ws, {"type": "error", "code": "auth", "message": exc.detail})
        await ws.close(code=4401)
        return
    except Exception:
        await ws.close(code=4401)
        return

    if not await asyncio.to_thread(_allowed_user, user):
        await _send(ws, {"type": "error", "code": "feature_off", "message": "Tính năng luyện nói bằng AI chưa được bật."})
        await ws.close(code=4403)
        return
    text = clean_text(first.get("text"))
    if text is None:
        await _send(ws, {"type": "error", "code": "bad_text", "message": "Câu mẫu không hợp lệ."})
        await ws.close(code=4400)
        return
    if not ai_router.enabled:
        await _send(ws, {"type": "error", "code": "ai_unavailable", "message": "Máy chủ AI chưa được cấu hình."})
        await ws.close(code=4503)
        return
    if user["id"] in _active_users:
        await _send(ws, {"type": "error", "code": "already_active",
                         "message": "Bạn đang mở một phiên luyện nói khác."})
        await ws.close(code=4409)
        return

    _active_users.add(user["id"])
    try:
        upstream = await _open_upstream(text)
        if upstream is None:
            await _send(ws, {"type": "error", "code": "ai_unavailable", "message": "Máy chủ AI hiện không phản hồi."})
            return
        await ShadowRelay(ws, upstream).run()
    except Exception:
        logger.warning("shadow relay failed", exc_info=True)
    finally:
        _active_users.discard(user["id"])
        try:
            await ws.close()
        except Exception:
            pass


# ----------------------------------------------------------------------------- sentence vocabulary
class SentenceVocabRequest(BaseModel):
    sentence_id: str = Field(alias="sentenceId", min_length=1, max_length=100)
    model_config = {"populate_by_name": True}


def _clean_items(raw: Any) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for it in raw if isinstance(raw, list) else []:
        if not isinstance(it, dict):
            continue
        term = str(it.get("term") or "").strip()[:80]
        if not term:
            continue
        kind = "phrase" if it.get("kind") == "phrase" or " " in term else "word"
        out.append({"term": term, "ipa": str(it.get("ipa") or "").strip()[:80],
                    "pos": str(it.get("pos") or "").strip()[:20],
                    "meaningVi": str(it.get("meaning_vi", it.get("meaningVi")) or "").strip()[:200], "kind": kind})
        if len(out) == 3:
            break
    return out


@router.post("/sentence-vocab")
async def sentence_vocab(body: SentenceVocabRequest, user=Depends(get_current_user)):
    _allowed(user)
    sid = body.sentence_id
    cached = await asyncio.to_thread(
        db.fetch_one, "SELECT items FROM listening_sentence_vocab WHERE sentence_id = ?", (sid,), use_cache=False)
    if cached:
        items = cached["items"]
        if isinstance(items, (str, bytes)):
            items = json.loads(items)
        return {"items": _clean_items(items), "cached": True}
    sentence = await asyncio.to_thread(
        db.fetch_one, """SELECT s.text AS text, st.difficulty AS level FROM listening_sentences s
                         LEFT JOIN listening_sets st ON st.id = s.set_id WHERE s.id = ?""", (sid,), use_cache=False)
    if not sentence or not str(sentence.get("text") or "").strip():
        raise HTTPException(status_code=404, detail="Không tìm thấy câu.")
    text = re.sub(r"\s+", " ", str(sentence["text"])).strip()[:MAX_TEXT_CHARS]
    payload: Dict[str, Any] = {"text": text}
    if sentence.get("level"):
        payload["level"] = str(sentence["level"])[:20]
    try:
        result = await ai_router.post_task("sentence_vocab", payload, timeout=60.0)
    except AiTaskError as exc:
        raise HTTPException(status_code=exc.status if exc.status in (422, 503) else 503, detail=exc.message)
    items = _clean_items(result.get("items") if isinstance(result, dict) else None)
    if not items:
        raise HTTPException(status_code=503, detail="AI chưa gợi ý được từ vựng cho câu này, hãy thử lại sau.")
    try:
        await asyncio.to_thread(
            db.execute, "INSERT IGNORE INTO listening_sentence_vocab (sentence_id, items) VALUES (?, ?)",
            (sid, json.dumps(items, ensure_ascii=False)), invalidate_cache=False)
    except Exception:
        logger.warning("sentence_vocab: could not cache", exc_info=True)
    return {"items": items, "cached": False}
