#!/usr/bin/env bash
# One-time setup on macOS (Apple Silicon) or Linux.
set -euo pipefail
cd "$(dirname "$0")/backend"
PY=$(command -v python3.12 || command -v python3.11 || command -v python3)
"$PY" -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/download_model.py
cd ../frontend
npm ci
echo "Setup complete. Now run ./start.sh"
