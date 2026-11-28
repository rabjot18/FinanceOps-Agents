# Stripe

Last verified: 2026-11-27 (key test 200; end-to-end test passed: TEST-STRIPE-001 CA$25 paid with 4242 → case resolved, link switched off)

Used by the Money side (FinanceOps) so customers can pay invoices online. **Test mode only.**
FinanceOps refuses `sk_live_` / `rk_live_` keys; its rules forbid live payments in the prototype.

## Setup
1. Sign up at dashboard.stripe.com (free; no card needed for test mode). Keep **Test mode / Sandbox** on.
2. Developers → API keys → copy the **Secret key** (`sk_test_…`).
3. Put it in `combined-agents/.env` as `STRIPE_API_KEY=` (never in chat, never committed).
4. Restart FinanceOps (`financeops_starter/start.sh` reads `../.env`). The worker log says
   "Stripe connector on (test mode)".

## Key test
`GET https://api.stripe.com/v1/balance` with `Authorization: Bearer $STRIPE_API_KEY` (read-only).
200 = valid, 401 = wrong key.

## How it's wired (`financeops_starter/stripe_connector.py`, called by `worker.py` every 15 s)
- **Links out:** each open, undisputed invoice gets a Payment Link for exactly what is owed:
  `POST /v1/prices` (`currency`, `unit_amount`, `product_data[name]`), then `POST /v1/payment_links`
  (`line_items[0][price]`, `metadata[invoice_id]`, `payment_intent_data[metadata][invoice_id]`,
  `restrictions[completed_sessions][limit]=1`). Idempotency keys include invoice ID, version and amount.
  A link is switched off (`POST /v1/payment_links/{id}` `active=false`) when the invoice is paid or
  disputed, or replaced when the amount owed changes.
- **Reminders:** code (not the agent) adds "Pay online: <url>" to collection reminders.
- **Payments in:** polls `GET /v1/events?type=checkout.session.completed&created[gte]=…` (no public
  webhook URL needed, so it works on a laptop). A paid session on one of our links becomes a
  `settlement_received` event (source `stripe`, not synthetic, dedupe on the session ID); the
  orchestrator verifies it and closes the case.
- **Screens:** owner-only `GET /invoices/{id}/payment-link`; shown on the Money case page and as
  "Copy pay link" on invoiced bookings in Pulse.

## Gotchas
- FinanceOps is CAD-only: a non-CAD payment is refused and logged, not recorded.
- Payment Links can be reused unless limited: `restrictions[completed_sessions][limit]=1` stops a second
  payment. An overpayment would also be refused by `record_settlement` (needs owner review).
- Events are kept 30 days by Stripe; the worker re-reads the last minute each round (dedupe makes it safe).
- Going live later needs: live key, a public webhook (signed) instead of polling if volume grows, and
  lifting the test-only guard deliberately.

Sources: https://docs.stripe.com/api/payment-link/create · https://docs.stripe.com/api/prices/create ·
https://docs.stripe.com/api/events/list · https://docs.stripe.com/payment-links/api
