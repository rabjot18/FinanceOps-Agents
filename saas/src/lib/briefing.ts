import "server-only";
import { db } from "./db";
import { businessFor, saveBusiness, type Business } from "./auth";
import type { CallRow } from "./calls";
import { fmtTime, who } from "./callview";
import { emailAvailable, ownerAddress, sendEmail } from "./email";
import { financeAvailable } from "./finance";

// The morning briefing: the last 24 hours at the front desk (FinanceOps) and where the money stands (FinanceOps), with the
// few things that need the owner. Shown at the top of Today and emailed at 7am in the business's own time zone.

type Need = { who: string; why: string; href: string; tone: "urgent" | "money" | "call" };
export type Briefing = {
  dateLabel: string;
  headline: string;
  desk: { calls: number; booked: number; afterHours: number; callbacks: number; urgent: number; moneyCalls: number; invoiced: number };
  money: null | { currency: string; outstanding: number; overdue: number; openCases: number; awaitingYou: number; offline?: boolean };
  needs: Need[];
};

const DAY = 86_400_000;
const amount = (cents: number, cur: string) => `${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ${cur}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function financeGet<T>(path: string): Promise<T> {
  const res = await fetch((process.env.FINANCEOPS_URL || "").replace(/\/$/, "") + path, {
    headers: { Authorization: `Bearer ${process.env.FINANCEOPS_OWNER_TOKEN}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error(`FinanceOps ${res.status}`);
  return (await res.json()) as T;
}

type Attention = { approvals: { customer: string; case_id: string; outstanding_cents: number; action: { kind: string } }[]; escalations: { customer: string; escalation: { case_id: string; question: string } }[] };
type Summary = { currency: string; outstanding_cents: number; overdue_cents: number; open_cases: number; awaiting_owner: number };

