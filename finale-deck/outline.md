# FinanceOps: CBC 2026 Grand Finale pitch

**Status:** built 2026-11-27. All 7 slides drafted and checked (jumped-to screenshots and real-time click-through, no console errors). See `run-of-show.md` for timing.

## Goal
By the end of the presentation, judges can explain in one sentence what FinanceOps does, have watched it work live, and know why it is safe to let it act for a small business.

## The one idea
**Pick up every call. Follow every invoice.** One assistant runs the whole loop from the first ring to the money in the bank. Agents decide what to say; code decides what is allowed.

## Format (CBC Grand Finale, from the judging guide)
1 min problem → 1 min solution and agentic design → 3 min live demo → 1 min value, Responsible AI and implementation path → 5 min judges' Q&A. Hard stop. A recorded demo is allowed only as a technical fallback.

## Colour meanings
sky = Maya and callers · copper = the owner, leaks, costs · teal = the Money agents and good outcomes · gold = the policy gate (code) · lime = money settled.

## Audience and style
- **Audience:** the judges' panel, in person, on a projector.
- **Style:** dark keynote theme. Every click animates. One showpiece animation: the money pipe with two leaks.
- **Running example:** Maple Comfort Heating & Plumbing (synthetic test business: Sam the owner, his customers, and the 416-555-01xx fictional numbers). The same business runs through every slide and the demo.

## Slides

Two timing columns: the official format adds up to 6:00. You also mentioned a 5-minute slot, so both are shown.

| # | File | What the audience sees | Rubric points it earns | 6 min | 5 min | Status |
|---|---|---|---|---|---|---|
| 1 | `000-title` | "Pick up every call. Follow every invoice." FinanceOps: Maya (voice) + the Money agents. | — | 0:10 | 0:05 | 🟡 |
| 2 | `100-problem` | **Showpiece:** a pipe runs from Call → Job → Invoice → Paid and leaks at both ends. Click 1: front door leak, **27%** of calls to home-services businesses go unanswered (Invoca, 2024). Click 2: back office leak, Canadian small businesses are paid **11.3 days late** and wait **29 days** to get paid (Xero, June 2026 quarter). Click 3: the insight. What customers say on the phone ("I'll pay Friday", "I already paid", "that's wrong") never reaches the invoice. | Problem, user insight & storyline (3) | 0:50 | 0:35 | 🟡 |
| 3 | `200-solution` | The loop drawn left to right: Maya answers → booking → owner taps Confirm → invoice + Stripe pay link → orchestrator (code) → Collections and Disputes agents (Claude Opus 5.5), Briefing agent (Haiku 5.5) → **policy gate (code)** → send → settlement verified → case closes. Click by click: the loop, then the agents, then the gate, then "you only decide". Line: *Agents decide what to say. Code decides what's allowed.* | Technical command & agentic AI (3) | 1:00 | 0:35 | 🟡 |
| 4 | `300-demo` | "Live demo" handoff slide: the four beats the judges are about to see, plus the phone number on screen. Notes hold a timed 3-minute demo script using Maple Comfort. | Live demo & proof of value (5), UX (2) | 3:00 | 3:00 | 🟡 |
| 5 | `400-since-mvp` | **Since the MVP.** Left: what we submitted, the FinanceOps money agents only. Right: what's new, Maya the voice receptionist on a real phone number, plus everything she connects to. The loop visibly extends left from "Invoice" to "First ring". Numbers: 308 → **325 backend tests passing**, **180 files changed, +24.5k lines** since the MVP. | Implementation readiness (3), build evidence | 0:20 | 0:15 | 🟡 |
| 6 | `500-value-trust` | Value: in a 10-customer sample month, **7 of 10 cases closed without the owner, 0 unauthorized actions**. Trust: identity check before any account detail, a prompt-injection email flagged and ignored, agents can't approve themselves, hard spend caps, the AI says it's an AI on outbound calls. Path: pilot → live payments → accounting connector. | Impact & readiness (3), Responsible AI (2) | 0:25 | 0:20 | 🟡 |
| 7 | `600-business-model` | **Business model (last slide; stays up during Q&A).** Proposed subscription, labelled as a proposal: Front desk $99/mo, Front desk + Money $199/mo, 300 voice minutes included. Unit costs we measured: an agent decision ≈ **1.5¢**, a daily briefing ≈ **0.08¢**; voice ≈ **$0.08–0.13/min** all in (third-party estimates of Vapi). About $42 cost per $199 customer → **~79% gross margin**. One recovered emergency call-out ($249) pays for the month. Go to market: through agencies and bookkeepers who already serve trades. | Impact & readiness (3), Q&A (2) | 0:15 | 0:10 | 🟡 |
| | | | **Total** | **6:00** | **5:00** | |

