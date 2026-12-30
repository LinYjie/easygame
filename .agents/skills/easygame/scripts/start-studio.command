#!/usr/bin/env bash
set -euo pipefail
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 18+ is required. Download from https://nodejs.org/"
  exit 1
fi
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WS="$HOME/ai-minigame-workspace"
mkdir -p "$WS"
exec node "$SCRIPT_DIR/publish.mjs" studio --workspace "$WS"
