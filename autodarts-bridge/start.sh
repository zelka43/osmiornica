#!/bin/sh
# Mostek Autodarts -> Osmiornica (Linux / mini PC z Autodarts)
cd "$(dirname "$0")"
exec python3 -u bridge.py "$@"
