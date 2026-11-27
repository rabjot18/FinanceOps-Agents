"use client";
// Appointments: booking requests filed under the day the caller asked for, earliest first.
// Each one can be called back and ticked off as confirmed; the tick draws in and can be undone.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CallRow } from "@/lib/calls";
import { fmtPhone, relDay, tagOf, who } from "@/lib/callview";
import { api, FlowIcon, PhoneIcon } from "./ui";
import { TickBox, UndoBar, useTriage } from "./Desk";

// Money connected: each booking can be invoiced once the work is done (FinanceOps raises it and follows the money).
export type ApptMoney = { currency: string; prices: Record<string, { cents: number; label: string; item: string; sameCurrency: boolean } | null> };

// What the booking's invoice says in Money right now: paid, part paid (and what's left), disputed, or just invoiced.
type InvoiceFigures = { total_cents: number; settled_cents: number; outstanding_cents: number; disputed: boolean | number };
const dollars = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
function InvoiceState({ invoiceId }: { invoiceId: string }) {
  const [inv, setInv] = useState<InvoiceFigures | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/finance/api/invoices/${encodeURIComponent(invoiceId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: InvoiceFigures | null) => { if (live && j) setInv(j); })
      .catch(() => {});
    return () => { live = false; };
  }, [invoiceId]);
  if (!inv) return <>Invoiced</>;
  if (inv.outstanding_cents === 0) return <>Paid {dollars(inv.total_cents)}</>;
  if (inv.disputed) return <>Disputed · {dollars(inv.outstanding_cents)}</>;
  if (inv.settled_cents > 0) return <>Part paid · {dollars(inv.settled_cents)} of {dollars(inv.total_cents)}, {dollars(inv.outstanding_cents)} owing</>;
  return <>Invoiced · {dollars(inv.total_cents)}</>;
}

