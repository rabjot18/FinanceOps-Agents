import { db } from "@/lib/db";
import { fail, json, withBusiness } from "@/lib/http";
import { financeAvailable, invoiceBooking } from "@/lib/finance";
import type { CallRow } from "@/lib/calls";

// Bookings → invoices. The owner marks a booking done ("the work happened"); FinanceOps raises the invoice, keeps the
// owner's confirmation as completion evidence, and its agents follow the money from there.
export const POST = withBusiness(async (b, req) => {
  if (!financeAvailable()) return fail("Money isn't connected yet.", 503);
  const body = (await req.json()) as { callId?: string; customer?: string; amount?: number; dueDays?: number; email?: string };
  const c = db.prepare("SELECT * FROM calls WHERE id = ? AND business_id = ?").get(String(body.callId ?? ""), b.id) as CallRow | undefined;
  if (!c) return fail("That booking wasn't found.", 404);
  if (c.invoice_id) return json({ invoiceId: c.invoice_id, already: true });

  const customer = String(body.customer ?? "").trim().slice(0, 200);
  const totalCents = Math.round(Number(body.amount) * 100);
  const email = String(body.email ?? "").trim();
  const dueDays = Math.min(90, Math.max(0, Math.round(Number(body.dueDays) || 14)));
  if (customer.length < 2) return fail("Add the customer's name.");
  if (!Number.isFinite(totalCents) || totalCents <= 0) return fail("Add the amount to invoice.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("That email address doesn't look right.");

  try {
    const inv = await invoiceBooking(b, c, { customer, totalCents, dueDays, email: email || undefined, how: "manual" });
    db.prepare("UPDATE calls SET done = 1 WHERE id = ?").run(c.id);
    return json({ invoiceId: inv.id, caseId: inv.case_id ?? `case-${inv.id}`, total: inv.total_cents, currency: inv.currency });
  } catch (e) {
    console.error("raising an invoice failed:", e instanceof Error ? e.message : e);
    return fail("Couldn't raise the invoice right now. Is Money running?", 502);
  }
});
