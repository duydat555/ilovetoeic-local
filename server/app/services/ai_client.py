"""Picks which local ai-service to talk to: the Mac mini first, the laptop copy as backup."""
from __future__ import annotations

import asyncio
import json as jsonlib
import time
from contextlib import AsyncExitStack
from dataclasses import dataclass
from typing import AsyncIterator, Dict, List, Optional, Tuple

import httpx

from app import config


class AiTaskError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


@dataclass(frozen=True)
class AiEndpoint:
    key: str      # "primary" | "fallback"
    label: str    # shown to the learner, e.g. "Mac"
    url: str      # http(s) base url

    @property
    def ws_url(self) -> str:
        return self.url.replace("https://", "wss://", 1).replace("http://", "ws://", 1) + "/voice/ws"


@dataclass
class _Health:
    ok: bool
    checked_at: float
    model: str = ""
    profile: str = ""
    rtt_ms: int = 0


class AiRouter:
    def __init__(self, endpoints: Optional[List[AiEndpoint]] = None, force: Optional[str] = None,
                 ttl: Optional[float] = None, timeout: Optional[float] = None, client: Optional[httpx.AsyncClient] = None):
        if endpoints is None:
            endpoints = []
            if config.AI_PRIMARY_URL:
                endpoints.append(AiEndpoint("primary", config.AI_PRIMARY_LABEL, config.AI_PRIMARY_URL))
            if config.AI_FALLBACK_URL:
                endpoints.append(AiEndpoint("fallback", config.AI_FALLBACK_LABEL, config.AI_FALLBACK_URL))
        self.endpoints = endpoints
        self.force = force or config.AI_FORCE_ENDPOINT
        self.ttl = config.AI_HEALTH_TTL_SECONDS if ttl is None else ttl
        self.timeout = config.AI_HEALTH_TIMEOUT_SECONDS if timeout is None else timeout
        self._client = client
        self._health: Dict[str, _Health] = {}

    @property
    def enabled(self) -> bool:
        return bool(self.endpoints)

    def headers(self) -> Dict[str, str]:
        return {"X-AI-Token": config.AI_SERVICE_TOKEN} if config.AI_SERVICE_TOKEN else {}

    async def _probe(self, endpoint: AiEndpoint) -> _Health:
        started = time.monotonic()
        try:
            if self._client is not None:
                resp = await self._client.get(f"{endpoint.url}/health", timeout=self.timeout)
            else:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    resp = await client.get(f"{endpoint.url}/health")
            data = resp.json() if resp.status_code == 200 else {}
            return _Health(ok=bool(data.get("ok")), checked_at=time.monotonic(), model=str(data.get("llm") or ""),
                           profile=str(data.get("profile") or ""), rtt_ms=int((time.monotonic() - started) * 1000))
        except Exception:
            return _Health(ok=False, checked_at=time.monotonic())

    async def health(self, endpoint: AiEndpoint, fresh: bool = False) -> _Health:
        cached = self._health.get(endpoint.key)
        if cached and not fresh and time.monotonic() - cached.checked_at < self.ttl:
            return cached
        result = await self._probe(endpoint)
        self._health[endpoint.key] = result
        return result

    def mark_down(self, endpoint: AiEndpoint) -> None:
        """Called when a live connection drops, so the next pick skips it immediately."""
        self._health[endpoint.key] = _Health(ok=False, checked_at=time.monotonic())

    def _candidates(self, exclude: Optional[str] = None) -> List[AiEndpoint]:
        ordered = list(self.endpoints)
        if self.force in ("primary", "fallback"):
            ordered = [e for e in ordered if e.key == self.force]
        return [e for e in ordered if e.key != exclude]

    async def pick(self, exclude: Optional[str] = None) -> Optional[AiEndpoint]:
        """First healthy endpoint, probing in priority order. None when nothing answers."""
        for endpoint in self._candidates(exclude):
            if (await self.health(endpoint)).ok:
                return endpoint
        return None

    async def post_task(self, task: str, payload: dict, timeout: float = 60.0) -> dict:
        """Run a one-shot text task (translate, explain, grade...) on the first healthy ai-service."""
        return await self.request(f"/text/{task}", json=payload, timeout=timeout)

    async def post_audio(self, path: str, pcm: bytes, params: Optional[dict] = None, timeout: float = 60.0) -> dict:
        """Send raw 16 kHz mono PCM16 to an ai-service audio endpoint (pronunciation score, transcription)."""
        return await self.request(path, content=pcm, params=params, timeout=timeout)

    async def request(self, path: str, *, json: Optional[dict] = None, content: Optional[bytes] = None,
                      params: Optional[dict] = None, timeout: float = 60.0) -> dict:
        """POST to the first healthy ai-service; fall over to the next one on a connection error.

        Raises AiTaskError(status, message): 503 when nothing is reachable, 422 when the service rejects the input
        or the model could not answer.
        """
        resp = await self._post(path, json=json, content=content, params=params, timeout=timeout)
        return resp.json()

    async def request_bytes(self, path: str, *, json: Optional[dict] = None, content: Optional[bytes] = None,
                            params: Optional[dict] = None, timeout: float = 60.0) -> Tuple[bytes, str]:
        """Same failover as `request`, for endpoints that answer with binary data (speech audio).

        Returns (body, content_type). A 404/405 means this ai-service has no such endpoint: AiTaskError(404).
        """
        resp = await self._post(path, json=json, content=content, params=params, timeout=timeout, missing=(404, 405))
        return resp.content, resp.headers.get("content-type", "application/octet-stream")

    async def _post(self, path: str, *, json: Optional[dict], content: Optional[bytes], params: Optional[dict],
                    timeout: float, missing: Tuple[int, ...] = ()) -> httpx.Response:
        last_error = "Máy chủ AI chưa sẵn sàng."
        tried: Optional[str] = None
        for _ in range(len(self.endpoints) or 1):
            endpoint = await self.pick(exclude=tried)
            if endpoint is None:
                break
            kwargs = {"json": json, "content": content, "params": params, "headers": self.headers()}
            try:
                if self._client is not None:
                    resp = await self._client.post(f"{endpoint.url}{path}", timeout=timeout, **kwargs)
                else:
                    async with httpx.AsyncClient(timeout=timeout) as client:
                        resp = await client.post(f"{endpoint.url}{path}", **kwargs)
            except (httpx.TransportError, httpx.TimeoutException):
                self.mark_down(endpoint)
                tried = endpoint.key
                last_error = f"Máy chủ AI ({endpoint.label}) không phản hồi."
                continue
            if resp.status_code == 200:
                return resp
            if resp.status_code in missing:
                raise AiTaskError(404, f"Máy chủ AI ({endpoint.label}) chưa hỗ trợ tính năng này.")
            if resp.status_code in (400, 404, 413, 422):
                raise AiTaskError(422, "AI chưa xử lý được yêu cầu này, hãy thử lại.")
            if resp.status_code == 503:        # this server is up but lacks the feature; another may have it
                tried = endpoint.key
                last_error = f"Máy chủ AI ({endpoint.label}) chưa hỗ trợ tính năng này."
                continue
            self.mark_down(endpoint)
            tried = endpoint.key
            last_error = f"Máy chủ AI ({endpoint.label}) đang lỗi."
        raise AiTaskError(503, last_error)

    async def stream(self, path: str, json: dict, timeout: float = 180.0) -> AsyncIterator[dict]:
        """POST to an ai-service endpoint that answers with NDJSON and yield each parsed line.

        Fails over to the next server on a connection error or a 5xx *before* the first line arrives. After that an
        interruption is yielded as {"error": ...} (the answer is half written, so it cannot be redone elsewhere).
        Closing the generator (or cancelling the task) closes the upstream connection.
        Raises AiTaskError(503) when no server can be reached, 422 when the service rejects the input.
        """
        last_error = "Máy chủ AI chưa sẵn sàng."
        tried: Optional[str] = None
        for _ in range(len(self.endpoints) or 1):
            endpoint = await self.pick(exclude=tried)
            if endpoint is None:
                break
            tried = endpoint.key
            got_line = False
            try:
                async with AsyncExitStack() as stack:
                    client = self._client or await stack.enter_async_context(httpx.AsyncClient(timeout=timeout))
                    resp = await stack.enter_async_context(client.stream(
                        "POST", f"{endpoint.url}{path}", json=json, headers=self.headers(), timeout=timeout))
                    if resp.status_code != 200:
                        if resp.status_code in (400, 404, 413, 422):
                            raise AiTaskError(422, "AI chưa xử lý được yêu cầu này, hãy thử lại.")
                        if resp.status_code == 503:
                            last_error = f"Máy chủ AI ({endpoint.label}) chưa hỗ trợ tính năng này."
                        else:
                            self.mark_down(endpoint)
                            last_error = f"Máy chủ AI ({endpoint.label}) đang lỗi."
                        continue
                    async for line in resp.aiter_lines():
                        if not line.strip():
                            continue
                        try:
                            event = jsonlib.loads(line)
                        except ValueError:
                            continue
                        if not isinstance(event, dict):
                            continue
                        got_line = True
                        yield event
                        if event.get("done") or "error" in event:
                            return
                    if got_line:   # closed without "done": the server went away mid-answer
                        yield {"error": "Máy chủ AI bị ngắt giữa chừng."}
                        return
                    self.mark_down(endpoint)
                    last_error = f"Máy chủ AI ({endpoint.label}) không phản hồi."
            except (httpx.TransportError, httpx.TimeoutException):
                self.mark_down(endpoint)
                if got_line:
                    yield {"error": "Máy chủ AI bị ngắt giữa chừng."}
                    return
                last_error = f"Máy chủ AI ({endpoint.label}) không phản hồi."
        raise AiTaskError(503, last_error)

    async def status(self) -> dict:
        probes = await asyncio.gather(*(self.health(e) for e in self._candidates()))
        servers = [{"key": e.key, "label": e.label, "ok": h.ok, "model": h.model, "profile": h.profile,
                    "rttMs": h.rtt_ms} for e, h in zip(self._candidates(), probes)]
        active = next((s for s in servers if s["ok"]), None)
        return {"enabled": self.enabled, "available": active is not None, "active": active, "servers": servers,
                "force": self.force}


ai_router = AiRouter()
