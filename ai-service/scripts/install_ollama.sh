#!/usr/bin/env bash
# Installs the OFFICIAL Ollama build (not Homebrew's) as a LaunchAgent, pinned to one version.
#
# Why: Homebrew's build does not ship libollama_xgrammar.dylib, so MLX-format models cannot honour JSON-schema
# `format` requests (Homebrew/homebrew-core#302645). Every structured task of the website needs that.
# The official tarball ships it. Models in ~/.ollama are shared, so nothing has to be downloaded again.
#
#   ./scripts/install_ollama.sh [version]      default 0.40.16
#   ./scripts/install_ollama.sh --uninstall    removes the LaunchAgent (keeps models and the installed files)
set -euo pipefail
VERSION="${1:-0.40.16}"
LABEL="com.ilovetoeic.ollama"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ROOT="$HOME/.local/opt/ollama"
LOG="$HOME/Library/Logs/ilovetoeic-ollama.log"
TARGET="gui/$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$TARGET/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL (models in ~/.ollama and $ROOT are untouched)"
  exit 0
fi

mkdir -p "$ROOT/dl" "$ROOT/$VERSION" "$HOME/.local/bin" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
if [[ ! -x "$ROOT/$VERSION/ollama" ]]; then
  BASE="https://github.com/ollama/ollama/releases/download/v$VERSION"
  curl -fsSL -o "$ROOT/dl/ollama-darwin-$VERSION.tgz" "$BASE/ollama-darwin.tgz"
  EXPECTED="$(curl -fsSL "$BASE/sha256sum.txt" | awk '/ollama-darwin.tgz/ {print $1}')"
  ACTUAL="$(shasum -a 256 "$ROOT/dl/ollama-darwin-$VERSION.tgz" | awk '{print $1}')"
  [[ -n "$EXPECTED" && "$EXPECTED" == "$ACTUAL" ]] || { echo "checksum mismatch, aborting" >&2; exit 1; }
  tar -xzf "$ROOT/dl/ollama-darwin-$VERSION.tgz" -C "$ROOT/$VERSION"
fi
ls "$ROOT/$VERSION"/mlx_metal_v*/libollama_xgrammar.dylib >/dev/null || { echo "xgrammar library missing in this build" >&2; exit 1; }
ln -sfn "$ROOT/$VERSION" "$ROOT/current"
ln -sf "$ROOT/current/ollama" "$HOME/.local/bin/ollama-official"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$ROOT/current/ollama</string><string>serve</string></array>
  <key>WorkingDirectory</key><string>$HOME</string>
  <key>EnvironmentVariables</key><dict>
    <key>OLLAMA_HOST</key><string>127.0.0.1:11434</string>
    <key>OLLAMA_CONTEXT_LENGTH</key><string>8192</string>
    <key>OLLAMA_FLASH_ATTENTION</key><string>1</string>
    <key>OLLAMA_KV_CACHE_TYPE</key><string>q8_0</string>
    <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST

brew services stop ollama >/dev/null 2>&1 || true   # the Homebrew service would hold the same port
launchctl bootout "$TARGET/$LABEL" 2>/dev/null || true
sleep 2
launchctl bootstrap "$TARGET" "$PLIST"
for _ in $(seq 1 30); do curl -sf http://127.0.0.1:11434/api/version >/dev/null && break; sleep 1; done
echo "ollama $(curl -s http://127.0.0.1:11434/api/version) running (log: $LOG). CLI: ~/.local/bin/ollama-official"
