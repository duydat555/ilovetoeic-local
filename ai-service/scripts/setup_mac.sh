#!/usr/bin/env bash
# One-time setup of the ai-service on the Mac mini. Safe to run again.
#   brew install python@3.12 ffmpeg espeak-ng ollama   (done once by hand or by this script)
set -euo pipefail
cd "$(dirname "$0")/.."

command -v brew >/dev/null || { echo "Homebrew is required: https://brew.sh"; exit 1; }
for pkg in python@3.12 ffmpeg espeak-ng ollama; do
  brew list --formula "$pkg" >/dev/null 2>&1 || HOMEBREW_NO_AUTO_UPDATE=1 brew install "$pkg"
done

PY="$(brew --prefix python@3.12)/bin/python3.12"
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install -r requirements-mac.txt
.venv/bin/python scripts/download_models.py

brew services start ollama >/dev/null
for _ in $(seq 1 30); do curl -sf http://127.0.0.1:11434/api/version >/dev/null && break; sleep 1; done
MODEL="$(.venv/bin/python -c "from app.settings import load_settings; print(load_settings('mac').llm['model'])")"
ollama pull "$MODEL"
ollama pull bge-m3   # embeddings for the grammar tutor (Phase 5)

[ -f .env ] || { printf 'AI_PROFILE=mac\nAI_SERVICE_TOKEN=%s\n' "$(openssl rand -hex 24)" > .env; chmod 600 .env; echo "created .env with a new AI_SERVICE_TOKEN"; }
echo "Setup finished. Check it with:  .venv/bin/python scripts/doctor.py"
