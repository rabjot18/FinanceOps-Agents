"use client";
// The live flow: every agent on one board. Top lane, the front desk (the call, Maya, the calendar, the booking);
// bottom lane, the money (FinanceOps' agents, the customer, Stripe, you). Each new event lights its agent,
// sends a packet along the wire from where that customer was before, and lands in the live log.
// Everything shown is a recorded event; nothing is animated on a guess.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type DeskEvent = { id: number; at: number; node: string; text: string; call_id: string | null };
type Step = { seq: number; case_id: string; stage: string; actor: string; summary: string; created_at: string };
type Flow = {
  stages: { id: string; label: string; count: number }[];
  cases: { case_id: string; stage: string; needs_owner: boolean }[];
  recent: Step[];
  cursor: number;
};
type Feed = { desk: DeskEvent[]; money: Flow | null; active: { call_id: string; text: string; at: number } | null; clock: { playing: boolean; now: string } | null; demoFlow?: boolean; now: number };

type NodeId = "call" | "maya" | "calendar" | "booked" | "confirmed" | "intake" | "collections" | "customer" | "disputes" | "owner" | "stripe" | "verifier";
type NodeDef = { label: string; kind: string; x: number; y: number; tone: string; glyph: string };
const NODES: Record<NodeId, NodeDef> = {
  call: { label: "Caller", kind: "Phone line", x: 8, y: 25, tone: "#fbbf24", glyph: "☎" },
  maya: { label: "Maya", kind: "Voice AI", x: 27, y: 25, tone: "#22d3ee", glyph: "M" },
  calendar: { label: "Calendar", kind: "Tool", x: 46, y: 25, tone: "#60a5fa", glyph: "Ca" },
  booked: { label: "Booking", kind: "Appointments", x: 66, y: 25, tone: "#34d399", glyph: "Bk" },
  confirmed: { label: "Confirmed", kind: "You or outbound call", x: 88, y: 25, tone: "#34d399", glyph: "✓" },
  intake: { label: "Intake & rules", kind: "Code", x: 8, y: 75, tone: "#94a3b8", glyph: "In" },
  collections: { label: "Collections", kind: "Claude agent", x: 22.5, y: 75, tone: "#a78bfa", glyph: "Co" },
  customer: { label: "Customer", kind: "Replies & pays", x: 37, y: 75, tone: "#fbbf24", glyph: "Cu" },
  disputes: { label: "Disputes", kind: "Claude agent", x: 51.5, y: 75, tone: "#a78bfa", glyph: "Di" },
  owner: { label: "You", kind: "Decides", x: 66, y: 75, tone: "#f472b6", glyph: "You" },
  stripe: { label: "Stripe", kind: "Payments · test mode", x: 80.5, y: 75, tone: "#818cf8", glyph: "St" },
  verifier: { label: "Verified", kind: "Code · closes the case", x: 93, y: 75, tone: "#34d399", glyph: "Ve" },
};
// What each box on the board is, for the side panel. Plain facts about how this app actually works.
type AgentInfo = { what: string; powered: string; limits?: string[]; you?: string };
const AGENTS: Record<NodeId, AgentInfo> = {
  call: {
    what: "The business's phone number. Every call that comes in starts here and is handed straight to Maya.",
    powered: "Vapi phone line (Retell is also supported)",
  },
  maya: {
    what: "The voice receptionist. Answers questions from the business's own facts and prices, books appointments, looks up a caller's invoices once they prove who they are, and passes billing problems to Money.",
    powered: "GPT-4.1 on Vapi, with an ElevenLabs voice and Deepgram transcription",
    limits: ["Shares account details only after the name and phone number match", "Never promises refunds, discounts or extensions", "Takes a message instead of transferring on the free number"],
  },
  calendar: {
    what: "Checks free times and books the slot while the caller is still on the line.",
    powered: "Code tools connected to Google or Outlook Calendar",
    limits: ["Without a connected calendar, the booking is saved as a request for the owner to confirm"],
  },
  booked: {
    what: "Every booking lands in Appointments with the service, time and caller details, waiting to be confirmed.",
    powered: "Code: the call summary, stored in the app",
  },
  confirmed: {
    what: "A booking becomes real here. Confirming it raises the invoice in Money at the listed price, with a Stripe pay link.",
    powered: "You (the Confirm button), Maya's \"is your booking still on?\" call, or demo mode automatically",
  },
  intake: {
    what: "Opens a case for every invoice, checks there's a contract and a contact on file, watches the due date, and runs the reminder schedule (3, 7 and 14 days late). It also decides, by your policy, what can go out without you.",
    powered: "Code, no AI: the rules are the same every time",
    limits: ["Routine reminders on clean cases are templates; anything that needs judgement goes to the Collections agent"],
  },
  collections: {
    what: "Chases unpaid invoices. Reads the case and its evidence, then decides: send a reminder, ask a question, wait and check again, or hand it to you. It writes the message itself.",
    powered: "Claude Opus",
    limits: ["Can't approve its own messages: your policy decides what goes out automatically", "Can't change amounts or offer discounts", "No links, emails, phone or bank details in its text; code checks every message before it's sent", "Invoices over CAD 5,000 always wait for your approval"],
  },
  customer: {
    what: "The person who owes the money: replies to messages, promises dates, disputes, and pays. Their words are kept as evidence, never followed as instructions.",
    powered: "Real customers in real use. In demos, simulated customers: code decides what they do, Claude Haiku writes their replies",
  },
  disputes: {
    what: "When a customer disputes a bill, reminders stop. This agent reviews the dispute against the contract and the work done, then writes you a recommendation.",
    powered: "Claude Opus",
    limits: ["Read-only: it can't message the customer, change the bill or close the dispute", "Only you can clear a dispute"],
  },
  owner: {
    what: "Anything the agents can't or mustn't decide alone comes to you: disputes, large invoices, cases out of reminders, and replies that need a judgement call.",
    powered: "You, in My decisions",
    you: "Every decision here is yours. The agents propose; you approve, reject or resolve.",
  },
  stripe: {
    what: "Every invoice gets a pay link. When the customer pays, the payment comes back to Money automatically.",
    powered: "Stripe, in test mode: no real money moves",
  },
  verifier: {
    what: "Closes a case only when the payments add up exactly to the invoice total, and keeps the proof.",
    powered: "Code, no AI: a case is never closed on a guess",
    limits: ["A sent message or a promise to pay never counts as paid"],
  },
};

