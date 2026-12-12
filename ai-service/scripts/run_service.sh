#!/usr/bin/env bash
# Starts the ai-service in the foreground. Used by launchd, and handy by hand.
#   AI_BIND_HOST  address to listen on (default 127.0.0.1; use the Tailscale address to serve the laptop)
#   AI_PORT       default 8100
set -euo pipefail
cd "$(dirname "$0")/.."
# Quit after this many idle minutes so the models (~6 GB) leave RAM; `scripts/ai.sh start` brings the service back. 0 = never.
export AI_IDLE_EXIT_MINUTES="${AI_IDLE_EXIT_MINUTES:-60}"
exec .venv/bin/python -m uvicorn app.main:app --host "${AI_BIND_HOST:-127.0.0.1}" --port "${AI_PORT:-8100}"
