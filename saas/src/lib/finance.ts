import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { liveEvent } from "./live";

// FinanceOps ↔ FinanceOps (the money agents). Server-side only: the owner token never leaves this process.
// Two jobs: answer a caller's account and billing questions from live invoices (lookup_account), and, after a call about money,
// post what the caller said onto the matching invoice's case so the finance agents re-investigate it.

type CaseSummary = {
  id: string; invoice_id: string; customer: string; state: string;
  total_cents: number; outstanding_cents: number; currency: string;
  due_at: string | null; days_overdue: number | null; needs_owner: boolean; updated_at: string;
  disputed?: boolean;
};

const base = () => (process.env.FINANCEOPS_URL || "").replace(/\/$/, "");
export const financeAvailable = () => Boolean(base() && process.env.FINANCEOPS_OWNER_TOKEN);

async function finance<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(base() + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.FINANCEOPS_OWNER_TOKEN}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`FinanceOps ${res.status}: ${(data as { detail?: unknown }).detail ?? "request failed"}`);
  return data as T;
}

// FinanceOps' recorded flow (every case's stage and the latest steps), for the live flow board.
export type FlowStepOut = { seq: number; case_id: string; stage: string; actor: string; summary: string; created_at: string };
export type FlowOutData = {
  stages: { id: string; label: string; count: number }[];
  cases: { case_id: string; invoice_id: string; customer: string; stage: string; actor: string; needs_owner: boolean; outstanding_cents: number; total_cents: number }[];
  recent: FlowStepOut[];
  cursor: number;
};
export const financeFlow = () => finance<FlowOutData>("GET", "/flow");
export const financeClock = () => finance<{ playing: boolean; speed: number; now: string }>("GET", "/demo/clock");

// FinanceOps' "Run the flow" month for the plumbing company invents households with a phone number each.
// Give every one of them the booking they would have made on the phone, so the receptionist and FinanceOps
// know the same customers: Maya can verify them by name + phone and read their invoice, and Appointments
// shows the job. Only synthetic plumbing invoices (INV-R…, "(synthetic)", a "Customer phone:" line) qualify.
let demoSyncAt = 0;
export async function syncDemoCustomers(b: { id: string; profile: { timezone: string } }): Promise<number> {
  if (!financeAvailable() || Date.now() - demoSyncAt < 8_000) return 0;
  demoSyncAt = Date.now();
  const flow = await financeFlow().catch(() => null);
  if (!flow) return 0;
  const have = new Set((db.prepare("SELECT invoice_id FROM calls WHERE business_id = ? AND invoice_id IS NOT NULL").all(b.id) as { invoice_id: string }[]).map((r) => r.invoice_id));
  let added = 0;
  for (const c of flow.cases) {
    if (!/^INV-R\d+-\d+$/.test(c.invoice_id) || have.has(c.invoice_id) || !/\(synthetic\)\s*$/i.test(c.customer)) continue;
    const w = await finance<{ evidence: { body: string }[]; invoice: { customer_phone?: string | null } }>("GET", `/cases/${encodeURIComponent(c.case_id)}/workspace`).catch(() => null);
    const text = (w?.evidence ?? []).map((e) => e.body).join("\n");
    const service = text.match(/Service: ([^.\n]+)\./)?.[1]?.trim();
    const phone = w?.invoice.customer_phone || text.match(/Customer phone: (\+?\d{10,12})/)?.[1];
    if (!service || !phone) continue; // another company's synthetic customer, or not ready yet
    const name = c.customer.replace(/\s*\(synthetic\)\s*$/i, "").trim();
    const called = Date.now() - 3 * 86_400_000 + Math.floor(Math.random() * 6) * 3_600_000;
    const visit = new Date(called + 86_400_000).toLocaleString("en-US", { weekday: "long", hour: "numeric", timeZone: b.profile.timezone || "America/Toronto" });
    const when = `${visit.replace(/^(\w+),? /, "$1 at ")}`;
    db.prepare(`INSERT OR IGNORE INTO calls (id, business_id, started_at, duration_ms, call_type, from_number, caller_name, reason, summary, outcome,
        urgency, after_hours, follow_up, done, appointment_time, service, analysis_json, status, invoice_id, invoiced_at, confirm_status)
      VALUES (?, ?, ?, ?, 'phone_call', ?, ?, ?, ?, 'Booked', 'normal', 0, 0, 1, ?, ?, ?, 'ended', ?, ?, 'confirmed')`).run(
      `demo-${c.invoice_id}`, b.id, called, 95_000 + Math.floor(Math.random() * 90_000), phone, name, `Book ${service}`,
      `Synthetic demo customer. ${name} called to book ${service}; the visit was confirmed, the job done and invoiced (${c.invoice_id}).`,
      when, service, JSON.stringify({ caller_name: name, callback_number: phone, service_requested: service, appointment_time: when }),
      c.invoice_id, Date.now());
    added++;
  }
  return added;
}