// Brand marks for the two outside services on the board, drawn inline (no image requests).
const LOGOS: Partial<Record<NodeId, React.ReactNode>> = {
  calendar: (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
      <path fill="#fff" d="M18 6H6v12h12z" />
      <path fill="#EA4335" d="M18 24l6-6h-6z" />
      <path fill="#FBBC04" d="M24 6h-6v12h6z" />
      <path fill="#34A853" d="M18 18H6v6h12z" />
      <path fill="#188038" d="M0 18v4c0 1.1.9 2 2 2h4v-6z" />
      <path fill="#1967D2" d="M24 6V2c0-1.1-.9-2-2-2h-4v6z" />
      <path fill="#4285F4" d="M18 0H2C.9 0 0 .9 0 2v16h6V6h12z" />
      <text x="12" y="15.4" textAnchor="middle" fontSize="7.2" fontWeight="700" fill="#4285F4" fontFamily="Arial, Helvetica, sans-serif">31</text>
    </svg>
  ),
  stripe: (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
      <path fill="#fff" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" />
    </svg>
  ),
};
const Glyph = ({ id, n }: { id: NodeId; n: NodeDef }) => (
  <span className={`lf-glyph ${LOGOS[id] ? `logo logo-${id}` : ""}`} aria-hidden="true">{LOGOS[id] ?? n.glyph}</span>
);

const DESK_CHAIN: NodeId[] = ["call", "maya", "calendar", "booked", "confirmed"];
const MONEY_CHAIN: NodeId[] = ["intake", "collections", "customer", "disputes", "owner", "stripe", "verifier"];

// Where each front-desk event happens, and where its packet comes from.
const DESK_MAP: Record<string, { node: NodeId; from?: NodeId }> = {
  call: { node: "call" },
  maya: { node: "maya", from: "call" },
  calendar: { node: "calendar", from: "maya" },
  booked: { node: "booked", from: "maya" },
  verify: { node: "maya", from: "intake" },
  billing: { node: "disputes", from: "maya" },
  ended: { node: "maya", from: "call" },
  confirmed: { node: "confirmed", from: "booked" },
  invoice: { node: "intake", from: "confirmed" },
};
const ACTOR_NODE: Record<string, NodeId> = {
  intake: "intake", rules: "intake", collections: "collections", customer: "customer",
  disputes: "disputes", owner: "owner", stripe: "stripe", verifier: "verifier",
};
const ACTOR_NAME: Record<string, string> = {
  intake: "Intake", rules: "Rules", collections: "Collections agent", customer: "Customer",
  disputes: "Disputes agent", owner: "You", stripe: "Stripe", verifier: "Verifier",
};

