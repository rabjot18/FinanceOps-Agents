# FinanceOps: CBC 2026 Grand Finale, rubric-mapped deck

**Status:** built 2026-11-27, revised the same day: the solution and live-demo slides were replaced by an architecture diagram (`200`), a business model canvas (`300`) and a before/after slide with news citations (`310`). Disclosure now lists Maya's voice stack (OpenAI model, Deepgram, ElevenLabs). All 7 slides checked (jumped-to screenshots and a real-time click-through, no console errors). A separate deck from `finale-deck/`. Team: **AI Titans** (Rabjot Kaur, Hargun Kaur). Slide files were renumbered: value `400`, trust `410`, evidence `420`. See `run-of-show.md`.

## Goal
In 5 minutes, the judges see the primary journey work live and hear an answer to every Stage 3 criterion in the CBC 2026 judging guide, so they can score each one from what they saw. The last slide stays up during the 5-minute Q&A, with backup facts in the notes.

## The one idea
**Pick up every call. Follow every invoice.** Agents decide what to say. Code decides what's allowed. You only decide what matters.

## Format (from the judging guide, scaled to your 5-minute slot)
The guide recommends 1 + 1 + 3 + 1 minutes. Your slot is 5 minutes, so each part keeps roughly the same share, and the demo keeps the most time because it carries 5 of the 20 finale points.

| Part (guide) | Guide | Ours |
|---|---|---|
| Problem & user insight | 1:00 | 0:40 |
| Solution and Agentic AI design | 1:00 | 0:45 |
| Live MVP demo | 3:00 | 2:45 |
| Value, Responsible AI and implementation path | 1:00 | 0:50 |
| **Total** | 6:00 | **5:00** |

Short mode (S key) skips the optional slide and trims to about 4:15, as a buffer if the demo runs long.

## Every rubric criterion, and where it's earned

| Criterion (Stage 3) | Pts | Where |
|---|---|---|
| Problem, user insight & storyline | 3 | Slide 2, and the story runs through every slide |
| Live demo & proof of value | 5 | Slide 4 (live demo; recorded video only as a fallback, as the guide allows) |
| Technical command & Agentic AI explanation | 3 | Slide 3 (architecture, why each model, data, trade-offs) + slide 7 (limitations) |
| Business / social impact & implementation readiness | 3 | Slide 5 (benefits, success measures, adoption path, next steps) |
| User experience & accessibility | 2 | Shown in the demo; slide 6 names what we did for accessibility |
| Responsible AI, trust & safety | 2 | Slide 6 (privacy, bias, security, transparency, human oversight, intended use) |
| Q&A, teamwork & communication | 2 | Slide 7 stays up; notes hold answers backed by evidence; presenters split by part |

The Stage 2 items judges often ask about (tests, architecture, evals, cost) are covered on slide 7 and in its notes. The guide's **integrity rules** require disclosure, so slide 7 includes the disclosure list.

## Slides

