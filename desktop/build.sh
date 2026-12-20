#!/bin/bash
set -euo pipefail
desktop_dir="$(cd "$(dirname "$0")" && pwd)"
project_dir="$(dirname "$desktop_dir")"
destination="${LOCAL_AGENT_BUILD_DIR:-$project_dir/build}"
case "${1:-}" in
  ""|--engine-only|--install) ;;
  *) echo "用法  bash desktop/build.sh [--engine-only | --install]" >&2; exit 2 ;;
esac
mkdir -p "$destination"
stage="$(mktemp -d "$destination/.LocalAgent-build.XXXXXX")"
bundle="$stage/resources"
cleanup() {
  if [[ -d "$stage/old-engine" && ! -e "$destination/studio-input/engine" ]]; then
    mv "$stage/old-engine" "$destination/studio-input/engine"
  fi
  rm -rf "$stage"
}
trap cleanup EXIT
mkdir -p "$bundle/engine" "$stage/AppIcon.iconset"
cp "$project_dir/private_turn.py" "$project_dir/private_team.py" "$project_dir/command_policy.py" "$project_dir/agent.py" "$project_dir/local_tools.py" "$desktop_dir/bridge.py" "$bundle/engine/"
cp "$project_dir/hermes_learning.py" "$project_dir/hermes_state_store.py" "$project_dir/hermes_code_rpc.py" "$bundle/engine/"
cp "$project_dir/hermes_context.py" "$project_dir/execution_evidence.py" "$project_dir/dialogue.py" "$bundle/engine/"
cp "$project_dir/routine_tasks.py" "$project_dir/web_tool.py" "$project_dir/desktop_operations.py" "$project_dir/member_access.py" "$project_dir/deliverables.py" "$project_dir/materials.py" "$bundle/engine/"
cp "$project_dir/studio_delivery.py" "$project_dir/studio_allocation.py" "$bundle/engine/"
cp "$project_dir/checkpoints.py" "$project_dir/verification_gate.py" "$bundle/engine/"
cp "$project_dir/group_chat.py" "$project_dir/roundtable.py" "$project_dir/live_group.py" "$project_dir/team_runtime.py" "$project_dir/extension_tools.py" "$project_dir/extensions.py" "$project_dir/mcp_client.py" "$bundle/engine/"
cp "$project_dir/goal_dispatch.py" "$project_dir/private_goal.py" "$project_dir/team_loop.py" "$project_dir/team_board.py" "$project_dir/peer_tasks.py" "$bundle/engine/"
cp "$project_dir/extension_keychain.py" "$project_dir/model_providers.py" "$bundle/engine/"
cp "$project_dir/chat_tools.py" "$project_dir/tool_catalog.py" "$project_dir/work_plan.py" "$project_dir/squad_delegate.py" "$bundle/engine/"
cp "$desktop_dir/remote_server.py" "$bundle/engine/"
cp "$desktop_dir/git_workspace.py" "$bundle/engine/"
cp -R "$project_dir/bundled" "$bundle/engine/"
# Exercise the staged entry point in the isolated interpreter.
# Do not run __main__ or contact a provider. Missing imports must fail the
# build before the working application can be replaced.
/usr/bin/python3 -I -B -c 'import runpy,sys; runpy.run_path(sys.argv[1])' \
  "$bundle/engine/bridge.py"
# Swift helpers share a snapshot of the active sources.
mkdir -p "$stage/desktop/automation"
cp "$desktop_dir"/{MacControl,ChatBadge,Icon}.swift "$stage/desktop/"
cp "$desktop_dir"/automation/{MacUI,MaterialReader}.swift "$stage/desktop/automation/"
desktop_dir="$stage/desktop"
xcrun swiftc -O -parse-as-library -target "$(uname -m)-apple-macosx14.0" "$desktop_dir/MacControl.swift" "$desktop_dir/automation/MacUI.swift" -o "$bundle/engine/mac-ui"
codesign --force --sign - "$bundle/engine/mac-ui"
xcrun swiftc -O -parse-as-library -target "$(uname -m)-apple-macosx14.0" "$desktop_dir/automation/MaterialReader.swift" -o "$bundle/engine/material-reader"
codesign --force --sign - "$bundle/engine/material-reader"
xcrun swiftc -O -parse-as-library "$desktop_dir/ChatBadge.swift" "$desktop_dir/Icon.swift" -o "$stage/render-icon"
"$stage/render-icon" "$stage/AppIcon.iconset"
iconutil -c icns "$stage/AppIcon.iconset" -o "$bundle/AppIcon.icns"
mkdir -p "$destination/studio-input"
if [[ -d "$destination/studio-input/engine" ]]; then mv "$destination/studio-input/engine" "$stage/old-engine"; fi
mv "$bundle/engine" "$destination/studio-input/engine"
mv "$bundle/AppIcon.icns" "$destination/studio-input/AppIcon.icns"
if [[ "${1:-}" != "--engine-only" ]]; then
  /usr/bin/python3 -B "$project_dir/desktop/orca/build.py"
  if [[ "${1:-}" == "--install" ]]; then
    /usr/bin/python3 -B "$project_dir/desktop/orca/install.py"
  fi
fi
