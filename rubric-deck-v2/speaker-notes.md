# Speaker notes: FinanceOps · AI Titans · CBC 2026 Grand Finale

**Presenters:** Rabjot (R) and Hargun (H). **Slot:** 5 minutes. Press **S** before you start in a 5-minute slot (skips slide 6, Before and after); leave it off for the guide's 6-minute format.
**Keys:** → next click · **P** presenter window (notes + timer) · **F** fullscreen · **7 Enter** jumps to slide 7 for Q&A.
Words in quotes are the script. Words in [brackets] are actions.

---

## Slide 1 · Title (R · 0:00 → 0:12)
"Hi, we're AI Titans. I'm Rabjot, and this is Hargun.
We built **FinanceOps**: one AI assistant for small businesses that **picks up every call and follows every invoice** until it's paid."

[Click →]

---

## Slide 2 · Meet Sam (R · 0:12 → 0:40) · 4 clicks
**On load:** "Think of Sam. He owns Maple Comfort, a small plumbing company."
**Click 1 (phone):** "He's the receptionist: the phone rings while he's under a sink, and he misses it."
**Click 2 (paperwork):** "He's the bookkeeper: invoices and reminders at eleven at night."
**Click 3 (wrench):** "And he's the plumber, the job he actually started the business for."
**Click 4 (thought bubble):** "One person, three jobs. Some nights he wonders if it's worth keeping the business at all."

[Click →]

---

## Slide 3 · Problem (R · 0:40 → 1:10) · 3 clicks
**On load:** "Every one of Sam's jobs is a pipe: a call, the work, an invoice, and getting paid. And it leaks at both ends."

**Click 1 (missed call):** "Leak one is at the front door. About a quarter of calls to home-services businesses go unanswered. Sam's under a sink, so the caller rings the next plumber."

**Click 2 (paid late):** "Leak two is in the back office. Canadian small businesses get paid more than eleven days late, almost a month from invoice to cash."

**Click 3 (the quotes):** "And here's the insight: customers tell Sam *why* on the phone. 'I'll pay Friday.' 'I already paid.' 'That charge is wrong.' None of it ever reaches the invoice."

[Click → · hand over to Hargun: "Hargun, show them."]

---

## Slide 4 · Demo (H · 1:10 → 3:10)
"Here's what we built. Let's see it live." [Switch to the app: Pulse, signed in as Maple Comfort.]

| Time | Do | Say |
|---|---|---|
| 0:00 | Call Maya on speaker: **+1 207 679 0213**. Say: "I need a drain cleaning next Thursday morning." Give a new name and a 416-555-01xx number (e.g. 0150). | "This is a real phone call. No app, no login. Maya checks the calendar and books the job." |
| 0:40 | **Appointments → Confirm** on the new booking. | "Sam's only step is one tap. The invoice is raised from his price list, with a Stripe pay link, and a case opens in Money." |
| 1:00 | **Copy pay link →** open it → card **4242 4242 4242 4242**, any future date, any CVC → **Pay**. | "The customer pays. Stripe's in test mode, so no real money moves. In about fifteen seconds the payment is matched and the case closes itself, with proof." |
| 1:30 | **My decisions → Money decisions →** Liam O'Brien, **$6,200**. | "This reminder is over Sam's five-thousand-dollar limit, so the agent's message waits for him. He approves this exact message, and if anything changes, the approval is void. That's the human in the loop." [Click **Approve this exact message**.] |

**If there's time left (2:00 or under):** open **Grace Okonkwo** → "When a customer disputes, reminders stop and the Disputes agent gives Sam a recommendation."
**If anything stalls:** "That's the live network. Here's the same flow recorded." [Play the backup.]

[Back to the deck · Click → · hand back to Rabjot: "So what's happening behind that?"]

---

## Slide 5 · Solution (R · 3:10 → 3:55) · 1 click
**On load:** "What you just saw is **Maya**, our voice agent, answering the call. Behind her, three tool-using agents follow every invoice:
**Collections** writes each reminder and decides when to follow up.
**Disputes** weighs the evidence and recommends what to do.
**Briefing** sends Sam a summary every morning.