export async function buildBriefing(b: Business, at = Date.now()): Promise<Briefing> {
  const tz = b.profile.timezone;
  const name = b.profile.receptionist.name || "Maya";
  const calls = db.prepare("SELECT * FROM calls WHERE business_id = ? AND started_at >= ? ORDER BY started_at DESC").all(b.id, at - DAY) as (CallRow & { invoiced_at?: number | null })[];
  const open = db.prepare("SELECT * FROM calls WHERE business_id = ? AND done = 0 AND (follow_up = 1 OR urgency = 'urgent') ORDER BY urgency = 'urgent' DESC, started_at DESC LIMIT 20").all(b.id) as CallRow[];
  const invoiced = (db.prepare("SELECT count(*) n FROM calls WHERE business_id = ? AND invoiced_at >= ?").get(b.id, at - DAY) as { n: number }).n;
  const real = calls.filter((c) => c.outcome !== "Spam");
  const desk = {
    calls: real.length,
    booked: real.filter((c) => c.outcome === "Booked" || c.outcome === "Order").length,
    afterHours: real.filter((c) => c.after_hours).length,
    callbacks: open.length,
    urgent: open.filter((c) => c.urgency === "urgent").length,
    moneyCalls: real.filter((c) => c.finance_status === "linked").length,
    invoiced,
  };

  const needs: Need[] = open.slice(0, 3).map((c) => ({
    who: who(c),
    why: `${c.urgency === "urgent" ? "Urgent. " : ""}${c.reason || c.summary || "Wants a call back"} (${fmtTime(c.started_at, tz)})`,
    href: `/dashboard/history?call=${c.id}`,
    tone: c.urgency === "urgent" ? "urgent" : "call",
  }));

  let money: Briefing["money"] = null;
  if (financeAvailable()) {
    try {
      const [s, a] = await Promise.all([financeGet<Summary>("/summary"), financeGet<Attention>("/attention")]);
      money = { currency: s.currency, outstanding: s.outstanding_cents, overdue: s.overdue_cents, openCases: s.open_cases, awaitingYou: s.awaiting_owner };
      const moneyNeeds: Need[] = [
        ...a.escalations.map((e) => ({ who: e.customer, why: e.escalation.question, href: `/dashboard/money/cases/${encodeURIComponent(e.escalation.case_id)}`, tone: "money" as const })),
        ...a.approvals.map((x) => ({ who: x.customer, why: `${x.action.kind.replace(/_/g, " ")} waiting for your OK · ${amount(x.outstanding_cents, s.currency)} owed`, href: `/dashboard/money/cases/${encodeURIComponent(x.case_id)}`, tone: "money" as const })),
      ];
      needs.splice(Math.min(needs.length, 2), 0, ...moneyNeeds.slice(0, 2));
    } catch {
      money = { currency: "", outstanding: 0, overdue: 0, openCases: 0, awaitingYou: 0, offline: true };
    }
  }

  const parts = [
    desk.calls ? `${name} took ${plural(desk.calls, "call")}${desk.booked ? `, ${desk.booked} booked or ordered` : ""}` : `No calls in the last day`,
    desk.callbacks ? `${plural(desk.callbacks, "caller")} waiting on you${desk.urgent ? ` (${desk.urgent} urgent)` : ""}` : "",
    money && !money.offline ? (money.outstanding ? `${amount(money.outstanding, money.currency)} still owed${money.overdue ? `, ${amount(money.overdue, money.currency)} overdue` : ""}` : "nothing owed") : "",
    money && !money.offline && money.awaitingYou ? `${plural(money.awaitingYou, "money decision")} for you` : "",
  ].filter(Boolean);
  return {
    dateLabel: new Date(at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: tz }),
    headline: parts.join(". ") + ".",
    desk,
    money,
    needs: needs.slice(0, 5),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function briefingEmail(b: Business, br: Briefing) {
  const app = process.env.APP_URL ?? "";
  const stat = (n: string, label: string) => `<td style="padding:12px 14px;border:1px solid #e3e6ec;border-radius:10px;background:#f8f9fb;width:50%"><div style="font-size:20px;font-weight:700;color:#121826">${esc(n)}</div><div style="font-size:12.5px;color:#5f687b;margin-top:2px">${esc(label)}</div></td>`;
  const deskRows = `<tr>${stat(String(br.desk.calls), "calls in the last day")}<td style="width:8px"></td>${stat(String(br.desk.callbacks), `waiting on you${br.desk.urgent ? `, ${br.desk.urgent} urgent` : ""}`)}</tr>`;
  const moneyRows = br.money && !br.money.offline
    ? `<tr>${stat(amount(br.money.outstanding, br.money.currency), `owed${br.money.overdue ? `, ${amount(br.money.overdue, br.money.currency)} overdue` : ""}`)}<td style="width:8px"></td>${stat(String(br.money.awaitingYou), "money decisions for you")}</tr>`
    : "";
  const needs = br.needs.map((n) => `<tr><td style="padding:10px 0;border-top:1px solid #e3e6ec"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${n.tone === "urgent" ? "#c2261c" : n.tone === "money" ? "#b45309" : "#4f46e5"};margin-right:8px"></span><b>${esc(n.who)}</b><div style="font-size:13.5px;color:#5f687b;margin:2px 0 0 16px">${esc(n.why)}</div></td></tr>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f8;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#121826">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ec;border-radius:14px;overflow:hidden">
<tr><td style="background:linear-gradient(135deg,#4f46e5,#4338ca);color:#ffffff;padding:16px 20px"><div style="font-size:12.5px;opacity:.85">FinanceOps · ${esc(b.profile.name)}</div><div style="font-size:18px;font-weight:700;margin-top:2px">Your morning briefing, ${esc(br.dateLabel)}</div></td></tr>
<tr><td style="padding:20px">
<p style="font-size:15.5px;line-height:1.5;margin:0 0 16px">${esc(br.headline)}</p>
<div style="font-size:11.5px;font-weight:700;letter-spacing:.06em;color:#858ea2;text-transform:uppercase;margin:4px 0 8px">Front desk</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${deskRows}</table>
${moneyRows ? `<div style="font-size:11.5px;font-weight:700;letter-spacing:.06em;color:#858ea2;text-transform:uppercase;margin:16px 0 8px">Money</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${moneyRows}</table>` : ""}
${needs ? `<div style="font-size:11.5px;font-weight:700;letter-spacing:.06em;color:#858ea2;text-transform:uppercase;margin:18px 0 4px">Needs you</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14.5px">${needs}</table>` : `<p style="font-size:14.5px;color:#047857;margin:16px 0 0;font-weight:600">Nothing is waiting on you.</p>`}
<p style="margin:20px 0 0"><a href="${esc(app)}/dashboard" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 16px;border-radius:9px;font-weight:600;font-size:14px">Open FinanceOps</a></p>
</td></tr></table>
<p style="font-size:12px;color:#5f687b;margin-top:12px">Sent every morning at 7. Turn it off in FinanceOps under Receptionist.</p>
</td></tr></table></body></html>`;
  const text = [`Your morning briefing, ${br.dateLabel}`, "", br.headline, "", ...br.needs.map((n) => `- ${n.who}: ${n.why}`), "", `Open FinanceOps: ${app}/dashboard`].join("\n");
  return { subject: `Your morning: ${br.headline}`.slice(0, 140), html, text };
}

export async function sendBriefing(b: Business): Promise<string> {
  const to = ownerAddress(b);
  if (!emailAvailable() || !to) throw new Error("Email isn't set up yet.");
  const m = briefingEmail(b, await buildBriefing(b));
  await sendEmail({ to, ...m });
  return to;
}

// Called every few minutes by the server (src/instrumentation.ts): sends each business its briefing once a day,
// the first time it's past 7am in that business's time zone. Off when the owner turned it off.
let running = false;
export async function briefingTick(at = Date.now()) {
  if (running || !emailAvailable()) return;
  running = true;
  try {
    const rows = db.prepare("SELECT user_id, briefing_sent_on FROM businesses WHERE onboarding_step = 'done'").all() as { user_id: string; briefing_sent_on: string | null }[];
    for (const r of rows) {
      const b = businessFor(r.user_id);
      if (b.profile.briefing === false) continue;
      const tz = b.profile.timezone;
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(at);
      const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(at));
      if (hour < 7 || r.briefing_sent_on === today) continue;
      saveBusiness(b.id, { briefing_sent_on: today }); // claim first: one send per day even if this fails
      await sendBriefing(b).catch((e) => console.error(`morning briefing for ${b.id} failed:`, e instanceof Error ? e.message : e));
    }
  } finally {
    running = false;
  }
}