Q&A backup answers go in slide 7's speaker notes, not on extra slides, because you asked for the business model to be last.

### Demo script (3:00, in slide 4's notes)
| Time | Beat | Shows |
|---|---|---|
| 0:00 | Call Maya (+1 207 679 0213) as a new customer: "I need a drain cleaning next Thursday morning." | Voice agent, booking |
| 0:40 | Pulse → Appointments → **Confirm** → invoice $179 with a pay link; its case opens in Money. | One loop, no retyping |
| 1:10 | Call as Daniel Kowalski: "The tank leaks, I'm not paying the rest." | Dispute pauses chasing; Disputes agent recommends; **Needs you** |
| 1:50 | Liam O'Brien's $6,200 reminder is over the $5,000 limit, so it waits. Approve the exact message. | Human in the loop, policy gate |
| 2:20 | Pay the new invoice with Stripe test card 4242… → case closes in ~15 s. Ask Maya: "paid in full". | Verified closure |
| 2:50 | (If time) Chloe Dubois's email tried to instruct the AI and was flagged. | Responsible AI |

## Facts and sources

| Fact | Value | Source | Checked |
|---|---|---|---|
| Unanswered calls, home services | 27% | Invoca blog, May 2024 (newer Invoca 2026 benchmarks suggest more go unanswered by a person; noted for Q&A) | 2026-11-27 |
| Canada, days paid late | 11.3 days (June 2026 qtr) | Xero Small Business Insights, Canada | 2026-11-27 |
| Canada, days to get paid | 29.0 days (June 2026 qtr) | Xero Small Business Insights, Canada | 2026-11-27 |
| Backend tests | 325 pass in 7.2 s | `financeops_starter`, run 2026-11-27 | 2026-11-27 |
| Tests at MVP | 308 backend, 84 frontend, 3 e2e | `BUILD_PLAN.md` Milestone 6 | — |
| Change since MVP | 180 files, +24,541 / −73 lines | `git diff 9566a9d HEAD -- financeops_starter saas` | 2026-11-27 |
| Sample month outcome | 7 of 10 cases closed without the owner, 0 unauthorized actions | `BUILD_PLAN.md` (hand-checked run, synthetic data, scripted agents) | — |
| Agent decision cost | ≈1.5¢ (Opus 5.5: 14 calls, 20.5¢) | `model_usage` in `demo.sqlite3` | 2026-11-27 |
| Briefing cost | ≈0.08¢ (Haiku 5.5: 114 calls, 9.45¢) | `model_usage` | 2026-11-27 |
| Voice cost | $0.05/min Vapi platform; ≈$0.08–0.13/min all in | Third-party pricing write-ups (Retell blog, others), not Vapi's own page | 2026-11-27 |
| Prices, emergency call-out | $249 | Maple Comfort test business (synthetic) | — |

## Open decisions (defaults in bold)
1. **Slot:** the judging guide says 6 minutes (1+1+3+1) plus Q&A; you said 5 minutes. **Default: build for 6:00, with 5:00 lines in the notes.**
2. **MVP date:** **assumed the MVP submission was Milestone 6 (18 November 2026, FinanceOps only).**
3. **Team names on the title slide:** **default: product name only, no team names.**
4. **Pricing** is our proposal, not tested with customers. The slide says "proposed".
5. **Product name:** **FinanceOps** (matches the landing page), with Maya as the receptionist and Money as the agents' section.
