#!/usr/bin/env bash
# Turn the local AI on or off so it only uses RAM while you work.
#   scripts/ai.sh start     Ollama + ai-service (waits until the service answers)
#   scripts/ai.sh stop      unload the LLM from RAM and stop ai-service (Ollama itself is only ~15 MB and stays)
#   scripts/ai.sh stop --all  also stop the Ollama server
#   scripts/ai.sh status    what is loaded and how much RAM it holds
# Without this, the service also quits by itself after AI_IDLE_EXIT_MINUTES idle minutes (see run_service.sh) and
# Ollama drops the model after the `keep_alive` of config.mac.toml.
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
UID_="$(id -u)"
SVC="com.ilovetoeic.ai-service"; OLL="com.ilovetoeic.ollama"
PLIST="$HOME/Library/LaunchAgents/$SVC.plist"
PORT="${AI_PORT:-8100}"
OLLAMA_URL="http://127.0.0.1:11434"

service_pid() { lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1; }
loaded_models() { curl -s -m 3 "$OLLAMA_URL/api/ps" | python3 -c 'import sys,json
try:
    [print(m["name"]) for m in json.load(sys.stdin).get("models", [])]
except Exception:
    pass'; }

case "${1:-status}" in
  start)
    if ! curl -s -m 2 "$OLLAMA_URL/api/version" >/dev/null; then
      launchctl kickstart "gui/$UID_/$OLL" 2>/dev/null || { nohup ollama serve >/dev/null 2>&1 & }
    fi
    if [[ -z "$(service_pid)" ]]; then
      # LaunchAgent when it is installed and enabled, otherwise a plain background process (same idle exit either way).
      if [[ -f "$PLIST" ]] && { launchctl print "gui/$UID_/$SVC" >/dev/null 2>&1 || launchctl bootstrap "gui/$UID_" "$PLIST" 2>/dev/null; } \
         && launchctl kickstart -k "gui/$UID_/$SVC" 2>/dev/null; then
        :
      else
        nohup scripts/run_service.sh >> "$HOME/Library/Logs/ilovetoeic-ai-service.log" 2>&1 &
      fi
    fi
    for _ in $(seq 1 90); do
      curl -s -m 2 "http://127.0.0.1:$PORT/health" >/dev/null && { echo "AI ready on port $PORT"; exit 0; }
      sleep 2
    done
    echo "ai-service did not answer; see ~/Library/Logs/ilovetoeic-ai-service.log"; exit 1 ;;
  stop)
    launchctl bootout "gui/$UID_/$SVC" 2>/dev/null
    pid="$(service_pid)"; [[ -n "$pid" ]] && kill "$pid" 2>/dev/null
    for name in $(loaded_models); do
      curl -s -m 10 "$OLLAMA_URL/api/generate" -d "{\"model\":\"$name\",\"keep_alive\":0}" >/dev/null && echo "unloaded $name"
    done
    if [[ "${2:-}" == "--all" ]]; then
      launchctl bootout "gui/$UID_/$OLL" 2>/dev/null
      pkill -f "ollama serve" 2>/dev/null
      echo "ollama stopped"
    fi
    sleep 2
    [[ -z "$(service_pid)" ]] && echo "ai-service stopped" || { echo "ai-service still running (pid $(service_pid))"; exit 1; } ;;
  status)
    pid="$(service_pid)"
    [[ -n "$pid" ]] && echo "ai-service: running, pid $pid" || echo "ai-service: stopped"
    if curl -s -m 2 "$OLLAMA_URL/api/version" >/dev/null; then
      echo "ollama: running"
      models="$(loaded_models)"; [[ -n "$models" ]] && echo "  model in RAM: $models" || echo "  no model in RAM"
    else
      echo "ollama: stopped"
    fi
    ps -axo pid=,rss=,command= | awk '/mlx_lm|mlx_vlm|llama-server/ && !/awk/ {printf "other model server: pid %s, %d MB, %s %s %s\n", $1, $2/1024, $3, $4, $5}' ;;
  *) echo "usage: scripts/ai.sh start | stop [--all] | status"; exit 2 ;;
esac
