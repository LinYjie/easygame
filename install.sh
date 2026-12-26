#!/usr/bin/env bash
set -euo pipefail

SKILL_NAME="ai-minigame-publisher"
REPO="${REPO:-paipiange2/ai-minigame-publisher}"
BRANCH="${BRANCH:-main}"

SOURCE_DIR=""
TEMP_DIR=""

cleanup() {
  if [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ]; then
    rm -rf "$TEMP_DIR"
  fi
}
trap cleanup EXIT

if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [ -f "$SCRIPT_DIR/.agents/skills/$SKILL_NAME/SKILL.md" ]; then
    SOURCE_DIR="$SCRIPT_DIR/.agents/skills/$SKILL_NAME"
  fi
fi

if [ -z "$SOURCE_DIR" ]; then
  TEMP_DIR="$(mktemp -d)"
  URL="https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz"
  echo "Downloading $URL ..."
  curl -fsSL "$URL" | tar -xz -C "$TEMP_DIR"
  SOURCE_DIR="$(find "$TEMP_DIR" -maxdepth 4 -type d -path "*/.agents/skills/$SKILL_NAME" | head -n 1)"
  if [ -z "$SOURCE_DIR" ] || [ ! -f "$SOURCE_DIR/SKILL.md" ]; then
    echo "Error: failed to locate .agents/skills/$SKILL_NAME in archive." >&2
    exit 1
  fi
fi

TARGETS=("$HOME/.agents/skills")
if [ -d "$HOME/.claude" ]; then
  TARGETS+=("$HOME/.claude/skills")
fi

for BASE in "${TARGETS[@]}"; do
  mkdir -p "$BASE"
  DEST="$BASE/$SKILL_NAME"
  rm -rf "$DEST"
  cp -R "$SOURCE_DIR" "$DEST"
  echo "[OK] Installed '$SKILL_NAME' -> $DEST"
done

echo ""
echo "Done! Open your AI Agent in any mini-game folder and say:"
echo '  "一键发布我的小游戏"  /  "Publish my mini-game to selected platforms"'
