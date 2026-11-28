#!/usr/bin/env bash
# FinanceOps launcher for macOS/Linux (same as start.ps1). Starts the API (which also serves the owner console at /app/)
# and the worker loop together; Ctrl+C stops both.
#
#   ./start.sh            # free: scripted agents, template customers, no API key
#   ./start.sh --live     # real Claude agents + Haiku customers (COSTS MONEY, capped); needs ANTHROPIC_API_KEY
#   ./start.sh --fresh    # start from an empty demo database
#
# The owner token comes from FINANCEOPS_OWNER_TOKEN (the combined app keeps it in ../.env); Pulse uses the same value
# to talk to this API from its server.
set -euo pipefail
cd "$(dirname "$0")"
[ -f ../.env ] && set -a && . ../.env && set +a

LIVE=0; FRESH=0
for a in "$@"; do case "$a" in --live) LIVE=1 ;; --fresh) FRESH=1 ;; esac; done
PORT="${FINANCEOPS_PORT:-8000}"
DB="${FINANCEOPS_DB:-demo.sqlite3}"

[ -x .venv/bin/python ] || { echo "No virtual environment yet. Run: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt"; exit 1; }
if [ "$LIVE" = 1 ] && [ -z "${ANTHROPIC_API_KEY:-}" ]; then echo "Live mode needs ANTHROPIC_API_KEY set."; exit 1; fi
[ "$FRESH" = 1 ] && rm -f "$DB" "$DB-wal" "$DB-shm"
if [ ! -f frontend/dist/index.html ]; then
  echo "Building the owner console (first run)..."
  (cd frontend && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npm run build)
fi

export FINANCEOPS_DB="$DB" FINANCEOPS_ENABLE_DEMO=1 FINANCEOPS_AGENT_AUTOSEND=1
export FINANCEOPS_OWNER_TOKEN="${FINANCEOPS_OWNER_TOKEN:-demo-owner}"
export FINANCEOPS_DAILY_CAP_CENTS="${FINANCEOPS_DAILY_CAP_CENTS:-450}" FINANCEOPS_TOTAL_CAP_CENTS="${FINANCEOPS_TOTAL_CAP_CENTS:-2500}"
AGENTS=$([ "$LIVE" = 1 ] && echo --agents || echo --scripted-agents)

.venv/bin/python -m uvicorn api:create_app --factory --host 127.0.0.1 --port "$PORT" &
API=$!
sleep 2
.venv/bin/python worker.py --loop --interval "${FINANCEOPS_INTERVAL:-2}" "$AGENTS" &
WORKER=$!
trap 'kill $WORKER $API 2>/dev/null' EXIT INT TERM

echo
echo "FinanceOps is running ($([ "$LIVE" = 1 ] && echo "LIVE Claude agents, capped" || echo "scripted agents, no cost"))."
echo "  Console:  http://127.0.0.1:$PORT/app/"
echo "  API docs: http://127.0.0.1:$PORT/docs"
wait
