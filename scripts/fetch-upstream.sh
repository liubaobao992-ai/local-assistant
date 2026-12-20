#!/bin/bash
# Fetch and verify the locked upstream Orca 1.4.310 source archive required by desktop/orca.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST_DIR="$ROOT/third_party/orca"
ARCHIVE="$DEST_DIR/orca-1.4.310.tar.gz"
SUMS_FILE="$DEST_DIR/SHA256SUMS"
REPO="${LOCAL_ASSISTANT_GITHUB_REPO:-liubaobao992-ai/local-assistant}"
RELEASE_TAG="${LOCAL_ASSISTANT_UPSTREAM_TAG:-v1.0.0}"
DOWNLOAD_URL="${ORCA_SOURCE_URL:-https://github.com/$REPO/releases/download/$RELEASE_TAG/orca-1.4.310.tar.gz}"

mkdir -p "$DEST_DIR"

verify_sha() {
  local expected actual
  expected="$(awk '{print $1}' "$SUMS_FILE")"
  actual="$(/usr/bin/shasum -a 256 "$ARCHIVE" | awk '{print $1}')"
  [[ "$expected" == "$actual" ]]
}

if [[ -f "$ARCHIVE" ]] && verify_sha; then
  echo "Verified existing $ARCHIVE"
  exit 0
fi

echo "Downloading orca-1.4.310.tar.gz from $DOWNLOAD_URL ..."
/usr/bin/curl -fL --retry 3 -o "$ARCHIVE.part" "$DOWNLOAD_URL"
mv "$ARCHIVE.part" "$ARCHIVE"

if ! verify_sha; then
  rm -f "$ARCHIVE"
  echo "Error: SHA-256 verification failed for $ARCHIVE" >&2
  exit 1
fi

echo "Successfully fetched and verified $ARCHIVE"