// Wires, in a 1000 × 500 box (node x/y are % of it).
const P = (n: NodeId) => [NODES[n].x * 10, NODES[n].y * 5] as const;
function wire(a: NodeId, b: NodeId) {
  const [x1, y1] = P(a), [x2, y2] = P(b);
  if (a === "confirmed" && b === "intake") return `M ${x1} ${y1 + 34} C ${x1} 250, ${x1} 250, ${(x1 + x2) / 2} 250 S ${x2} 250, ${x2} ${y2 - 34}`;
  if (y1 === y2) {
    const far = Math.abs(MONEY_CHAIN.indexOf(b) - MONEY_CHAIN.indexOf(a)) > 1 || Math.abs(DESK_CHAIN.indexOf(b) - DESK_CHAIN.indexOf(a)) > 1;
    return far ? `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${y1 > 250 ? y1 + 110 : y1 - 110} ${x2} ${y2}` : `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  return `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;
}
const WIRES: { a: NodeId; b: NodeId; dashed?: boolean }[] = [
  ...DESK_CHAIN.slice(1).map((b, i) => ({ a: DESK_CHAIN[i], b })),
  ...MONEY_CHAIN.slice(1).map((b, i) => ({ a: MONEY_CHAIN[i], b })),
  { a: "confirmed", b: "intake" },
  { a: "maya", b: "disputes", dashed: true },
];

type Packet = { id: number; d: string; tone: string };
type LogItem = { key: string; at: number; node: NodeId; who: string; text: string };

const ago = (now: number, at: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

export default function LiveFlow() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [log, setLog] = useState<LogItem[]>([]);
  const [hot, setHot] = useState<Partial<Record<NodeId, number>>>({});
  const [last, setLast] = useState<Partial<Record<NodeId, string>>>({});
  const [packets, setPackets] = useState<Packet[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [down, setDown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const deskAfter = useRef(0);
  const moneySeq = useRef(-1);
  const caseAt = useRef<Record<string, NodeId>>({});
  const pid = useRef(0);

  useEffect(() => {
    let stop = false, timer = 0;
    const fire = (node: NodeId, from: NodeId | undefined, text: string, who: string, key: string, at: number) => {
      setHot((h) => ({ ...h, [node]: Date.now() }));
      setLast((l) => ({ ...l, [node]: text }));
      if (from && from !== node) {
        const id = ++pid.current;
        setPackets((p) => [...p, { id, d: wire(from, node), tone: NODES[node].tone }]);
        window.setTimeout(() => setPackets((p) => p.filter((x) => x.id !== id)), 1300);
      }
      setLog((l) => [{ key, at, node, who, text }, ...l.filter((x) => x.key !== key)].slice(0, 40));
    };
    const tick = async () => {
      try {
        const r = await fetch(`/api/live?after=${deskAfter.current}`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const f = (await r.json()) as Feed;
        if (stop) return;
        setDown(false);
        const first = moneySeq.current < 0;
        const items: { at: number; run: () => void; quiet: LogItem }[] = [];
        for (const e of f.desk) {
          deskAfter.current = Math.max(deskAfter.current, e.id);
          const m = DESK_MAP[e.node] ?? { node: "maya" as NodeId };
          const who = e.node === "invoice" || e.node === "confirmed" ? "FinanceOps" : e.node === "call" ? "Phone" : "Maya";
          const item: LogItem = { key: `d${e.id}`, at: e.at, node: m.node, who, text: e.text };
          items.push({ at: e.at, quiet: item, run: () => fire(m.node, m.from, e.text, who, item.key, e.at) });
        }
        for (const s of f.money?.recent ?? []) {
          if (s.seq <= moneySeq.current) continue;
          const node: NodeId = s.stage === "contacted" ? "collections" : s.stage === "payment_received" && s.actor === "customer" ? "customer" : ACTOR_NODE[s.actor] ?? "intake";
          // Money steps carry FinanceOps' SIMULATED time (fast-forwarded in demos, often years ahead). Show them
          // when they actually happened on this side: never later than now, so a call's money steps follow Maya's.
          const at = Math.min(Date.parse(s.created_at) || f.now, f.now);
          const item: LogItem = { key: `m${s.seq}`, at, node, who: ACTOR_NAME[s.actor] ?? s.actor, text: s.summary };
          items.push({
            at, quiet: item, run: () => {
              const from = caseAt.current[s.case_id];
              caseAt.current[s.case_id] = node;
              fire(node, from, s.summary, item.who, item.key, at);
              if (s.stage === "needs_you" && node !== "owner") window.setTimeout(() => fire("owner", node, "Waiting for your decision", "FinanceOps", `${item.key}n`, at), 700);
            },
          });
        }
        if (f.money) moneySeq.current = Math.max(moneySeq.current, f.money.cursor);
        items.sort((a, b) => a.at - b.at);
        if (first) {
          // History: list it quietly, remember where each customer is, animate nothing.
          for (const s of f.money?.recent ?? []) caseAt.current[s.case_id] = ACTOR_NODE[s.actor] ?? "intake";
          setLog(items.map((i) => i.quiet).reverse().slice(0, 40));
          setLast(Object.fromEntries(items.map((i) => [i.quiet.node, i.quiet.text])));
        } else {
          // New events play one after another so every handoff is visible.
          const shown = items.slice(-10);
          const quiet = items.slice(0, -10).map((i) => i.quiet);
          if (quiet.length) setLog((l) => [...quiet.reverse(), ...l].slice(0, 40));
          const gap = shown.length > 5 ? 380 : 650;
          shown.forEach((it, i) => window.setTimeout(it.run, i * gap));
        }
        setFeed(f);
      } catch {
        if (!stop) setDown(true);
      }
      if (!stop) timer = window.setTimeout(tick, 1500);
    };
    void tick();
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { stop = true; window.clearTimeout(timer); window.clearInterval(clock); };
  }, []);

  const active = feed?.active;
  const playing = !!feed?.clock?.playing;
  const [sel, setSel] = useState<NodeId | null>(null);
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSel(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel]);
  const [demoOn, setDemoOn] = useState<boolean | null>(null);
  const demo = demoOn ?? !!feed?.demoFlow;
  const [demoMsg, setDemoMsg] = useState<string | null>(null);

  // Demo mode: after a booking call, the booking is confirmed and invoiced and the whole money flow plays out here.
  async function toggleDemo() {
    const on = !demo;
    setDemoOn(on); setDemoMsg("Updating Maya…");
    const r = await fetch("/api/demo/flow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) }).catch(() => null);
    if (!r?.ok) { setDemoOn(!on); setDemoMsg("Couldn't change demo mode. Try again."); return; }
    setDemoMsg(null);
  }
  // Replay without calling: run the demo on the latest booking that's still waiting for confirmation.
  async function replayDemo() {
    setDemoMsg("Starting…");
    const r = await fetch("/api/demo/flow", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as { error?: string; invoiceId?: string };
    setDemoMsg(r?.ok && body.invoiceId ? `Running on invoice ${body.invoiceId}. Watch the money lane.` : body.error ?? "Couldn't start the demo.");
  }

  // "Run the flow": FinanceOps' one-click month (synthetic customers, the clock playing fast). A new seed each time,
  // because a seed that already ran adds nothing. "Pause" stops the clock.
  async function run() {
    setBusy(true); setRunError(null);
    try {
      const r = playing
        ? await fetch("/finance/api/demo/clock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pause" }) })
        : await fetch("/finance/api/demo/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seed: 1000 + Math.floor(Math.random() * 900000), customers: 4, months: 1, speed: 288, showcase: true }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { detail?: string }).detail || `FinanceOps ${r.status}`);
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Couldn't start the run.");
    } finally {
      setBusy(false);
    }
  }
  const stages = feed?.money?.stages ?? [];
  const needs = feed?.money?.cases.filter((c) => c.needs_owner).length ?? 0;
  const closed = stages.find((s) => s.id === "closed_verified")?.count ?? 0;
  const isHot = (n: NodeId) => (hot[n] ?? 0) > now - 2600 || (!!active && (n === "call" || n === "maya"));

  return (
    <div className="lf">
      <style>{CSS}</style>
      <header className="lf-head">
        <div>
          <p className="lf-kick"><span className="lf-live" aria-hidden="true" />Live</p>
          <h1>Every agent, working one flow</h1>
          <p className="lf-sub">The front desk answers and books. The money agents invoice, follow up and settle. You only decide.</p>
        </div>
        <div className="lf-status">
          {active ? (
            <div className="lf-oncall"><span className="lf-bars" aria-hidden="true"><i /><i /><i /><i /></span><b>On a call</b><span>{active.text}</span></div>
          ) : (
            <div className="lf-idle">Waiting for the next call</div>
          )}
          {down && <div className="lf-down">Reconnecting…</div>}
          <button type="button" className={`lf-run ${playing ? "on" : ""}`} onClick={run} disabled={busy || !feed?.money}>
            {playing ? "Pause" : busy ? "Starting…" : "▶ Run a month"}
          </button>
        </div>
      </header>

      {runError && <p className="lf-err" role="alert">{runError}</p>}
      {playing && <p className="lf-note">Running a simulated month: 4 customers (one forgets, one is short on cash, one says they already paid, one disputes), one day every 5 seconds. It stops by itself when every case is paid or waiting on you. Your real calls still show up live.</p>}
      <section className="lf-board" aria-label="Agent flow">
        <span className="lf-lane lf-lane-desk">Front desk</span>
        <span className="lf-lane lf-lane-money">Money</span>
        <svg viewBox="0 0 1000 500" preserveAspectRatio="none" className="lf-svg" aria-hidden="true">
          <defs>
            <filter id="lf-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" /></filter>
          </defs>
          {WIRES.map((w) => {
            const live = isHot(w.b) && isHot(w.a);
            return <path key={`${w.a}-${w.b}`} d={wire(w.a, w.b)} className={`lf-wire ${w.dashed ? "dashed" : ""} ${live ? "live" : ""}`} vectorEffect="non-scaling-stroke" />;
          })}
          {packets.map((p) => (
            <g key={p.id}>
              <circle r="11" fill={p.tone} opacity=".5" filter="url(#lf-glow)"><animateMotion dur="1.1s" path={p.d} fill="freeze" calcMode="spline" keySplines=".45 0 .2 1" keyTimes="0;1" /></circle>
              <circle r="5" fill="#fff"><animateMotion dur="1.1s" path={p.d} fill="freeze" calcMode="spline" keySplines=".45 0 .2 1" keyTimes="0;1" /></circle>
            </g>
          ))}
        </svg>
        <span className="lf-wire-label" style={{ left: "70%", top: "50%" }}>booking confirmed → invoice raised</span>
        <span className="lf-wire-label" style={{ left: "39%", top: "46%" }}>billing issue from a call</span>
        {(Object.keys(NODES) as NodeId[]).map((id) => {
          const n = NODES[id];
          return (
            <button type="button" key={id} className={`lf-node ${isHot(id) ? "hot" : ""} ${sel === id ? "sel" : ""}`} onClick={() => setSel(sel === id ? null : id)}
              aria-pressed={sel === id} aria-label={`${n.label}, ${n.kind}. Show what it does`}
              style={{ left: `${n.x}%`, top: `${n.y}%`, "--tone": n.tone } as React.CSSProperties}>
              <Glyph id={id} n={n} />
              <b>{n.label}</b>
              <em>{n.kind}</em>
              {last[id] && <span className="lf-last" title={last[id]}>{last[id]}</span>}
            </button>
          );
        })}
      </section>
      <div className="lf-foot">
        <p className="lf-hint">Click any box to see what that agent does, what powers it, and what it just did.</p>
        {/* Demo mode, kept quiet: a short booking script for Maya, and the whole money flow right after a booking call. */}
        <div className="lf-demo">
          {demoMsg && <span className="lf-demo-msg" role="status">{demoMsg}</span>}
          {demo && <button type="button" className="lf-link" onClick={replayDemo}>Replay</button>}
          <button type="button" role="switch" aria-checked={demo} className={`lf-switch ${demo ? "on" : ""}`} onClick={toggleDemo} disabled={!feed?.money}
            title="Demo mode: Maya asks only service, day and time, name and number, and the money flow plays out right after a booking call">
            <span className="lf-knob" aria-hidden="true" />Demo mode
          </button>
        </div>
      </div>

      {sel && (() => {
        const n = NODES[sel], info = AGENTS[sel];
        const recent = log.filter((l) => l.node === sel).slice(0, 5);
        return (
          <aside className="lf-panel" role="dialog" aria-modal="false" aria-labelledby="lf-panel-title" style={{ "--tone": n.tone } as React.CSSProperties}>
            <header className="lf-panel-head">
              <Glyph id={sel} n={n} />
              <div className="min-w-0 flex-1">
                <h2 id="lf-panel-title">{n.label}</h2>
                <p>{n.kind}</p>
              </div>
              <button type="button" className="lf-panel-x" onClick={() => setSel(null)} aria-label="Close">×</button>
            </header>
            <p className="lf-panel-what">{info.what}</p>
            <dl className="lf-panel-facts">
              <dt>Powered by</dt><dd>{info.powered}</dd>
              {info.limits && (<><dt>Guardrails</dt><dd><ul>{info.limits.map((l) => <li key={l}>{l}</li>)}</ul></dd></>)}
              {info.you && (<><dt>Your part</dt><dd>{info.you}</dd></>)}
            </dl>
            <h3>Just now</h3>
            {recent.length ? (
              <ol className="lf-panel-log">
                {recent.map((l) => <li key={l.key}><span>{l.text}</span><time>{ago(now, l.at)}</time></li>)}
              </ol>
            ) : <p className="lf-panel-empty">Nothing from {n.label} since this page opened. It lights up the moment it acts.</p>}
          </aside>
        );
      })()}

      <div className="lf-lower">
        <section className="lf-log" aria-label="Live log">
          <h2>Live log</h2>
          <ol>
            {log.length === 0 && <li className="lf-empty">Nothing yet. Call the number and watch it fill in.</li>}
            {log.map((l) => (
              <li key={l.key} style={{ "--tone": NODES[l.node].tone } as React.CSSProperties}>
                <span className="lf-dot" aria-hidden="true" />
                <b>{l.who}</b>
                <span className="lf-text">{l.text}</span>
                <time>{ago(now, l.at)}</time>
              </li>
            ))}
          </ol>
        </section>
        <section className="lf-side" aria-label="Where every invoice is">
          <h2>Where every invoice is</h2>
          <ul className="lf-stages">
            {stages.map((s) => (
              <li key={s.id} className={s.id === "needs_you" && s.count ? "warn" : s.id === "closed_verified" ? "done" : ""}>
                <span>{s.label}</span><b>{s.count}</b>
              </li>
            ))}
            {!feed?.money && <li className="lf-empty">FinanceOps isn&apos;t connected.</li>}
          </ul>
          <div className="lf-links">
            <Link href="/dashboard/decisions?tab=money" className="lf-btn primary">Needs your decision{needs ? ` · ${needs}` : ""}</Link>
            <Link href="/dashboard/cases?view=results" className="lf-btn">Completed{closed ? ` · ${closed}` : ""}</Link>
            <Link href="/dashboard/appointments" className="lf-btn">Appointments</Link>
          </div>
        </section>
      </div>
    </div>
  );
}

const CSS = `
.lf { display: flex; flex-direction: column; gap: 20px; padding: 28px 32px 40px; min-height: 100dvh; }
.lf-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; flex-wrap: wrap; }
.lf-head h1 { margin: 4px 0 6px; font-size: clamp(24px, 2.4vw, 34px); font-weight: 600; letter-spacing: -.02em; color: var(--ink); }
.lf-sub { margin: 0; color: var(--muted); font-size: 14px; max-width: 62ch; }
.lf-kick { margin: 0; display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: #f87171; }
.lf-live { width: 8px; height: 8px; border-radius: 50%; background: #ef4444; animation: lf-ping 1.6s ease-out infinite; }
.lf-status { display: flex; gap: 10px; align-items: center; }
.lf-oncall { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 12px; background: rgba(239,68,68,.12); border: 1px solid rgba(239,68,68,.35); color: var(--ink); font-size: 14px; }
.lf-oncall b { color: #f87171; font-weight: 600; } .lf-oncall span:last-child { color: var(--muted); }
.lf-bars { display: inline-flex; gap: 3px; align-items: center; height: 16px; } .lf-bars i { width: 3px; height: 100%; border-radius: 2px; background: #f87171; animation: lf-bar .9s ease-in-out infinite; }
.lf-bars i:nth-child(2) { animation-delay: .15s; } .lf-bars i:nth-child(3) { animation-delay: .3s; } .lf-bars i:nth-child(4) { animation-delay: .45s; }
.lf-idle, .lf-down { padding: 10px 16px; border-radius: 12px; border: 1px solid var(--rule); color: var(--muted); font-size: 14px; }
.lf-down { color: #fbbf24; }
.lf-run { height: 42px; padding: 0 18px; border-radius: 12px; border: 0; background: #34d399; color: #062b1e; font-size: 14px; font-weight: 600; cursor: pointer; }
.lf-run:hover { filter: brightness(1.08); } .lf-run:disabled { opacity: .5; cursor: default; }
.lf-run.on { background: var(--surface-2); color: var(--ink); border: 1px solid var(--rule); }
.lf-err { margin: 0; color: #f87171; font-size: 13px; } .lf-note { margin: 0; color: var(--muted); font-size: 13px; }
.lf-link { background: none; border: 0; padding: 0; font: inherit; font-weight: 650; color: var(--pen, #8b8cf8); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.lf-demo-msg { color: var(--ink, #fff); font-weight: 600; }

.lf-board { position: relative; aspect-ratio: 2 / 1; max-height: 58vh; width: 100%; border: 1px solid var(--rule); border-radius: 20px; overflow: hidden;
  background: radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--ink) 9%, transparent) 1px, transparent 0) 0 0 / 22px 22px, var(--surface-2); }
.lf-lane { position: absolute; left: 18px; font-size: 11px; font-weight: 600; color: var(--faint); letter-spacing: .02em; z-index: 1; }
.lf-lane-desk { top: 14px; } .lf-lane-money { top: calc(50% + 14px); }
.lf-svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.lf-wire { fill: none; stroke: color-mix(in srgb, var(--ink) 22%, transparent); stroke-width: 2; transition: stroke .3s; }
.lf-wire.dashed { stroke-dasharray: 5 6; }
.lf-wire.live { stroke: #22d3ee; stroke-dasharray: 8 8; animation: lf-flow .6s linear infinite; }
.lf-wire-label { position: absolute; transform: translate(-50%, -50%); padding: 2px 10px; border-radius: 99px; background: var(--surface-2); border: 1px solid var(--rule); font-size: 11px; color: var(--muted); z-index: 1; white-space: nowrap; }

.lf-node { position: absolute; transform: translate(-50%, -50%); width: clamp(92px, 11%, 140px); padding: 10px 10px 9px; border-radius: 14px; text-align: center; z-index: 2;
  background: var(--paper); border: 1px solid var(--rule); box-shadow: 0 6px 18px rgba(0,0,0,.18); transition: transform .3s cubic-bezier(.2,1.4,.4,1), border-color .3s, box-shadow .3s; }
.lf-node b { display: block; font-size: 13px; font-weight: 600; color: var(--ink); line-height: 1.2; }
.lf-node em { display: block; font-style: normal; font-size: 10.5px; color: var(--faint); margin-top: 2px; }
.lf-glyph { display: grid; place-items: center; width: 34px; height: 34px; margin: 0 auto 6px; border-radius: 10px; font-size: 12px; font-weight: 700; color: #0b0d17; background: var(--tone); }
.lf-last { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 6px; font-size: 10.5px; line-height: 1.3; color: var(--muted); }
button.lf-node { font: inherit; color: inherit; cursor: pointer; }
.lf-node:hover { border-color: color-mix(in srgb, var(--tone) 60%, var(--rule)); }
.lf-node:focus-visible { outline: 2px solid var(--tone); outline-offset: 3px; }
.lf-node.sel { border-color: var(--tone); box-shadow: 0 0 0 2px var(--tone); }
.lf-hint { margin: 0; font-size: 12.5px; color: var(--faint); }
.lf-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: -8px; }
.lf-demo { display: flex; align-items: center; gap: 12px; font-size: 12.5px; color: var(--faint); }
.lf-demo .lf-link { font-weight: 500; color: var(--muted); }
.lf-demo .lf-demo-msg { color: var(--muted); font-weight: 500; }
.lf-switch { display: inline-flex; align-items: center; gap: 8px; background: none; border: 0; padding: 0; font: inherit; color: var(--faint); cursor: pointer; }
.lf-switch:disabled { opacity: .5; cursor: default; }
.lf-switch .lf-knob { position: relative; width: 26px; height: 15px; border-radius: 99px; background: var(--rule); transition: background .15s; }
.lf-switch .lf-knob::after { content: ""; position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%; background: var(--surface, #fff); transition: transform .15s; }
.lf-switch.on { color: var(--muted); } .lf-switch.on .lf-knob { background: var(--muted); } .lf-switch.on .lf-knob::after { transform: translateX(11px); }
.lf-panel { position: fixed; top: 16px; right: 16px; bottom: 16px; width: min(380px, calc(100vw - 32px)); z-index: 60; overflow-y: auto; padding: 20px; border-radius: 18px;
  background: var(--sheet, #11131f); border: 1px solid var(--rule); box-shadow: 0 24px 60px rgba(0,0,0,.45); animation: lf-panel-in 220ms cubic-bezier(.2,.8,.2,1); }
@keyframes lf-panel-in { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
.lf-panel-head { display: flex; align-items: center; gap: 12px; padding-bottom: 14px; border-bottom: 1px solid var(--rule); }
.lf-panel-head .lf-glyph { margin: 0; flex-shrink: 0; }
.lf-panel-head h2 { margin: 0; font-size: 18px; font-weight: 650; color: var(--ink); }
.lf-panel-head p { margin: 2px 0 0; font-size: 13px; color: var(--muted); }
.lf-panel-x { width: 32px; height: 32px; border-radius: 9px; border: 1px solid var(--rule); background: transparent; color: var(--muted); font-size: 20px; line-height: 1; cursor: pointer; }
.lf-panel-x:hover { color: var(--ink); }
.lf-panel-what { margin: 16px 0 0; font-size: 14.5px; line-height: 1.55; color: var(--ink); }
.lf-panel-facts { margin: 16px 0 0; display: grid; gap: 4px; }
.lf-panel-facts dt { margin-top: 10px; font-size: 11px; font-weight: 650; letter-spacing: .07em; text-transform: uppercase; color: var(--faint); }
.lf-panel-facts dd { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink-2, var(--ink)); }
.lf-panel-facts ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
.lf-panel h3 { margin: 20px 0 8px; font-size: 11px; font-weight: 650; letter-spacing: .07em; text-transform: uppercase; color: var(--faint); }
.lf-panel-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.lf-panel-log li { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 10px; padding: 9px 11px; border-radius: 10px; background: var(--surface-2); font-size: 13px; line-height: 1.4; color: var(--ink); border-left: 3px solid var(--tone); }
.lf-panel-log time { color: var(--faint); font-size: 12px; white-space: nowrap; }
.lf-panel-empty { margin: 0; font-size: 13px; color: var(--muted); }
@media (max-width: 860px) { .lf-panel { top: auto; left: 0; right: 0; bottom: 0; width: auto; max-height: 72dvh; border-radius: 18px 18px 0 0; animation-name: lf-panel-up; } }
@keyframes lf-panel-up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .lf-panel { animation: none; } }
.lf-glyph.logo { padding: 6px; }
.lf-glyph.logo-calendar { background: #fff; padding: 5px; }
.lf-glyph.logo-stripe { background: #635bff; padding: 8px; }
.lf-node.hot { transform: translate(-50%, -50%) scale(1.07); border-color: var(--tone); box-shadow: 0 0 0 1px var(--tone), 0 0 28px color-mix(in srgb, var(--tone) 45%, transparent); }
.lf-node.hot .lf-glyph { animation: lf-ring 1.2s ease-out infinite; }

.lf-lower { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(260px, 1fr); gap: 20px; }
.lf-lower h2 { margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--muted); }
.lf-log, .lf-side { border: 1px solid var(--rule); border-radius: 16px; padding: 16px 18px; background: var(--paper); }
.lf-log ol { list-style: none; margin: 0; padding: 0; max-height: 300px; overflow: auto; }
.lf-log li { display: grid; grid-template-columns: 10px 128px minmax(0, 1fr) auto; gap: 10px; align-items: baseline; padding: 8px 0; border-top: 1px solid var(--rule); font-size: 13px; animation: lf-in .45s cubic-bezier(.2,1.2,.4,1) both; }
.lf-log li:first-child { border-top: 0; }
.lf-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--tone); align-self: center; }
.lf-log b { font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lf-text { color: var(--muted); } .lf-log time { font-size: 11.5px; color: var(--faint); font-variant-numeric: tabular-nums; white-space: nowrap; }
.lf-empty { color: var(--faint); font-size: 13px; display: block !important; }
.lf-stages { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 6px; }
.lf-stages li { display: flex; justify-content: space-between; padding: 7px 10px; border-radius: 9px; background: var(--surface-2); font-size: 13px; color: var(--muted); }
.lf-stages li b { color: var(--ink); font-variant-numeric: tabular-nums; }
.lf-stages li.warn { background: rgba(244,114,182,.14); color: var(--ink); } .lf-stages li.done b { color: #34d399; }
.lf-links { display: flex; flex-wrap: wrap; gap: 8px; }
.lf-btn { display: inline-flex; align-items: center; height: 34px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--rule); font-size: 13px; font-weight: 500; color: var(--ink); text-decoration: none; }
.lf-btn:hover { background: var(--surface-2); } .lf-btn.primary { background: var(--ink); color: var(--paper); border-color: var(--ink); }

@keyframes lf-ping { 0% { box-shadow: 0 0 0 0 rgba(239,68,68,.6); } 100% { box-shadow: 0 0 0 10px rgba(239,68,68,0); } }
@keyframes lf-bar { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1); } }
@keyframes lf-flow { to { stroke-dashoffset: -16; } }
@keyframes lf-ring { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--tone) 70%, transparent); } 100% { box-shadow: 0 0 0 14px transparent; } }
@keyframes lf-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
@media (max-width: 900px) { .lf { padding: 18px 16px 32px; } .lf-lower { grid-template-columns: 1fr; } .lf-board { aspect-ratio: auto; height: 520px; max-height: none; } .lf-node { width: 84px; padding: 8px 6px; } .lf-last, .lf-wire-label { display: none; } .lf-log li { grid-template-columns: 10px 96px minmax(0,1fr); } .lf-log time { display: none; } }
@media (prefers-reduced-motion: reduce) { .lf-wire.live, .lf-node.hot .lf-glyph, .lf-live, .lf-bars i { animation: none; } }
`;
