#!/bin/bash
# Installs Ease Studio into After Effects (macOS).
#   ./install.sh          copy the panel into the CEP extensions folder
#   ./install.sh --link   symlink instead (for development: edits show up after reopening the panel)
#   ./install.sh --remove uninstall
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions"
DEST="$DEST_DIR/com.easestudio.panel"

remove_existing() {
  if [ -L "$DEST" ]; then rm "$DEST"; elif [ -d "$DEST" ]; then rm -rf "$DEST"; fi
}

if [ "${1:-}" = "--remove" ]; then
  remove_existing
  echo "Removed Ease Studio. Your presets are kept in ~/Documents/Ease Studio (or the library folder you chose)."
  exit 0
fi

# Unsigned panels need CEP debug mode (one-time, per CEP version).
for v in 9 10 11 12 13; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1
done

mkdir -p "$DEST_DIR"
remove_existing
if [ "${1:-}" = "--link" ]; then
  ln -s "$SRC" "$DEST"
  echo "Linked $SRC -> $DEST"
else
  rsync -a --exclude test --exclude scripts --exclude dist --exclude install.sh --exclude install.ps1 --exclude docs --exclude '.git*' "$SRC/" "$DEST/"
  echo "Copied to $DEST"
fi
echo "Restart After Effects, then open Window > Extensions > Ease Studio."
