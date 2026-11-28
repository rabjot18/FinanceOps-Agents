# Run of show: FinanceOps, CBC 2026 Grand Finale

Present from `deck.html` (one file, works offline). **F** fullscreen · **P** presenter window (notes, timer, next slide) · **N** notes overlay · **B** blackout · **?** help.

## 6-minute format (the judging guide: 1 + 1 + 3 + 1, then 5 min Q&A)

| # | Slide | Clicks | Time | Clock at end | Rubric box |
|---|---|---|---|---|---|
| 1 | Title | 0 | 0:09 | 0:09 | Problem (1 min) |
| 2 | Problem: two leaks | 3 | 0:51 | **1:00** | Problem (1 min) |
| 3 | Solution: one loop, policy gate | 3 | 0:54 | 1:54 | Solution & agentic design (1 min) |
| 4 | Live demo (switch to the app) | 0 | 3:00 | **4:54** | Live MVP demo (3 min) |
| 5 | Since the MVP | 3 | 0:22 | 5:16 | Value, Responsible AI, path (1 min) |
| 6 | Value, trust, path | 2 | 0:21 | 5:37 | Value, Responsible AI, path |
| 7 | Business model (leave up for Q&A) | 2 | 0:23 | **6:00** | Value, Responsible AI, path |

**Checkpoints:** start the demo by 1:55. If the demo runs past 5:00 on the clock, say one sentence each on slides 5 and 6 and land on slide 7 by 5:45.

## If the slot is 5 minutes (3 for the demo)

Demo stays 3:00. Slides get 2:00: title 0:05 (first sentence only), problem 0:35 (skip the first sentence of steps 1 and 2), solution 0:35 (say "Maya plus three Money agents" for step 1), since the MVP 0:15 (steps 1 and 3 only), value 0:15, business model 0:15.

## Before the session
1. `cd financeops_starter && ./start.sh` (add `--live` for real Claude agents; capped at US$4.50 a day).
2. Start Pulse (saas) on port 3100 and check the public tunnel, so Maya can look up accounts.
3. One test call to +1 207 679 0213. If Maya says "the accounts team will call back" for everything, restart the tunnel.
4. Reset the demo data to the Maple Comfort seed (see `docs/test-business-maple-comfort.md`).
5. Record a backup run of the exact demo script (slide 4's notes). The rules allow it only as a technical fallback.
6. Re-check this week: Xero's latest Canada late-payment figure, and Vapi's per-minute price.
