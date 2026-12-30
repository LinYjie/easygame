#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_SOURCE="$(cd "$SCRIPT_DIR/.." && pwd)"
SKILL_NAME="$(basename "$SKILL_SOURCE")"

TARGETS=("$HOME/.agents/skills")
if [ -d "$HOME/.claude" ]; then
  TARGETS+=("$HOME/.claude/skills")
fi

for BASE in "${TARGETS[@]}"; do
  mkdir -p "$BASE"
  if [ "$SKILL_NAME" != "ai-minigame-publisher" ] && [ -d "$BASE/ai-minigame-publisher" ]; then
    rm -rf "$BASE/ai-minigame-publisher"
    echo "[Migrated] Removed legacy 'ai-minigame-publisher' -> upgraded to '$SKILL_NAME'"
  fi
  DEST="$BASE/$SKILL_NAME"
  rm -rf "$DEST"
  cp -R "$SKILL_SOURCE" "$DEST"
  echo "[OK] Installed '$SKILL_NAME' -> $DEST"
done

MAIN_SCRIPT="$HOME/.agents/skills/$SKILL_NAME/scripts/publish.mjs"
DEFAULT_WS="$HOME/easygame-workspace"
echo ""
echo "Next steps:"
echo "  1) Visual Studio UI          : node \"$MAIN_SCRIPT\" studio --workspace \"$DEFAULT_WS\""
echo "  2) Inspect local environment : node \"$MAIN_SCRIPT\" doctor"
echo "  3) Auto-install missing CLIs : node \"$MAIN_SCRIPT\" setup --preset cli-auto --yes"

if [ "${NO_OPEN_STUDIO:-0}" != "1" ] && [ "${CI:-false}" != "true" ] && command -v node >/dev/null 2>&1; then
  mkdir -p "$DEFAULT_WS"
  echo "[OK] Launching EasyGame Visual Studio..."
  nohup node "$MAIN_SCRIPT" studio --workspace "$DEFAULT_WS" >/tmp/easygame-studio.log 2>&1 &
  disown >/dev/null 2>&1 || true
fi
