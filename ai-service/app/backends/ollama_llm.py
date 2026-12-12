"""LLM backend that talks to a local Ollama server (same API on macOS and Windows)."""
from __future__ import annotations

import json
from typing import AsyncIterator, List, Optional

import httpx

from .base import BackendUnavailable, LLMBackend, Message


MAX_BLANK_RUN = 120   # whitespace characters in a row that mean the model is looping, not formatting
LOOP_UNIT, LOOP_WINDOW, LOOP_REPEATS = 30, 300, 4


def is_looping(text: str) -> bool:
    """True when the last 30 characters already occurred 4+ times in the last 300: the model is repeating itself."""
    if len(text) < LOOP_WINDOW:
        return False
    return text[-LOOP_WINDOW:].count(text[-LOOP_UNIT:]) >= LOOP_REPEATS


class OllamaLLM(LLMBackend):
    def __init__(self, base_url: str = "http://127.0.0.1:11434", model: str = "gemma4:26b-mlx",
                 keep_alive: str | int = "30m", num_ctx: int = 4096, temperature: float = 0.6,
                 think: bool = False, embed_model: str = "bge-m3",
                 structured_min_temperature: float = 0.0, sampling: Optional[dict] = None, client: Optional[httpx.AsyncClient] = None):
        self.model = model
        self.keep_alive = keep_alive
        self.num_ctx = num_ctx
        self.temperature = temperature
        self.think = think
        self.embed_model = embed_model
        # Schema-constrained output on the MLX runtime degenerates into loops at very low temperatures, so JSON
        # calls get at least this temperature plus the model's recommended top_p/top_k.
        self.structured_min_temperature = structured_min_temperature
        self.sampling = dict(sampling or {})
        self._client = client or httpx.AsyncClient(base_url=base_url, timeout=httpx.Timeout(120.0, connect=5.0))

    def _payload(self, messages: List[Message], stream: bool, **options) -> dict:
        body = {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "think": self.think,
            "keep_alive": self.keep_alive,
            "options": {
                "num_ctx": self.num_ctx,
                "temperature": options.pop("temperature", self.temperature),
                **options,
            },
        }
        return body

    async def stream(self, messages: List[Message], **options) -> AsyncIterator[str]:
        try:
            async with self._client.stream("POST", "/api/chat", json=self._payload(messages, True, **options)) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    data = json.loads(line)
                    delta = data.get("message", {}).get("content", "")
                    if delta:
                        yield delta
                    if data.get("done"):
                        break
        except httpx.ConnectError as exc:
            raise BackendUnavailable("Ollama is not reachable. Is `ollama serve` running?") from exc

    async def _complete_structured(self, body: dict, timeout) -> str:
        """Schema-constrained generation, read as a stream so a runaway can be cut short.

        On the MLX runtime a model sometimes keeps emitting whitespace between JSON fields until the token cap is hit
        (a minute of wasted time and no result). Closing the connection stops the generation; the caller repairs the
        truncated JSON.
        """
        body["stream"] = True
        opts = body["options"]
        opts["temperature"] = max(float(opts.get("temperature", 0)), self.structured_min_temperature)
        for key, value in self.sampling.items():
            opts.setdefault(key, value)
        parts: List[str] = []
        blank_run = 0
        since_check = 0
        request_timeout = httpx.Timeout(float(timeout), connect=5.0) if timeout is not None else httpx.USE_CLIENT_DEFAULT
        async with self._client.stream("POST", "/api/chat", json=body, timeout=request_timeout) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line:
                    continue
                data = json.loads(line)
                delta = data.get("message", {}).get("content", "")
                if delta:
                    parts.append(delta)
                    blank_run = blank_run + len(delta) if not delta.strip() else 0
                    if blank_run >= MAX_BLANK_RUN:
                        break
                    since_check += len(delta)
                    if since_check >= 20:
                        since_check = 0
                        if is_looping("".join(parts)):
                            break
                if data.get("done"):
                    break
        return "".join(parts).rstrip()

    async def complete(self, messages: List[Message], json_schema: Optional[dict] = None, **options) -> str:
        timeout = options.pop("timeout", None)   # long structured outputs (study plans) need more than the default
        body = self._payload(messages, False, **options)
        if json_schema is not None:
            body["format"] = json_schema
        try:
            if json_schema is not None:
                return await self._complete_structured(body, timeout)
            if timeout is None:
                resp = await self._client.post("/api/chat", json=body)
            else:
                resp = await self._client.post("/api/chat", json=body, timeout=httpx.Timeout(float(timeout), connect=5.0))
            resp.raise_for_status()
        except httpx.ConnectError as exc:
            raise BackendUnavailable("Ollama is not reachable. Is `ollama serve` running?") from exc
        except httpx.TimeoutException as exc:
            raise BackendUnavailable("The model took too long to answer.") from exc
        return resp.json().get("message", {}).get("content", "")

    async def embed(self, texts: List[str]) -> List[List[float]]:
        try:
            resp = await self._client.post("/api/embed", json={"model": self.embed_model, "input": texts, "keep_alive": self.keep_alive})
            if resp.status_code == 404:
                raise BackendUnavailable(f"Embedding model {self.embed_model!r} is not installed (ollama pull {self.embed_model}).")
            resp.raise_for_status()
        except httpx.ConnectError as exc:
            raise BackendUnavailable("Ollama is not reachable. Is `ollama serve` running?") from exc
        return resp.json().get("embeddings", [])

    async def prime(self, messages: List[Message]) -> None:
        # Same options as real turns, so Ollama keeps the prompt prefix in its cache for the next request.
        try:
            await self._client.post("/api/chat", json=self._payload(
                messages + [{"role": "user", "content": "Hi"}], False, num_predict=1))
        except httpx.HTTPError:
            pass

    async def warmup(self) -> None:
        # Loading the weights is not enough: the first real generation also pays a one-off cost (~3 s on
        # the 14B model). One throwaway token with the same options as real turns moves that cost here.
        try:
            await self._client.post("/api/chat", json=self._payload(
                [{"role": "user", "content": "Hi"}], False, num_predict=1))
        except httpx.HTTPError:
            pass