// The invoice's Stripe pay link (made by Money within a minute of invoicing; test mode for now). Copies it to send.
function PayLink({ invoiceId }: { invoiceId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/finance/api/invoices/${encodeURIComponent(invoiceId)}/payment-link`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { url?: string } | null) => { if (live && j?.url) setUrl(j.url); })
      .catch(() => {});
    return () => { live = false; };
  }, [invoiceId]);
  if (!url) return null;
  return (
    <button type="button" className="btn btn-soft !min-h-[34px] !px-3 !text-[14px]" title={url}
      onClick={() => void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
      {copied ? "Copied" : "Copy pay link"}
    </button>
  );
}

function InvoiceForm({ c, money, onClose }: { c: CallRow; money: ApptMoney; onClose: () => void }) {
  const router = useRouter();
  const price = money.prices[c.id];
  const [customer, setCustomer] = useState(c.caller_name ?? "");
  const [amount, setAmount] = useState(price?.sameCurrency ? (price.cents / 100).toFixed(2) : "");
  const [email, setEmail] = useState("");
  const [due, setDue] = useState(14);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/finance/invoice", { method: "POST", json: { callId: c.id, customer, amount: Number(amount), dueDays: due, email } });
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't raise the invoice");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send} className="rise mt-3 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-2)] p-4 grid gap-3 sm:grid-cols-2" style={{ gridColumn: "1 / -1" }}>
      <p className="sm:col-span-2 text-[14px] text-[var(--ink-2)]"><b>Done? Send the invoice.</b> The money agents raise it, send it and follow it until it&apos;s paid.</p>
      <label className="label">Customer<input className="field" value={customer} onChange={(e) => setCustomer(e.target.value)} required /></label>
      <label className="label">
        <span>Amount ({money.currency}) {price && <span className="hint">{price.sameCurrency ? `from your price list: ${price.item}, ${price.label}` : `your price list says ${price.label}, which isn't ${money.currency}: enter the ${money.currency} amount`}</span>}</span>
        <input className="field" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0.00" required />
      </label>
      <label className="label">
        <span>Email <span className="hint">(optional, for the invoice and reminders)</span></span>
        <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
      </label>
      <div className="label">
        <span>Due in</span>
        <div className="flex gap-2">
          {[7, 14, 30].map((d) => <button key={d} type="button" className="chip" aria-pressed={due === d} onClick={() => setDue(d)}>{d} days</button>)}
        </div>
      </div>
      {error && <p className="sm:col-span-2 text-[13.5px] text-[var(--ribbon)]" role="alert">{error}</p>}
      <div className="sm:col-span-2 flex items-center gap-2">
        <button className="btn" disabled={busy || !customer.trim() || !Number(amount)}>{busy ? "Raising…" : `Raise invoice${Number(amount) ? ` for ${Number(amount).toLocaleString("en-CA", { minimumFractionDigits: 2 })} ${money.currency}` : ""}`}</button>
        <button type="button" className="btn-quiet muted" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

// The answer from Maya's outgoing confirmation call, shown under the booking.
const CONFIRM_TEXT: Record<string, { text: string; cls: string }> = {
  calling: { text: "Maya is calling to confirm…", cls: "text-[var(--muted)]" },
  confirmed: { text: "Confirmed by phone", cls: "text-[var(--ok)]" },
  reschedule: { text: "Wants another time", cls: "text-[var(--order)]" },
  cancel: { text: "Cancelled by phone", cls: "text-[var(--ribbon)]" },
  no_answer: { text: "No answer to the confirmation call", cls: "text-[var(--muted)]" },
  unclear: { text: "Confirmation call: not clear, call them back", cls: "text-[var(--muted)]" },
};
function ConfirmResult({ status, note }: { status: string; note: string | null }) {
  const t = CONFIRM_TEXT[status] ?? { text: status, cls: "text-[var(--muted)]" };
  return <span className={`block text-[13px] mt-0.5 font-semibold ${t.cls}`}>{t.text}{note ? <span className="font-normal text-[var(--muted)]"> · {note}</span> : null}</span>;
}

// Edit a booking's invoice: money that came in another way, or a new total (discount / correction) with a reason.
const METHODS = [["e-transfer", "e-Transfer"], ["cash", "Cash"], ["card", "Card (in person)"], ["cheque", "Cheque"], ["bank transfer", "Bank transfer"], ["other", "Other"]] as const;
function InvoiceEditor({ invoiceId, onDone, onClose }: { invoiceId: string; onDone: () => void; onClose: () => void }) {
  const [inv, setInv] = useState<InvoiceFigures | null>(null);
  const [mode, setMode] = useState<"payment" | "amount">("payment");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("e-transfer");
  const [reference, setReference] = useState("");
  const [total, setTotal] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    fetch(`/finance/api/invoices/${encodeURIComponent(invoiceId)}`).then((r) => (r.ok ? r.json() : null)).then((j: InvoiceFigures | null) => {
      if (!j) return;
      setInv(j);
      setAmount((j.outstanding_cents / 100).toFixed(2));
      setTotal((j.total_cents / 100).toFixed(2));
    }).catch(() => {});
  }, [invoiceId]);
  const discount = inv && Number(total) > 0 ? inv.total_cents / 100 - Number(total) : 0;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const out = await api<InvoiceFigures>("/api/finance/invoice/edit", { method: "POST", json: mode === "payment"
        ? { invoiceId, action: "payment", amount: Number(amount), method, reference }
        : { invoiceId, action: "amount", total: Number(total), reason } });
      setInv(out);
      setMsg({ ok: true, text: out.outstanding_cents === 0 ? "Saved. The invoice is now paid in full and its case closes." : `Saved. ${dollars(out.outstanding_cents)} still owing; the pay link updates within a minute.` });
      onDone();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save that." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="col-span-full mt-3 p-4 rounded-[12px] border border-[var(--rule)] bg-[var(--sheet)] flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Edit invoice {invoiceId}</span>
        {inv && <span className="small">Total {dollars(inv.total_cents)} · paid {dollars(inv.settled_cents)} · owing {dollars(inv.outstanding_cents)}</span>}
      </div>
      <div className="flex gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "payment"} className="chip" aria-pressed={mode === "payment"} onClick={() => setMode("payment")}>They paid another way</button>
        <button type="button" role="tab" aria-selected={mode === "amount"} className="chip" aria-pressed={mode === "amount"} onClick={() => setMode("amount")}>Change the amount or give a discount</button>
      </div>
      {mode === "payment" ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[13px]">Amount paid ($)
            <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} required />
          </label>
          <label className="flex flex-col gap-1 text-[13px]">How they paid
            <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px]">Reference (optional)
            <input className="field" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. e-Transfer CA4471" maxLength={100} />
          </label>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
          <label className="flex flex-col gap-1 text-[13px]">New total ($)
            <input className="field" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ""))} required />
          </label>
          <label className="flex flex-col gap-1 text-[13px]">Reason (kept on the invoice)
            <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. 10% loyalty discount" maxLength={500} required />
          </label>
          {inv && discount > 0 && <p className="small sm:col-span-2">That's a discount of {dollars(Math.round(discount * 100))} ({Math.round((discount / (inv.total_cents / 100)) * 100)}%).</p>}
        </div>
      )}
      <div className="flex gap-2">
        <button className="btn !min-h-[36px]" disabled={busy}>{busy ? "Saving…" : mode === "payment" ? "Record payment" : "Update invoice"}</button>
        <button type="button" className="btn btn-soft !min-h-[36px]" onClick={onClose}>Close</button>
      </div>
      {msg && <p className={`text-[13.5px] ${msg.ok ? "text-[var(--ok)]" : "text-[var(--ribbon)]"}`} role="status">{msg.text}</p>}
    </form>
  );
}

