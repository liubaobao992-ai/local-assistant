#!/bin/bash
# Fully offline. Use a local esbuild executable. Runtime shares Orca's React.
set -euo pipefail
cd "$(dirname "$0")/src"
compiler="${ESBUILD_BINARY_PATH:-esbuild}"
# An npm CLI shim also reads this variable. Let it find its native binary
# instead of starting the shim again when the supplied path points at it.
unset ESBUILD_BINARY_PATH
for module in Assistant Shell Results Welcome; do
  file=$(printf '%s' "$module" | tr '[:upper:]' '[:lower:]')
  "$compiler" "$module.jsx" --bundle --format=esm --jsx=transform --charset=utf8 --outfile="$file.js"
done
/usr/bin/python3 -B ../bundles.py --write
