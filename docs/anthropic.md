# Anthropic (Claude API)

Last verified: 2026-11-27

Used by FinanceOps for the real agents: `claude-opus-5-5` for decisions and agent-written messages, and `claude-haiku-5-5` for the simulated customers and the daily briefing (`financeops_starter/core.py`, `agent.py`, `customer_sim.py`). Pulse (`saas/`) can also use it for reading websites and menus when no Gemini key is set.

## Key
- `ANTHROPIC_API_KEY` in the root `.env` (read by `financeops_starter/start.sh`) and in `saas/.env.local` (read by Next.js). Both files are git-ignored.
- Billing is prepaid credits at console.anthropic.com → Billing. A key can be valid while credits are empty: listing models still returns 200, but model calls fail with a billing error.

## Key test
```
curl -sS -o /dev/null -w '%{http_code}\n' 'https://api.anthropic.com/v1/models?limit=20' \
  -H "x-api-key: $ANTHROPIC_API_KEY" -H 'anthropic-version: 2023-06-01'
```
2026-11-27: HTTP 200. Listed claude-opus-5-5, claude-sonnet-5-5 and claude-haiku-5-5, among others.

## Running FinanceOps live
`cd financeops_starter && ./start.sh --live`. Spend caps: `FINANCEOPS_DAILY_CAP_CENTS` (default 450) and `FINANCEOPS_TOTAL_CAP_CENTS` (default 2500). When a cap is hit, the agents escalate instead of calling the model. A cheaper decision model can be set with `FINANCEOPS_MODEL=claude-sonnet-5-5`.
