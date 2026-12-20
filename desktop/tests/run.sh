#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
temp="$(mktemp -d "${TMPDIR:-/tmp}/local-agent-checks.XXXXXXXX")"
trap 'rm -rf "$temp"' EXIT
# Match build.sh. Compile one copy of the desktop sources so an editor saving
# during the multi-file Swift build cannot mix different revisions in the dylib.
mkdir "$temp/desktop"
cp desktop/*.swift "$temp/desktop/"
sources=()
for file in "$temp"/desktop/*.swift; do
  if [[ "$file" != "$temp/desktop/Icon.swift" ]]; then sources+=("$file"); fi
done
xcrun swiftc -swift-version 5 -parse-as-library -enable-testing -emit-library -emit-module \
  -module-name LocalAgentDesktop -emit-module-path "$temp/LocalAgentDesktop.swiftmodule" \
  -o "$temp/libLocalAgentDesktop.dylib" "${sources[@]}"
xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
  desktop/tests/ActivityTests.swift desktop/tests/SquadConsultationTests.swift -o "$temp/activity-tests"
"$temp/activity-tests"
for suite in ConversationModelTests PortraitTests DepartmentMCPTests; do
  xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
    "desktop/tests/$suite.swift" -o "$temp/$suite"
  "$temp/$suite"
done
xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
  desktop/tests/VolatileWorkspaceTests.swift -o "$temp/volatile-tests"
"$temp/volatile-tests"
xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
  desktop/tests/OrchestrationTests.swift -o "$temp/orchestration-tests"
"$temp/orchestration-tests"
xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
  desktop/tests/DesktopFlowTests.swift -o "$temp/workflow-tests"
"$temp/workflow-tests"
xcrun swiftc -swift-version 5 -parse-as-library -I "$temp" -L "$temp" -lLocalAgentDesktop \
  desktop/tests/GitWorkspaceTests.swift -o "$temp/git-tests"
"$temp/git-tests"
xcrun swiftc -parse-as-library -swift-version 6 -warnings-as-errors \
  desktop/ProviderUsage.swift desktop/tests/ProviderUsageTests.swift -o "$temp/provider-tests"
"$temp/provider-tests"
xcrun swiftc -parse-as-library companion/Shared/Protocol.swift companion/QA/TransportChecks.swift -o "$temp/transport-tests"
"$temp/transport-tests"
xcrun swiftc -typecheck -swift-version 5 -warnings-as-errors -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
  -target "$(uname -m)-apple-ios17.0-simulator" desktop/ChatBadge.swift companion/Shared/*.swift companion/iPhone/*.swift
xcrun swiftc -typecheck -swift-version 5 -warnings-as-errors -sdk "$(xcrun --sdk watchsimulator --show-sdk-path)" \
  -target "$(uname -m)-apple-watchos10.0-simulator" companion/Shared/*.swift companion/Watch/*.swift
