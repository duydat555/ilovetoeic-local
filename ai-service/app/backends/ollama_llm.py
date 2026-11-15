"""LLM backend that talks to a local Ollama server (same API on macOS and Windows)."""
from __future__ import annotations

import json
from typing import AsyncIterator, List, Optional

import httpx

from .base import BackendUnavailable, LLMBackend, Message


class OllamaLLM(LLMBackend):
    def __init__(self, base_url: str = "http://127.0.0.1:11434", model: str = "qwen3:14b",
                 keep_alive: str | int = "30m", num_ctx: int = 4096, temperature: float = 0.6,
                 think: bool = False, embed_model: str = "bge-m3", client: Optional[httpx.AsyncClient] = None):
        self.model = model
        self.keep_alive = keep_alive
        self.num_ctx = num_ctx
        self.temperature = temperature
        self.think = think
        self.embed_model = embed_model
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

    async def complete(self, messages: List[Message], json_schema: Optional[dict] = None, **options) -> str:
        timeout = options.pop("timeout", None)   # long structured outputs (study plans) need more than the default
        body = self._payload(messages, False, **options)
        if json_schema is not None:
            body["format"] = json_schema
        try:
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
