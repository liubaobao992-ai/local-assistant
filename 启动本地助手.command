#!/bin/zsh
set -eu
cd -- "${0:A:h}"
if (( $# )); then exec /usr/bin/python3 -B ./agent.py "$@"; fi
target="$HOME/Applications/本地助手.app"
if [[ ! -d "$target" ]]; then /bin/bash desktop/build.sh --install; fi
exec /usr/bin/open "$target"
