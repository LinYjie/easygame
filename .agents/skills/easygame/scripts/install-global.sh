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
echo ""
echo "Next steps:"
echo "  1) Inspect local environment : node \"$MAIN_SCRIPT\" doctor"
echo "  2) Auto-install missing CLIs : node \"$MAIN_SCRIPT\" setup --preset cli-auto --yes"
echo "  3) Ask your AI agent         : 一键发布我的小游戏"