export type ApptGroup = { key: string; label: string; sub?: string; items: { c: CallRow; time: string | null }[] };

export function AppointmentBook({ groups, timezone, money = null }: { groups: ApptGroup[]; timezone: string; money?: ApptMoney | null }) {
  const triage = useTriage("confirmed");
  const router = useRouter();
  const [invoicing, setInvoicing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [bump, setBump] = useState(0); // re-reads invoice figures after an edit
  const [calling, setCalling] = useState<Record<string, { busy?: boolean; msg?: string; ok?: boolean }>>({});
  async function callToConfirm(c: CallRow) {
    setCalling((s) => ({ ...s, [c.id]: { busy: true } }));
    try {
      await api("/api/calls/confirm-call", { method: "POST", json: { id: c.id } });
      setCalling((s) => ({ ...s, [c.id]: { ok: true, msg: "Maya is calling them now. The answer shows here when the call ends." } }));
      router.refresh();
    } catch (e) {
      setCalling((s) => ({ ...s, [c.id]: { ok: false, msg: e instanceof Error ? e.message : "The call couldn't start." } }));
    }
  }
  if (!groups.length)
    return (
      <div className="sheet px-5 py-8 max-w-[760px]">
        <p className="h3">No booking requests yet</p>
        <p className="small mt-1">When a caller asks for an appointment, it lands here under the day they asked for.</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-7 max-w-[820px]">
      {groups.map((g) => {
        const open = g.items.filter(({ c }) => !triage.isTicked(c)).length;
        return (
          <section key={g.key} aria-label={g.label}>
            <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-[var(--rule-strong)]">
              <h2 className="cond text-[22px] font-bold leading-tight">{g.label}{g.sub && <span className="small !text-[14px] font-normal ml-2" style={{ fontStretch: "100%" }}>{g.sub}</span>}</h2>
              <span className="small">{open ? `${open} to confirm` : "All confirmed"}</span>
            </div>
            <ul className="ruled sheet !rounded-t-none !border-t-0">
              {g.items.map(({ c, time }) => {
                const ok = triage.isTicked(c);
                const t = tagOf(c);
                return (
                  <li key={c.id} className={`appt ${ok ? "ok struck" : ""}`}>
                    <span className="when">{time ? (time.includes(" · ") ? <>{time.split(" · ")[0]}<small>{time.split(" · ")[1]}</small></> : time) : <span className="text-[var(--faint)] text-[14px] font-semibold">Time open</span>}</span>
                    <span className="min-w-0">
                      <span className="flex items-baseline gap-2 min-w-0">
                        <span className="who font-semibold truncate">{who(c)}</span>
                        <span className={`tag ${ok ? "tag-Booked" : t.cls}`}>{ok ? "Confirmed" : t.label === "Booked" ? "Booked" : "Asked"}</span>
                      </span>
                      <span className="why block text-[14px] text-[var(--muted)] truncate">
                        {[c.service, c.appointment_time].filter(Boolean).join(", ") || c.reason || "No details yet"}. Called {relDay(c.started_at, timezone).toLowerCase()}.
                      </span>
                      {c.confirm_status && <ConfirmResult status={c.confirm_status} note={c.confirm_note ?? null} />}
                      {calling[c.id]?.msg && <span className={`block text-[13px] mt-0.5 ${calling[c.id].ok ? "text-[var(--ok)]" : "text-[var(--ribbon)]"}`} role="status">{calling[c.id].msg}</span>}
                    </span>
                    <span className="acts">
                      {fmtPhone(c.from_number) && (
                        <a href={`tel:${c.from_number}`} className="btn btn-soft !min-h-[34px] !px-3 !text-[14px]" aria-label={`Call ${who(c)} back on ${fmtPhone(c.from_number)}`}>
                          <PhoneIcon />Call
                        </a>
                      )}
                      {money && (c.invoice_id ? (
                        <>
                          <Link href={`/dashboard/money/cases/case-${encodeURIComponent(c.invoice_id)}`} className="tag tag-Booked no-underline" title={`Invoice ${c.invoice_id}: open it in Money`}>
                            <InvoiceState key={`${c.invoice_id}-${bump}`} invoiceId={c.invoice_id} />
                          </Link>
                          <PayLink invoiceId={c.invoice_id} />
                          <button type="button" className="btn btn-soft !min-h-[34px] !px-3 !text-[14px]" aria-expanded={editing === c.id}
                            onClick={() => setEditing(editing === c.id ? null : c.id)}>
                            Edit invoice
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-soft !min-h-[34px] !px-3 !text-[14px]" aria-expanded={invoicing === c.id}
                          onClick={() => setInvoicing(invoicing === c.id ? null : c.id)}>
                          <FlowIcon />Invoice
                        </button>
                      ))}
                      {!ok && (fmtPhone(c.from_number) || c.confirm_status) && (
                        <button type="button" className="btn btn-soft !min-h-[34px] !px-3 !text-[14px]" disabled={calling[c.id]?.busy || c.confirm_status === "calling"}
                          onClick={() => callToConfirm(c)} title="Maya phones the customer to check the booking is still on">
                          <PhoneIcon />{calling[c.id]?.busy ? "Starting call…" : "Call to confirm"}
                        </button>
                      )}
                      {!ok && (
                        <button type="button" className="btn !min-h-[34px] !px-3 !text-[14px]" onClick={() => triage.mark(c, true)}>
                          Confirm
                        </button>
                      )}
                      <TickBox on={ok} onToggle={() => triage.mark(c, !ok)} label={ok ? `${who(c)} confirmed. Untick to reopen` : `Mark ${who(c)} confirmed`} />
                    </span>
                    {money && invoicing === c.id && !c.invoice_id && <InvoiceForm c={c} money={money} onClose={() => setInvoicing(null)} />}
                    {money && editing === c.id && c.invoice_id && <InvoiceEditor key={`${c.invoice_id}-${bump}`} invoiceId={c.invoice_id} onDone={() => { setBump((n) => n + 1); router.refresh(); }} onClose={() => setEditing(null)} />}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <UndoBar toast={triage.toast} onUndo={triage.undo} onClose={triage.dismiss} />
    </div>
  );
}
