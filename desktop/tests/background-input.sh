#!/bin/bash
# Optional local GUI acceptance test. This never asks for accessibility privileges or operates a user document.
set -euo pipefail
cd "$(dirname "$0")/../.."
temp="$(mktemp -d "${TMPDIR:-/tmp}/LA-input.XXXXXXXX")"
finish() {
    touch "$temp/done"
    for process in "${pids[@]:-}"; do
        if [[ -n "$process" ]]; then wait "$process" || true; fi
    done
    rm -rf "$temp"
}
trap finish EXIT
pids=()
suffix="$(uuidgen | tr '[:upper:]' '[:lower:]')"
xcrun swiftc -swift-version 5 -parse-as-library desktop/tests/WindowFixture.swift -o "$temp/QAEditor"
if [[ "${1:-}" == --workflow ]]; then
    mkdir "$temp/desktop"
    cp desktop/*.swift "$temp/desktop/"
    sources=()
    for src in "$temp"/desktop/*.swift; do
        if [[ "$src" != "$temp/desktop/Icon.swift" ]]; then sources+=("$src"); fi
    done
    xcrun swiftc -j 5 -swift-version 5 -parse-as-library -enable-testing -emit-library -emit-module \
        -module-name LocalAgentDesktop -emit-module-path "$temp/LocalAgentDesktop.swiftmodule" \
        -o "$temp/libLocalAgentDesktop.dylib" "${sources[@]}"
    xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
        desktop/tests/ControlApprovalTests.swift -o "$temp/check"
else
    xcrun swiftc -swift-version 5 -parse-as-library desktop/MacControl.swift desktop/tests/BackgroundInputTests.swift -o "$temp/check"
fi
for role in target writer; do
    app="$temp/$role.app"
    mkdir -p "$app/Contents/MacOS"
    cp "$temp/QAEditor" "$app/Contents/MacOS/QAEditor"
    cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>QAEditor</string>
<key>CFBundleIdentifier</key><string>org.localassistant.fixture.$role.$suffix</string>
<key>CFBundleName</key><string>Local Assistant Input Test</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
    codesign --force --sign - "$app" >/dev/null
    # A bare executable launch can promote the fixture before its timer
    # starts. Ask LaunchServices for a separate, explicitly background launch.
    /usr/bin/open -g -n -W "$app" --args "$role" "$temp" &
    pids+=("$!")
done
"$temp/check" "$temp" "org.localassistant.fixture.target.$suffix"