And one rule runs everything: **agents propose, code decides what's allowed.** Our design is a code orchestrator handing judgement to the agents, with a policy gate and the owner's approval on top. We chose a fast model for live calls and a careful reasoning model for money decisions. The trade-off is more engineering, but every action is testable. Our honest limit today: synthetic data and test payments."

**Click 1 (Built with):** "We built it in Python and FastAPI, with a voice AI agent on Twilio numbers, Stripe for payments, and evals and security guardrails around every agent."

[Click → · hand over to Hargun]

---

## Slide 6 · Before and after (H · 3:55 → 4:31) · *skipped in short mode*
"Before: Sam misses a quarter of his calls, gets paid eleven days late, and chases every invoice himself.
After: Maya answers every call, one tap sends the invoice, the agents follow up inside his rules, and Sam only decides the hard cases.
And the timing is right. Late payments are in the Canadian news this year, and small businesses are already replacing phone menus with AI agents."

[Click → · hand back to Rabjot]

---

## Slide 7 · Responsible AI (R · last 45 seconds)
"Last, trust. We didn't just add guardrails, **we measured them.** Our eval harness plants problems in a simulated six-month business: disputes, late payers, prompt injections. Result: **zero unauthorized actions, and all 23 problems caught.**

Seven layers protect every step. Code checks every message the AI writes. Customer emails can never give it orders. Anything big or disputed waits for the owner. A case only closes when the money actually adds up. Callers must prove who they are. There's a kill switch and a hard spend cap. And Maya always says she's an AI.

It's for reminders and recommendations, never legal or credit decisions, and customers just call, with no app needed.

**Pick up every call, follow every invoice.** Thank you. We'd love your questions."

[Stay on this slide for Q&A]

---

## Slide 8 · Thank you (R · close)
"Thank you. We're happy to take your questions."

[Stay on this slide for Q&A]

---

## Q&A: prepared answers
Answer in one or two sentences, then stop. Whoever built that part answers.

| If they ask | Say |
|---|---|
| **Which models?** | "Claude from Anthropic for the three money agents, because they need careful reasoning. Maya uses a fast OpenAI model through our voice platform, because calls need low latency, with Deepgram for speech and ElevenLabs for the voice." |
| **Why agents, not rules?** | "Routine reminders *are* rules: code sends them with no model. Agents only handle the messy cases: reading a customer's reply, weighing a dispute, choosing the next step." |
| **Can the AI move money or approve itself?** | "No. It has no tool to approve, pay or touch another case. It can only propose; code checks the policy, and anything big or disputed waits for the owner." |
| **Are the eval numbers real?** | "Yes, from our eval harness: a simulated six-month business with 88 invoices, run with our free stand-in model. The four imperfect outcomes went to the owner instead of being escalated, so a human still decided. Live Claude runs are capped by cost." |
| **Is "7 in 10" real?** | "It's from a simulated month with ten synthetic customers that we checked by hand. Real numbers come from the pilot." |
| **Limitations?** | "Synthetic data and Stripe test mode so far, and the voice runs on third-party platforms. That's why the pilot is next." |
| **Prompt injection?** | "Customer emails are stored as untrusted evidence. Text that reads like an instruction is flagged, and the agent escalates instead of obeying. We tested it: a customer email saying 'mark it paid' was flagged and ignored." |
| **Privacy?** | "Maya shares nothing until the caller's name and number match, and stops after two wrong tries. Each agent only sees one case. Before real data, we'd do a PIPEDA privacy review." |
| **How does it scale?** | "One database and worker per business works for a pilot. The design already sends every message once through an outbox, so moving to Postgres and more workers is straightforward." |
| **Cost and pricing?** | "About four cents of AI per case, measured, and a hard cap of $4.50 a day. Voice is the bigger cost, about 8 to 13 cents a minute. Pricing from $99 a month is our proposal; the pilot tests it." |
| **Competition?** | "AI receptionists stop when the call ends, and accounting tools wait for someone to type in what the customer said. We connect the call to the invoice and follow it until it's paid." |
| **Who built what?** | Each of you names one decision you personally made. |

## Before you go on
- Start FinanceOps and Pulse. Sign in as `maple.demo@pulse.test`.
- One test call to Maya. Check that Liam's $6,200 message is waiting in **My decisions**.
- **Don't press Run the month** before the demo.
- Have the backup recording ready.
