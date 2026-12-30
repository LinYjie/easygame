#!/usr/bin/env bash
set -euo pipefail

SKILL_NAME="easygame"
LEGACY_SKILL_NAME="ai-minigame-publisher"
REPO="${REPO:-paipiange2/easygame}"
BRANCH="${BRANCH:-main}"
PROXY="${GITHUB_PROXY:-}"
if [ -n "$PROXY" ]; then
  PROXY="${PROXY%/}/"
fi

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
  URL="${PROXY}https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz"
  echo "Downloading $URL ..."
  if ! curl -fsSL --connect-timeout 20 --max-time 60 "$URL" | tar -xz -C "$TEMP_DIR"; then
    echo "Archive download failed; trying git clone fallback..." >&2
    if command -v git >/dev/null 2>&1; then
      git clone --depth 1 --branch "$BRANCH" "${PROXY}https://github.com/$REPO.git" "$TEMP_DIR/cloned"
    else
      echo "Error: download failed. Set GITHUB_PROXY or git clone manually and run ./install.sh." >&2
      exit 1
    fi
  fi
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
  LEGACY_DEST="$BASE/$LEGACY_SKILL_NAME"
  if [ -d "$LEGACY_DEST" ]; then
    rm -rf "$LEGACY_DEST"
    echo "[Migrated] Removed legacy '$LEGACY_SKILL_NAME' -> upgraded to '$SKILL_NAME'"
  fi
  DEST="$BASE/$SKILL_NAME"
  rm -rf "$DEST"
  cp -R "$SOURCE_DIR" "$DEST"
  echo "[OK] Installed '$SKILL_NAME' -> $DEST"
done

echo ""
echo "Done! EasyGame (formerly ai-minigame-publisher) is ready. Two easy ways to start:"
echo "  1) Visual Studio UI (recommended for beginners):"
echo "     node \"$HOME/.agents/skills/$SKILL_NAME/scripts/publish.mjs\" studio"
echo "  2) Or open your AI Agent and say:"
echo '     "打开 EasyGame 可视化工作台" / "一键发布我的小游戏"'
