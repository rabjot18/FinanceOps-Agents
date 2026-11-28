# FinanceOps live demo: cheat sheet

Video: `FinanceOps-demo-walkthrough.mp4` (about 5 minutes, narrated). Screens were captured from the running app on 2026-11-27.

## Before you go on stage
1. Start FinanceOps (`financeops_starter/start.sh`) and Pulse (http://localhost:3100).
2. Sign in: `maple.demo@pulse.test` / `MapleComfort-Demo-26`.
3. Make one test call to Maya: **+1 207 679 0213**.
4. **Reset the demo data** (see "Known issue" below). Don't press **Run the month** after that.
5. Have the backup recording ready.

## The 2-minute demo
| Time | Do | Say |
|---|---|---|
| 0:00 | Call Maya on speaker: "I need a drain cleaning next Thursday morning." New name, 416-555-01xx number (e.g. 0150). | "No app, no login. Maya checks the calendar and books it." |
| 0:40 | **Appointments → Confirm** on the new booking. | "My only step. The invoice and a Stripe pay link go out, and a case opens in Money." |
| 1:00 | **Copy pay link** → open → card **4242 4242 4242 4242**, any future date, any CVC → **Pay**. Wait about 15 s. | "The payment is matched and the case closes itself, with proof." |
| 1:30 | **My decisions → Money decisions → Messages waiting for your approval** → show the over-$5,000 message. | "Over the limit, so the agent's message waits. I approve this exact message; if anything changes, the approval is void." |

## What each control does
| Control | Where | What it does |
|---|---|---|
| **Run the month** | Top bar in Money | Fast-forwards a simulated month (testing only). Adds synthetic customers and moves the demo clock. **Don't press it in the demo.** |
| **Spend bar** ("$3.00 today of $4.50 · $3.00 of $25 total") | Top bar | AI spend today against the daily cap, and against the total cap. At the cap, agents stop and decisions come to you. |
| **Autonomy on** | Top bar | Actions your policy marks "auto" go out without you. |
| **Pause autonomy** | Top bar | Kill switch. Nothing is sent or run automatically until **Resume autonomy**. Proposals still wait for your approval. |
| **Policy** | Money → Policy (`#/policy`) | Autonomy rules: **auto** (runs alone), **approve** (asks you), **blocked** (never). Rule 1: reminders go out alone only under $5,000 and only if not disputed. |
| **Approve this exact message / Reject…** | My decisions → Money decisions | Approval is locked to the exact text, invoice version and policy version, and expires. |
| **Resolve…** | My decisions, on each question | Records your decision with a note. It doesn't change the money. |

## Payments
- **Stripe:** confirming a booking creates a Stripe **test-mode** pay link. The customer pays on Stripe's checkout; FinanceOps checks Stripe about every 15 s, records the payment, and closes the case when payments add up to the total. No real money moves.
- **Paid on the call, in cash or by e-Transfer:** Appointments → **Edit invoice → They paid another way** → amount, method, optional reference → **Record payment**. If it covers the total, the case closes and Maya says "paid in full" next time. Overpaying is refused.
- **Discount or correction:** Edit invoice → **Change the amount or give a discount** → new total and a reason. The reason is saved as evidence, and the pay link updates.

## Disputes
1. **How one starts:** a verified caller tells Maya they dispute it (e.g. Daniel Kowalski, 416-555-0104: "The tank leaks, I'm not paying the rest"). The invoice is marked **disputed**, reminders stop, and the pay link switches off.
2. **What the agent does:** the Disputes agent writes a recommendation (claim · for us · against or missing · recommended next step). It appears in **My decisions**.
3. **How you resolve it:** act first. Call the customer; if you agree a lower amount, use **Edit invoice → Change the amount**, or **Record payment** when it's paid. Then click **Resolve… → note → Mark resolved** to record your decision.
4. The invoice stays marked disputed, so no automatic reminders go out. Clearing the dispute flag itself is only in the test Demo Lab (`#/demo`), not in the owner's normal screens.

## Known issue: reset before the finale
When the screens were captured, the demo data had drifted: the demo clock was in **2043**, there were **23 open money decisions** (mostly synthetic customers from "Run the month"), and **Liam O'Brien's $6,200 reminder was not waiting for approval**. Reset to the Maple Comfort test data before rehearsing (see `docs/test-business-maple-comfort.md` → "If something stops working"), then rehearse once and record the backup.
