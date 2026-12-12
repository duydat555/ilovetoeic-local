"""Quit the service after it has been idle, so the models stop holding RAM when nobody is using the AI.

The process exits on its own (SIGTERM, a clean shutdown); `scripts/ai.sh start` brings it back. Requests to /health do not
count as activity (a health check must not keep 6 GB of models alive) and neither does a service that has just started.
A voice session (WebSocket) counts as activity for as long as it is open.
"""
from __future__ import annotations

import asyncio
import os
import signal
import time
from typing import Callable, Optional

IDLE_IGNORED_PATHS = {"/health"}


class IdleTracker:
    """When the last real request finished and how many requests / WebSockets are open now."""

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self.clock = clock
        self.last_activity = clock()
        self.open_sockets = 0
        self.in_flight = 0

    def idle_seconds(self) -> float:
        return 0.0 if (self.open_sockets or self.in_flight) else self.clock() - self.last_activity


class IdleMiddleware:
    """ASGI middleware feeding an IdleTracker."""

    def __init__(self, app, tracker: IdleTracker):
        self.app, self.tracker = app, tracker

    async def __call__(self, scope, receive, send):
        kind = scope.get("type")
        if kind not in ("http", "websocket") or scope.get("path") in IDLE_IGNORED_PATHS:
            return await self.app(scope, receive, send)
        t, socket = self.tracker, kind == "websocket"
        t.open_sockets += socket
        t.in_flight += not socket
        try:
            return await self.app(scope, receive, send)
        finally:
            t.open_sockets -= socket
            t.in_flight -= not socket
            t.last_activity = t.clock()


def idle_limit_seconds(value: Optional[str] = None) -> float:
    """AI_IDLE_EXIT_MINUTES as seconds; unset, 0 or garbage means 'never exit'."""
    raw = os.getenv("AI_IDLE_EXIT_MINUTES") if value is None else value
    try:
        minutes = float(raw) if raw else 0.0
    except ValueError:
        return 0.0
    return max(0.0, minutes) * 60


async def watch_idle(tracker: IdleTracker, limit: float, stop: Callable[[], None] = lambda: os.kill(os.getpid(), signal.SIGTERM),
                     poll: float = 15.0) -> None:
    if limit <= 0:
        return
    while True:
        await asyncio.sleep(poll)
        if tracker.idle_seconds() >= limit:
            print(f"[ai-service] idle for {int(limit // 60)} min: exiting to free memory", flush=True)
            stop()
            return
