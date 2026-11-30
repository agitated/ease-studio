#!/bin/bash
# Builds dist/ease-studio-<version>.zip — the folder people unzip and run install.sh or install.ps1 from.
#   scripts/package.sh            version taken from CSXS/manifest.xml
#   scripts/package.sh 1.2.0      stamp a specific version into the packaged manifest
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST_VERSION="$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$ROOT/CSXS/manifest.xml")"
VERSION="${1:-$MANIFEST_VERSION}"
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Version must look like 1.2.3 (got '$VERSION')" >&2
  exit 1
fi

OUT="$ROOT/dist"
NAME="ease-studio-$VERSION"
rm -rf "$OUT"
mkdir -p "$OUT/$NAME"
rsync -a --exclude test --exclude scripts --exclude dist --exclude docs --exclude '.git*' --exclude '.claude' --exclude '.DS_Store' "$ROOT/" "$OUT/$NAME/"

M="$OUT/$NAME/CSXS/manifest.xml"
sed -i.bak -e "s/ExtensionBundleVersion=\"[^\"]*\"/ExtensionBundleVersion=\"$VERSION\"/" \
  -e "s/\(<Extension Id=\"com.easestudio.panel.main\" Version=\)\"[^\"]*\"/\1\"$VERSION\"/" "$M"
rm "$M.bak"

(cd "$OUT" && zip -qr "$NAME.zip" "$NAME")
echo "$OUT/$NAME.zip"
