#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
(cd backend && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
BACKEND=$!
trap 'kill "$BACKEND" 2>/dev/null' EXIT
echo "Open http://localhost:5173"
cd frontend && npm run dev
