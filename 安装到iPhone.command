#!/bin/zsh
set -eu
exec /usr/bin/python3 -IB "${0:A:h}/companion/install.py" "$@"
