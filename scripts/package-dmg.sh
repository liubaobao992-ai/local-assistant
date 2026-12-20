#!/bin/bash
# Package build/release/本地助手.app into a compressed drag-to-install macOS DMG.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="${LOCAL_AGENT_BUILD_DIR:-$ROOT/build}"
APP_PATH="${1:-$BUILD_DIR/release/本地助手.app}"
DMG_NAME="本地助手-macOS-arm64.dmg"
DMG_PATH="$BUILD_DIR/$DMG_NAME"
SUMS_PATH="$BUILD_DIR/SHA256SUMS.txt"

if [[ ! -d "$APP_PATH" ]]; then
  echo "Error: App bundle not found at $APP_PATH. Run 'bash desktop/build.sh' first." >&2
  exit 1
fi

/usr/bin/codesign --verify --deep --strict "$APP_PATH"

STAGE="$(mktemp -d "$BUILD_DIR/.dmg-stage.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

/usr/bin/ditto "$APP_PATH" "$STAGE/本地助手.app"
ln -s /Applications "$STAGE/Applications"

rm -f "$DMG_PATH"
/usr/bin/hdiutil create \
  -volname "本地助手" \
  -srcfolder "$STAGE" \
  -ov \
  -format UDZO \
  -imagekey zlib-level=9 \
  "$DMG_PATH"

/usr/bin/codesign --force --sign - "$DMG_PATH"
/usr/bin/hdiutil verify "$DMG_PATH"

(
  cd "$BUILD_DIR"
  /usr/bin/shasum -a 256 "$DMG_NAME" > "$SUMS_PATH"
  if [[ -f "$ROOT/third_party/orca/orca-1.4.310.tar.gz" ]]; then
    (cd "$ROOT/third_party/orca" && /usr/bin/shasum -a 256 orca-1.4.310.tar.gz) >> "$SUMS_PATH"
  fi
)

echo "Packaged: $DMG_PATH"
cat "$SUMS_PATH"
