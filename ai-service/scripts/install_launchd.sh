#!/usr/bin/env bash
# Installs (or removes with --uninstall) a LaunchAgent that keeps the ai-service running:
# is started by `scripts/ai.sh start` (not at login), restarts only if it crashes, and stays stopped after its idle exit. Ollama is handled separately by `brew services`.
# Optional: AI_BIND_HOST=0.0.0.0 ./scripts/install_launchd.sh  also serves other machines (e.g. the laptop over Tailscale).
# Every endpoint still needs the X-AI-Token header, so keep AI_SERVICE_TOKEN set in ai-service/.env.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
LABEL="com.ilovetoeic.ai-service"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/ilovetoeic-ai-service.log"
TARGET="gui/$(id -u)"
BIND_ENTRY=""
if [[ -n "${AI_BIND_HOST:-}" ]]; then
  BIND_ENTRY="<key>AI_BIND_HOST</key><string>$AI_BIND_HOST</string>"
fi

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$TARGET/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$ROOT/scripts/run_service.sh</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    $BIND_ENTRY
  </dict>
  <key>RunAtLoad</key><false/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
launchctl bootout "$TARGET/$LABEL" 2>/dev/null || true
launchctl bootstrap "$TARGET" "$PLIST"
echo "installed $LABEL (log: $LOG)"