| # | File | What the audience sees | Criteria | Full | Status |
|---|---|---|---|---|---|
| 1 | `000-title` | "Pick up every call. Follow every invoice." FinanceOps, with Maya (voice) and the Money agents. | — | 0:05 | 🟡 |
| 2 | `100-problem` | **Target user:** an owner-operator trades business, e.g. Sam at Maple Comfort Heating & Plumbing (synthetic). Click 1: front-door leak, 27% of calls go unanswered. Click 2: back-office leak, paid 11.3 days late, 29 days to get paid. Click 3: the insight. What customers say on the phone ("I'll pay Friday", "that's wrong") never reaches the invoice. | Problem & storyline | 0:35 | 🟡 |
| 3 | `200-agentic-design` | One loop diagram, built click by click. (1) Maya answers and books, using tools during the call. (2) Code orchestrator routes the work. (3) The agents and **why each model**: Collections and Disputes on Claude Opus 5.5 (judgement), Briefing and simulated customers on Haiku 5.5 (cheap, simple). Each agent has a short list of tools; none can approve, pay or touch another case. (4) **Policy gate (code)**: amount limits, a kill switch and spend caps. (5) **You**: approve anything over the limit. Trade-off line: *the model proposes, code decides*, which is slower to build but keeps every action testable. | Technical command, Agentic AI | 0:45 | 🟡 |
| 4 | `300-demo` | Handoff slide: the four demo beats and Maya's phone number. The notes hold a timed 2:45 script (below). | Live demo, UX | 2:45 | 🟡 |
| 5 | `400-value` | **Benefits and success measures:** in a 10-customer sample month, 7 of 10 cases closed without the owner, with 0 unauthorized actions (synthetic data, scripted agents, checked by hand). Cost per agent decision ≈ 1.5¢. **Adoption path:** pilot with 3 trades businesses → live Stripe payments → accounting connector. Success is measured as calls answered, days to get paid, and owner minutes saved. | Impact & readiness | 0:25 | 🟡 |
| 6 | `500-trust` | Six tiles, one per word in the rubric: **privacy** (identity check before any account detail; synthetic data only), **bias** (the same rules apply to every customer; agents can't change amounts), **security** (keys server-side only, webhook signatures checked), **transparency** (Maya says she's an AI; every action is logged with who did it), **human oversight** (approval queue, kill switch, per-agent pause), **intended use** (reminders and recommendations, never legal or debt-collection threats). Plus accessibility. | Responsible AI, UX & accessibility | 0:25 | 🟡 |
| 7 | `600-evidence` | **Stays up during Q&A.** Left: evidence, with 329 backend tests passing (run 2026-11-27), an eval harness with planted problems, and the repository history. Middle: limitations, honestly stated (test-mode payments, synthetic data, the sample month run with scripted agents). Right: **disclosure**: Claude Code used to build; Anthropic (Claude), Retell and Vapi (voice), and Stripe test mode as APIs; open-source libraries listed in the repo; no personal data. | Q&A, Technical command, integrity | 0:00 (optional) | 🟡 |
| | | | **Total** | **5:00** | |

### Demo script (2:45, in slide 4's notes)
| Time | Beat | Rubric point it proves |
|---|---|---|
| 0:00 | Call Maya as a new customer and book a drain cleaning. | Primary journey works, voice UX |
| 0:40 | Pulse: tap **Confirm** → invoice with a pay link; its case opens in Money. | End to end, one loop |
| 1:10 | Call as Daniel Kowalski and dispute the invoice. Chasing pauses, the Disputes agent recommends a decision, and the case lands in **Needs you**. | Agent reasoning, human oversight |
| 1:50 | Liam O'Brien's $6,200 reminder is over the $5,000 limit, so it waits. Approve the exact message. | Guardrails, policy gate |
| 2:15 | Pay the first invoice with a Stripe test card → the case closes, verified. | Proof of value |
| 2:40 | Fallback line if anything stalls: switch to the recorded run. | Fallback handling |

## Style (reusing the existing finale deck's look, unless you say otherwise)
Dark keynote theme on the projector. Colours: sky = Maya and callers, copper = owner, leaks and costs, teal = Money agents and good outcomes, gold = the policy gate, lime = money settled. Running example: Maple Comfort (synthetic), the same business as the demo.

## Facts and sources (to be rechecked while building)

| Fact | Value | Source | Checked |
|---|---|---|---|
| Unanswered calls, home services | 27% | Invoca, May 2024 | 2026-11-27 (earlier session) |
| Canada: days paid late / days to get paid | 11.3 / 29.0 | Xero Small Business Insights, Canada, June 2026 quarter | 2026-11-27 (earlier session) |
| Backend tests | 329 pass in 7.1 s | `financeops_starter`, `unittest`, 2026-11-27 | 2026-11-27 |
| Sample month | 7 of 10 closed without the owner, 0 unauthorized | `BUILD_PLAN.md` Milestone 6 (synthetic data, scripted agents, checked by hand) | — |
| Agent investigation cost | ≈4¢ (36 runs, $1.45; ≈1.3¢ per model call) | `model_usage` and `agent_runs` in the demo database | 2026-11-27 |
| Repo history | 34 commits since 2026-11-16 | `git log` | 2026-11-27 |

## Open decisions (defaults in bold)
1. **Slot:** you said 5 minutes and the guide says 6 (plus Q&A). **Default: build for 5:00. Short mode gives a buffer.**
2. **Team:** AI Titans, Rabjot Kaur and Hargun Kaur (on the title and last slides). **Default split: Rabjot opens and presents slides 1 to 3, Hargun runs the demo and slides 5 to 7.** The title-slide script assumes Rabjot speaks first.
3. **Pilot numbers on slide 5 are a plan, labelled as a plan.** No customer results are claimed.
4. **Folder:** `rubric-deck/`, separate from `finale-deck/`.
