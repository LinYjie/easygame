#!/usr/bin/env bash
set -euo pipefail
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 18+ is required. Download from https://nodejs.org/"
  exit 1
fi
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PUB="$SCRIPT_DIR/.agents/skills/easygame/scripts/publish.mjs"
if [ ! -f "$PUB" ]; then
  PUB="$HOME/.agents/skills/easygame/scripts/publish.mjs"
fi
if [ ! -f "$PUB" ]; then
  PUB="$HOME/.agents/skills/ai-minigame-publisher/scripts/publish.mjs"
fi
if [ ! -f "$PUB" ]; then
  echo "[ERROR] Could not find easygame skill. Please run install.sh first."
  exit 1
fi
WS="$SCRIPT_DIR/my-games"
mkdir -p "$WS"
exec node "$PUB" studio --workspace "$WS"
