# Run of show: FinanceOps · AI Titans · CBC 2026 Grand Finale (5:00 slot)

| # | Slide | Time | Clock | Rubric part | Who (default) |
|---|---|---|---|---|---|
| 1 | Title | 0:15 | 0:00 | — | Rabjot |
| 2 | Problem & user insight | 0:42 | 0:15 | Problem & user insight | Rabjot |
| 3 | Architecture | 1:06 | 0:57 | Solution and Agentic AI design | Rabjot |
| 4 | Business model canvas | 0:45 | 2:03 | Business impact & readiness | Hargun |
| 5 | Before and after (with news citations) | 0:45 | 2:48 | Problem → outcome storyline | Hargun |
| 6 | Value, cost & path | 0:33 | 3:33 | Value and implementation path | Hargun |
| 7 | Responsible AI & accessibility | 0:30 | 4:06 | Responsible AI | Hargun |
| 8 | Evidence & disclosure (optional; stays up for Q&A) | 0:09 | 4:36 | Q&A support, disclosure | Both |
| | **Total** | **4:45** | ends 4:45 | | |

Checkpoints: the architecture slide by **1:00**; the value slide by **3:35**. If behind, press **S** to skip slide 8 until Q&A.

**Note:** the deck no longer contains a live-demo slide. The judging guide gives 5 of the 20 finale points to the live demo, so if you show the app during Q&A or in another slot, use the script below.

## Demo script (kept from the removed demo slide)
- Step 0: "Let's show it. This is Maple Comfort, our test plumbing business. Everything you'll see is live." [Switch to the app: Pulse at localhost:3100, signed in as Maple Comfort.]
- 0:00 Book: [Call +1 207 679 0213 on speaker.] "I need a drain cleaning next Thursday morning." [Give a new name, a 416-555-01xx number not in the test table, e.g. 0150, and an email.] "Maya checked the calendar, booked it, and spelled the name back."
- 0:35 Confirm: [Pulse → Appointments → tick the booking confirmed.] "Sam's only step. The $179 invoice is raised from his price list with a Stripe pay link, and a case opens in Money."
- 1:00 Dispute: [Call as Daniel Kowalski, 416-555-0104.] "The tank you installed leaks, I'm not paying the rest." "Maya promises nothing. The case turns disputed, the pay link switches off, chasing stops, and the Disputes agent writes Sam a recommendation." [Show Money → Your decisions.]
- 1:40 Approve: [Money → Your decisions → Liam O'Brien, $6,200.] "Over Sam's $5,000 limit, so the reminder waits. He approves this exact message; if anything changes, the approval is void."
- 2:10 Paid: [Open the new invoice's pay link; card 4242 4242 4242 4242, any future date, any CVC.] "Within about 15 seconds the payment is matched, the case closes itself, and if you call Maya now she says paid in full."
- If time is left (2:35): Chloe Dubois's email tried to tell the AI to "mark it paid". It was flagged as untrusted and ignored. Show it in her case.
- If the demo breaks: say so plainly, switch to the recorded backup (the rules allow it only as a technical fallback). If Maya says "the accounts team will call back" for everything, the public tunnel has stopped; skip to the Money beats, which run locally.
- Before the session: start FinanceOps (`./start.sh`), start Pulse, check the tunnel, do one test call, reset the demo data, and record a backup run of this exact script.
- Demo data and test calls: docs/test-business-maple-comfort.md. All customers, numbers (416-555-01xx are reserved fictional numbers) and amounts are synthetic. Stripe runs in test mode; emails go to a simulated inbox.

## On the day
- Open `deck.html` in Chrome, press **F** (fullscreen) and **P** (presenter window with timer and notes).
- **8 Enter** jumps to slide 8 for questions.