const findCases = (q: string) => finance<{ cases: CaseSummary[] }>("GET", `/cases?q=${encodeURIComponent(q.trim().slice(0, 100))}&limit=5`).then((r) => r.cases);

const money = (cents: number, currency: string) =>
  `${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
const STATUS: Record<string, string> = {
  resolved: "paid in full", closed: "paid in full", disputed: "under review with our team",
};
function describe(c: CaseSummary) {
  // Overdue is counted on the real calendar: FinanceOps' demo clock can be fast-forwarded ("Run the month"),
  // and a caller must hear today's truth.
  const late = c.due_at ? Math.floor((Date.now() - Date.parse(c.due_at)) / 86_400_000) : null;
  const status = c.outstanding_cents === 0 ? "paid in full"
    : c.disputed ? "disputed: reminders are paused while the owner reviews it"
    : STATUS[c.state] ?? (late !== null && late > 0 ? `${late} day${late === 1 ? "" : "s"} overdue` : c.due_at ? "not due yet" : "open");
  return {
    invoice: c.invoice_id,
    customer: c.customer.replace(/\s*\(synthetic\)\s*$/i, ""), // Money's test-data label isn't read out on calls
    total: money(c.total_cents, c.currency),
    still_owing: money(c.outstanding_cents, c.currency),
    due: c.due_at ? c.due_at.slice(0, 10) : null,
    status,
  };
}

// ───────── lookup_account: the caller's bookings and invoices, after checking who they are ─────────
// Who: the phone number they booked with (caller ID when the network passes it, or the number they say) must match
// a call this business has on file, AND the name they give must match the name on that account. Or an invoice number
// plus the matching name. Nothing is shared on a name alone.
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);
function close(a: string, b: string) { // small spelling slips from speech-to-text ("Hargon" for "Hargun")
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2 || Math.min(a.length, b.length) < 3) return false;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length] <= (Math.min(a.length, b.length) >= 6 ? 2 : 1);
}
const words = (s: string) => s.toLowerCase().replace(/\(synthetic\)/g, "").split(/[^a-z\u00c0-\u024f]+/).filter((w) => w.length >= 2);
// Initials-only names ("C M", "C. M.") match only the same initials, in order (the phone number is still required).
const initials = (s: string) => s.toLowerCase().replace(/\(synthetic\)/g, "").split(/[^a-zÀ-ɏ]+/).filter(Boolean);
export const nameMatches = (said: string, onFile: string) => {
  if (words(said).some((w) => words(onFile).some((f) => close(w, f)))) return true;
  const a = initials(said), b = initials(onFile);
  const allInitials = (x: string[]) => x.length > 0 && x.every((t) => t.length === 1);
  return allInitials(b) && a.length === b.length && a.every((t, i) => t[0] === b[i]);
};

type AccountCall = { id: string; started_at: number; caller_name: string | null; from_number: string | null; appointment_time: string | null; service: string | null; outcome: string | null; invoice_id: string | null; analysis_json: string | null };
const analysed = (c: AccountCall) => { try { return (JSON.parse(c.analysis_json || "{}") as { custom_analysis_data?: Record<string, unknown> }).custom_analysis_data ?? {}; } catch { return {}; } };

async function caseFor(invoiceId: string): Promise<CaseSummary | null> {
  const [cases, inv] = await Promise.all([
    findCases(invoiceId),
    finance<{ disputed?: boolean | number }>("GET", `/invoices/${encodeURIComponent(invoiceId)}`).catch(() => null),
  ]);
  const c = cases.find((x) => x.invoice_id.toLowerCase() === invoiceId.toLowerCase());
  return c ? { ...c, disputed: Boolean(inv?.disputed) } : null;
}

// Guardrail: a caller gets two failed identity checks per call; after that Maya only takes a message.
const FAIL_LIMIT = 2;
const failures = new Map<string, number>(); // call ID → failed checks (in memory; calls are short)
const failed = (callId: string | undefined) => { if (callId) failures.set(callId, (failures.get(callId) ?? 0) + 1); if (failures.size > 2000) failures.clear(); };
const lockedOut = (callId: string | undefined) => Boolean(callId && (failures.get(callId) ?? 0) >= FAIL_LIMIT);
const LOCKED = { ok: false, verified: false, message: "Too many details didn't match. Don't look anything else up on this call and don't say what was or wasn't found: take a message for the accounts team." };

type Verified = { name: string; mine: AccountCall[]; invoiceIds: string[]; via: "phone" | "invoice" };
// Who is calling? The phone number they booked with (caller ID or said aloud) must match a call on file AND the name
// must match that account; or an invoice number plus the matching name. Returns the account, or a reply for Maya.
async function verifyCaller(businessId: string, args: Record<string, unknown>, callerNumber?: string | null, callId?: string): Promise<Verified | Record<string, unknown>> {
  if (lockedOut(callId)) return LOCKED;
  const name = String(args.customer_name ?? "").trim();
  const invoice = String(args.invoice_number ?? "").trim().toUpperCase();
  const numbers = new Set([digits(callerNumber), digits(args.phone_number)].filter((n) => n.length === 10));
  if (!numbers.size && invoice.length < 3) return { ok: false, message: "Ask for the phone number they booked with (or their invoice number) and their name, then try again." };
  if (!name) return { ok: false, message: "Ask for their name first, then try again." };
  const calls = db.prepare("SELECT id, started_at, caller_name, from_number, appointment_time, service, outcome, invoice_id, analysis_json FROM calls WHERE business_id = ? ORDER BY started_at DESC LIMIT 500")
    .all(businessId) as AccountCall[];
  const onLine = numbers.size ? calls.filter((c) => numbers.has(digits(c.from_number)) || numbers.has(digits(analysed(c).callback_number))) : [];
  // Only the records booked under the caller's own name: a shared number never opens someone else's account.
  const mine = onLine.filter((c) => nameMatches(name, String(c.caller_name || analysed(c).caller_name || "")));
  const onFile = [...new Set(mine.map((c) => String(c.caller_name || analysed(c).caller_name || "").trim()).filter(Boolean))];
  if (mine.length && onFile.length) // a number alone, with no name on file, is not enough
    return { name: onFile[0] ?? name, mine, invoiceIds: [...new Set(mine.map((c) => c.invoice_id).filter((x): x is string => Boolean(x)))], via: "phone" };
  if (invoice.length >= 3) {
    const owned = calls.some((c) => (c.invoice_id ?? "").toUpperCase() === invoice); // only this business's invoices
    const c = owned ? await caseFor(invoice) : null;
    if (c && nameMatches(name, c.customer)) return { name: c.customer.replace(/\s*\(synthetic\)\s*$/i, ""), mine: [], invoiceIds: [c.invoice_id], via: "invoice" };
  }
  failed(callId);
  if (lockedOut(callId)) return LOCKED;
  // The same words whether the number is unknown or the name is wrong: never hint at what is on file.
  return { ok: false, verified: false, message: "Those details don't match an account. Ask them to check the name and the number they booked with (or the invoice number) once more; otherwise take a message for the accounts team." };
}
const isVerified = (v: Verified | Record<string, unknown>): v is Verified => Array.isArray((v as Verified).invoiceIds);

export async function lookupAccount(businessId: string, args: Record<string, unknown>, callerNumber?: string | null, callId?: string): Promise<Record<string, unknown>> {
  if (!financeAvailable()) return { ok: false, message: "Billing isn't connected. Take a message for the accounts team." };
  try {
    const v = await verifyCaller(businessId, args, callerNumber, callId);
    if (!isVerified(v)) return v;
    const bookings = v.mine.filter((c) => c.appointment_time || c.service).slice(0, 5).map((c) => ({
      service: c.service || analysed(c).service_requested || null,
      requested_time: c.appointment_time || analysed(c).appointment_time || null,
      booked_on: new Date(c.started_at).toISOString().slice(0, 10),
      invoice: c.invoice_id,
    }));
    const invoices = (await Promise.all(v.invoiceIds.slice(0, 5).map(caseFor))).filter((c): c is CaseSummary => Boolean(c)).map(describe);
    return {
      ok: true, verified: true, name: v.name, bookings, invoices,
      message: invoices.length
        ? "Identity checked. Share these details plainly: amounts in words, what's still owing, the due date, and whether it's paid. If they want to pay, the payment link is in their invoice email. If they dispute a charge, promise a payment date or say they've already paid, use record_billing_issue. Don't promise discounts, extensions or refunds."
        : "Identity checked. They have no invoices yet; tell them their bookings, and that an invoice comes once the booking is confirmed.",
    };
  } catch (e) {
    console.error("lookup_account failed:", e instanceof Error ? e.message : e);
    return { ok: false, message: "Billing can't be reached right now. Take a message for the accounts team." };
  }
}

// record_billing_issue: a verified caller disputes a charge, promises a payment date, says they've already paid, or
// raises another billing point. Written to the invoice's case in Money straight away: a dispute stops reminders and
// goes to the owner (Disputes agent); anything else is evidence the collections agent re-plans on. Never changes money.
const KINDS: Record<string, string> = {
  dispute: "disputes the charge", promise_to_pay: "promises to pay", already_paid: "says it's already paid", other: "raises a billing question",
};
export async function recordBillingIssue(businessId: string, args: Record<string, unknown>, callerNumber?: string | null, callId?: string, agentName = "Maya"): Promise<Record<string, unknown>> {
  if (!financeAvailable()) return { ok: false, message: "Billing isn't connected. Take a message for the accounts team." };
  const kind = KINDS[String(args.kind ?? "")] ? String(args.kind) : "other";
  const details = String(args.details ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (details.length < 3) return { ok: false, message: "Ask them what happened, in their own words, then try again." };
  try {
    const v = await verifyCaller(businessId, args, callerNumber, callId);
    if (!isVerified(v)) return v;
    const cases = (await Promise.all(v.invoiceIds.map(caseFor))).filter((c): c is CaseSummary => Boolean(c));
    const want = String(args.invoice_number ?? "").trim().toUpperCase();
    const open = cases.filter((c) => c.outstanding_cents > 0);
    const pick = want ? cases.find((c) => c.invoice_id.toUpperCase() === want) : open.length === 1 ? open[0] : cases.length === 1 ? cases[0] : undefined;
    if (!pick) return cases.length
      ? { ok: false, message: `They have more than one invoice (${cases.map((c) => c.invoice_id).join(", ")}). Ask which one, then try again with invoice_number.` }
      : { ok: false, message: "They have no invoice on file yet. Take a message for the accounts team instead." };
    if (kind !== "dispute" && pick.outstanding_cents === 0)
      return { ok: true, message: "That invoice is already paid in full. Tell them so; nothing more is needed." };

    const when = new Date().toISOString().replace("T", " ").slice(0, 16);
    const promised = String(args.promised_date ?? "").trim().slice(0, 40);
    const body = [
      `Phone call answered by ${agentName} (FinanceOps receptionist), ${when} UTC. Identity checked by ${v.via === "phone" ? "name and phone number on file" : "name and invoice number"}.`,
      `The caller (${v.name}) ${KINDS[kind]}${kind === "promise_to_pay" && promised ? ` on ${promised}` : ""}.`,
      `In their words: "${details}"`,
      "This is the caller's own account, recorded from a phone call; verify it against payments and records before acting.",
    ].join("\n");
    const evidenceId = `pulse-live-${(callId ?? "call").replace(/[^A-Za-z0-9]/g, "").slice(-10)}-${createHash("sha1").update(kind + details).digest("hex").slice(0, 8)}`;
    if (kind === "dispute") await finance("POST", `/invoices/${encodeURIComponent(pick.invoice_id)}/disputes`, { evidence_id: evidenceId, body });
    else await finance("POST", `/invoices/${encodeURIComponent(pick.invoice_id)}/replies`, { evidence_id: evidenceId, body });
    if (callId) db.prepare("INSERT OR IGNORE INTO live_billing (call_id, evidence_id, invoice_id, case_id, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(callId, evidenceId, pick.invoice_id, pick.id, kind, Date.now());
    return {
      ok: true, recorded: kind, invoice: pick.invoice_id,
      message: kind === "dispute"
        ? "Recorded. Tell them their dispute is noted, reminders on this invoice are paused, and the owner will review it and get back to them. Don't promise a refund or a change to the bill."
        : kind === "promise_to_pay"
          ? "Recorded. Thank them and confirm the date; say the team will look out for the payment. Don't offer an extension beyond what they said."
          : kind === "already_paid"
            ? "Recorded. Thank them; say the team will check it against payments received and may ask for a receipt or reference. Don't say the payment has arrived."
            : "Recorded. Say the accounts team has it and will get back to them.",
    };
  } catch (e) {
    console.error("record_billing_issue failed:", e instanceof Error ? e.message : e);
    return { ok: false, message: "Billing can't be reached right now. Take a message for the accounts team with what they said." };
  }
}

// After a call is analysed: if the caller talked about money, post their words onto the matching invoice's case.
// Runs once per call (finance_status is set either way). Ambiguous or unknown customers are left for the owner.
type CallRow = { id: string; started_at: number; caller_name: string | null; from_number: string | null; summary: string | null; analysis_json: string | null; finance_status: string | null };
export async function linkMoneyCall(businessId: string, callId: string, agentName = "Maya"): Promise<void> {
  if (!financeAvailable()) return;
  const c = db.prepare("SELECT id, started_at, caller_name, from_number, summary, analysis_json, finance_status FROM calls WHERE id = ? AND business_id = ?")
    .get(callId, businessId) as CallRow | undefined;
  if (!c || c.finance_status) return;
  let data: Record<string, unknown> = {};
  try { data = (JSON.parse(c.analysis_json || "{}") as { custom_analysis_data?: Record<string, unknown> }).custom_analysis_data ?? {}; } catch {}
  const set = (status: string, invoice?: string, caseId?: string): void => {
    db.prepare("UPDATE calls SET finance_status = ?, finance_invoice_id = ?, finance_case_id = ? WHERE id = ?").run(status, invoice ?? null, caseId ?? null, c.id);
  };
  if (data.about_money !== true && data.about_money !== "true") return set("not_money");
  const live = db.prepare("SELECT invoice_id, case_id FROM live_billing WHERE call_id = ? ORDER BY created_at DESC LIMIT 1").get(c.id) as { invoice_id: string; case_id: string } | undefined;
  if (live) return set("linked", live.invoice_id, live.case_id); // Maya already wrote it to the case during the call

  const ref = String(data.invoice_reference ?? "").trim();
  const name = String(data.caller_name ?? c.caller_name ?? "").trim();
  try {
    // First the caller's own invoices: earlier calls to this business from the same number (caller ID or the
    // callback number they gave) that were invoiced, with a matching name.
    const nums = new Set([digits(c.from_number), digits(data.callback_number)].filter((n) => n.length === 10));
    const own = nums.size ? (db.prepare("SELECT caller_name, from_number, invoice_id, analysis_json FROM calls WHERE business_id = ? AND invoice_id IS NOT NULL").all(businessId) as AccountCall[])
      .filter((r) => (nums.has(digits(r.from_number)) || nums.has(digits(analysed(r).callback_number))) && (!name || !r.caller_name || nameMatches(name, r.caller_name))) : [];
    let matches = (await Promise.all([...new Set(own.map((r) => r.invoice_id!))].map(caseFor))).filter((x): x is CaseSummary => Boolean(x));
    if (!matches.length && ref.length >= 3) matches = await findCases(ref);
    if (!matches.length && name.length >= 3) matches = await findCases(name);
    const open = matches.filter((m) => m.outstanding_cents > 0);
    const pick = matches.length === 1 ? matches[0] : open.length === 1 ? open[0] : null;
    if (!pick) return set(matches.length ? "ambiguous" : "no_match");

    const said = String(data.money_statement ?? "").trim();
    const when = new Date(c.started_at).toISOString().replace("T", " ").slice(0, 16);
    const body = [
      `Phone call answered by ${agentName} (FinanceOps receptionist), ${when} UTC.`,
      `Caller: ${name || "unknown"}${c.from_number ? `, ${c.from_number}` : ""}.`,
      said && `What the caller said about this invoice: "${said}"`,
      c.summary && `Call summary: ${c.summary}`,
      "This is the caller's own account of events, recorded from a phone call; verify it against payments and records.",
    ].filter(Boolean).join("\n");
    await finance("POST", `/invoices/${encodeURIComponent(pick.invoice_id)}/replies`, {
      evidence_id: `pulse-call-${c.id}`.replace(/[^A-Za-z0-9_.:-]/g, "-").slice(0, 64),
      body: body.slice(0, 10_000),
    });
    set("linked", pick.invoice_id, pick.id);
  } catch (e) {
    console.error("linking a money call failed:", e instanceof Error ? e.message : e); // left unset: retried on the next sync
  }
}

// ───────── Bookings → invoices ─────────

// The price for a booked service, read from the business's price list ("$68 · 60 min", "from $220", "₹ 1260").
// Matches the service the caller asked for against item names, either way round; returns null when unsure.
// `sameCurrency` is false when the price list is in a different currency from FinanceOps' invoices (e.g. ₹ vs CAD),
// so the amount isn't pre-filled with a number that means something else.
export function priceFor(service: string | null, catalog: { name: string; price?: string }[], invoiceCurrency = "CAD"): { cents: number; label: string; item: string; sameCurrency: boolean } | null {
  const want = (service ?? "").toLowerCase().trim();
  if (want.length < 3) return null;
  // Compare words only, so "furnace tune up", "Furnace tune-up" and "furnace-tuneup" all find the same service.
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const squash = (s: string) => norm(s).replace(/ /g, "");
  const w = norm(want);
  const hit = catalog.find((i) => i.price && (w.includes(norm(i.name)) || norm(i.name).includes(w) || squash(want).includes(squash(i.name)) || squash(i.name).includes(squash(want))));
  const m = hit?.price?.replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!hit || !m) return null;
  const label = hit.price!;
  const foreign = /₹|rs\.?\s|inr|€|eur|£|gbp|¥|aed/i.test(label);
  const dollars = /\$|cad|usd/i.test(label) || !foreign;
  const sameCurrency = !foreign && (dollars ? ["CAD", "USD", "AUD"].includes(invoiceCurrency) : true);
  return { cents: Math.round(Number(m[1]) * 100), label, item: hit.name, sameCurrency };
}

export type InvoiceIn = { invoiceId: string; customer: string; totalCents: number; dueAt: string; email?: string; phone?: string; note: string };
export async function raiseInvoice(i: InvoiceIn) {
  return finance<{ id: string; customer: string; total_cents: number; currency: string; due_at: string | null; case_id?: string | null }>("POST", "/invoices", {
    invoice_id: i.invoiceId, customer: i.customer, total_cents: i.totalCents, due_at: i.dueAt,
    ...(i.email ? { contact_email: i.email } : {}), ...(i.phone ? { contact_phone: i.phone } : {}), completion_note: i.note,
  });
}

// ───────── Owner edits to an invoice (from Appointments) ─────────
type InvoiceFigures = { id: string; total_cents: number; settled_cents: number; outstanding_cents: number; disputed: boolean };
export const PAYMENT_METHODS = ["cash", "e-transfer", "card", "cheque", "bank transfer", "other"] as const;
export async function recordPayment(invoiceId: string, p: { amountCents: number; method: string; reference?: string; note?: string }) {
  const id = `${Date.now().toString(36)}-${createHash("sha1").update(invoiceId + p.amountCents + p.method + (p.reference ?? "")).digest("hex").slice(0, 6)}`;
  return finance<InvoiceFigures>("POST", `/invoices/${encodeURIComponent(invoiceId)}/payments`, {
    payment_id: id, amount_cents: p.amountCents, method: p.method,
    ...(p.reference ? { reference: p.reference.slice(0, 100) } : {}), ...(p.note ? { note: p.note.slice(0, 500) } : {}),
  });
}
export async function amendInvoice(invoiceId: string, totalCents: number, reason: string) {
  return finance<InvoiceFigures>("POST", `/invoices/${encodeURIComponent(invoiceId)}/amendments`, {
    amendment_id: `${Date.now().toString(36)}-${totalCents}`, total_cents: totalCents, reason: reason.slice(0, 500),
  });
}

// ───────── Confirmed bookings → invoices (automatic) ─────────
// When the owner confirms a booking (the tick in Appointments), raise its invoice from the price list, so Money's
// follow-ups start without another click. Skipped (left for the manual Invoice button) when the setting is off,
// it's already invoiced, there's no name, or no price in the invoice's currency.
type BookingRow = { id: string; started_at: number; caller_name: string | null; from_number?: string | null; service: string | null; appointment_time: string | null; reason: string | null; outcome: string | null; invoice_id?: string | null; analysis_json?: string | null };
export async function invoiceBooking(
  b: { id: string; profile: { timezone: string; receptionist: { name?: string } } },
  c: BookingRow, o: { customer: string; totalCents: number; dueDays?: number; dueAt?: string; email?: string; how: "manual" | "auto" | "demo" },
) {
  const day = new Date().toLocaleDateString("en-CA", { timeZone: b.profile.timezone });
  const invoiceId = `PUL-${day.replace(/-/g, "").slice(2)}-${c.id.replace(/[^A-Za-z0-9]/g, "").slice(-6).toUpperCase()}`;
  const service = [c.service, c.appointment_time].filter(Boolean).join(", ") || c.reason || "Appointment";
  const amount = (o.totalCents / 100).toFixed(2);
  const note = [
    o.how !== "manual" ? `Booking confirmed: ${service}, for ${o.customer}.` : `Work completed: ${service}, for ${o.customer}.`,
    `Booked by phone with ${b.profile.receptionist.name || "Maya"} (FinanceOps receptionist) on ${new Date(c.started_at).toLocaleDateString("en-CA", { timeZone: b.profile.timezone })}.`,
    o.how === "demo"
      ? `Confirmed automatically in live demo mode on ${day}; invoiced at the listed price, ${amount}, due on receipt.`
      : o.how === "auto"
      ? `Confirmed by the business owner in FinanceOps on ${day}; invoiced automatically at confirmation at the listed price, ${amount}.`
      : `Marked done by the business owner in FinanceOps on ${day}. Amount ${amount} confirmed by the owner.`,
  ].join("\n");
  const dueDays = Math.min(90, Math.max(0, Math.round(o.dueDays ?? 14)));
  const given = analysed(c as unknown as AccountCall).callback_number;
  const phone = /\d{7,}/.test(String(c.from_number ?? "").replace(/\D/g, "")) ? String(c.from_number) : String(given ?? "").replace(/[^\d+]/g, "") || undefined;
  const inv = await raiseInvoice({ invoiceId, customer: o.customer, totalCents: o.totalCents, dueAt: o.dueAt ?? new Date(Date.now() + dueDays * 86_400_000).toISOString(), email: o.email || undefined, phone, note });
  db.prepare("UPDATE calls SET invoice_id = ?, invoiced_at = ? WHERE id = ?").run(inv.id, Date.now(), c.id);
  liveEvent(b.id, "invoice", `Invoice ${inv.id} raised for ${o.customer} · $${(o.totalCents / 100).toFixed(2)} · Stripe pay link and follow-ups handed to FinanceOps`, c.id);
  return inv;
}

export async function autoInvoiceBooking(
  b: { id: string; profile: { timezone: string; receptionist: { name?: string }; catalog: { name: string; price?: string }[]; autoInvoice?: boolean } },
  callId: string,
  opts: { demo?: { dueAt: string } } = {},
): Promise<string | null> {
  if ((b.profile.autoInvoice === false && !opts.demo) || !financeAvailable()) return null;
  const c = db.prepare("SELECT id, started_at, caller_name, from_number, service, appointment_time, reason, outcome, invoice_id, analysis_json FROM calls WHERE id = ? AND business_id = ?").get(callId, b.id) as BookingRow | undefined;
  if (!c || c.invoice_id || !(c.appointment_time || c.service || c.outcome === "Booked")) return null;
  const data = analysed(c as unknown as AccountCall);
  const customer = String(c.caller_name || data.caller_name || "").trim();
  const price = priceFor(c.service || String(data.service_requested ?? ""), b.profile.catalog, "CAD");
  if (customer.length < 2 || !price || !price.sameCurrency) return null;
  const email = String(data.caller_email ?? "").trim();
  try {
    liveEvent(b.id, "confirmed", `Booking confirmed${opts.demo ? " automatically (demo)" : ""} · ${customer}${c.service ? `, ${c.service}` : ""}`, c.id);
    const inv = await invoiceBooking(b, c, { customer, totalCents: price.cents, email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : undefined,
      ...(opts.demo ? { how: "demo" as const, dueAt: opts.demo.dueAt } : { how: "auto" as const }) });
    return inv.id;
  } catch (e) {
    console.error("automatic invoice failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Which calls start the live demo: a booking, or a booking request that names a service (after hours, or when the
// receptionist can't book directly, the call is saved as a "Request" for the owner to confirm).
export const DEMO_BOOKING_SQL = "(outcome = 'Booked' OR (outcome = 'Request' AND COALESCE(service, '') <> ''))";
export function isDemoBookingCall(callId: string): boolean {
  return !!db.prepare(`SELECT 1 FROM calls WHERE id = ? AND ${DEMO_BOOKING_SQL}`).get(callId);
}

// Live demo ("show the whole flow"), when the owner has it on: right after a booking call, confirm the booking,
// invoice it due on receipt, and hand it to FinanceOps' walkthrough. FinanceOps jumps its simulated clock to the
// first reminder day; the Collections agent writes the reminder, a simulated customer replies and pays by Stripe
// (test mode), and the case closes, all on the Flow board within about a minute. Returns the invoice ID, or a reason.
export async function runDemoFlow(b: Parameters<typeof autoInvoiceBooking>[0] & { profile: { demoFlow?: boolean } }, callId: string, force = false): Promise<{ invoiceId?: string; error?: string }> {
  if (!force && !b.profile.demoFlow) return { error: "Demo mode is off." };
  if (!financeAvailable()) return { error: "Money isn't connected." };
  const clock = await financeClock().catch(() => null);
  if (!clock) return { error: "Money's demo clock isn't available (is FinanceOps running in demo mode?)." };
  db.prepare("UPDATE calls SET done = 1, confirm_status = 'confirmed' WHERE id = ? AND business_id = ?").run(callId, b.id);
  const invoiceId = await autoInvoiceBooking(b, callId, { demo: { dueAt: clock.now } });
  if (!invoiceId) {
    liveEvent(b.id, "confirmed", "Demo flow stopped: this booking has no customer name or no listed price to invoice", callId);
    return { error: "This booking has no customer name, or its service has no listed price." };
  }
  const row = db.prepare("SELECT caller_name FROM calls WHERE id = ?").get(callId) as { caller_name: string | null } | undefined;
  try {
    await finance("POST", "/demo/walkthrough", { invoice_id: invoiceId, first_name: (row?.caller_name ?? "").trim().split(/\s+/)[0] || undefined });
  } catch (e) {
    console.error("demo walkthrough failed:", e instanceof Error ? e.message : e);
    return { invoiceId, error: "The invoice was raised, but the demo couldn't start in Money." };
  }
  return { invoiceId };
}

// The answer from an outgoing "is your booking still on?" call (Vapi or Retell), recorded on the booking.
// "confirmed" also confirms the booking and raises its invoice, exactly like the owner pressing Confirm.
export const CONFIRM_STATUSES = ["confirmed", "reschedule", "cancel", "no_answer", "unclear"];
export async function markConfirmation(
  b: Parameters<typeof autoInvoiceBooking>[0], bookingId: string,
  r: { status: string; newTime?: string | null; note?: string | null; callId: string },
) {
  if (!db.prepare("SELECT 1 FROM calls WHERE id = ? AND business_id = ?").get(bookingId, b.id)) return;
  const status = CONFIRM_STATUSES.includes(r.status) ? r.status : "unclear";
  const note = [r.newTime && `Wants: ${r.newTime}`, r.note].filter(Boolean).join(". ").slice(0, 300) || null;
  db.prepare("UPDATE calls SET confirm_status = ?, confirm_note = ?, confirm_call_id = ? WHERE id = ?").run(status, note, r.callId, bookingId);
  if (status !== "confirmed") liveEvent(b.id, "maya", `Outbound confirmation call: ${status.replace("_", " ")}${note ? ` (${note})` : ""}`, bookingId);
  if (status === "confirmed") {
    db.prepare("UPDATE calls SET done = 1 WHERE id = ?").run(bookingId);
    await autoInvoiceBooking(b, bookingId);
  }
}

