import { db } from "@/lib/db";
import { fail, json, withBusiness } from "@/lib/http";
import { amendInvoice, financeAvailable, PAYMENT_METHODS, recordPayment } from "@/lib/finance";

// Edit a booking's invoice from Appointments: record money that came in another way (cash, e-Transfer...), or change
// the total (a discount or a correction, with a reason). Only invoices raised from this business's own bookings.
export const POST = withBusiness(async (b, req) => {
  if (!financeAvailable()) return fail("Money isn't connected yet.", 503);
  const body = (await req.json().catch(() => ({}))) as {
    invoiceId?: string; action?: "payment" | "amount"; amount?: number; method?: string; reference?: string; note?: string; total?: number; reason?: string;
  };
  const invoiceId = String(body.invoiceId ?? "");
  if (!db.prepare("SELECT 1 FROM calls WHERE business_id = ? AND invoice_id = ?").get(b.id, invoiceId)) return fail("That invoice wasn't found.", 404);
  try {
    if (body.action === "payment") {
      const cents = Math.round(Number(body.amount) * 100);
      if (!Number.isFinite(cents) || cents <= 0) return fail("Enter the amount they paid.");
      const method = String(body.method ?? "");
      if (!(PAYMENT_METHODS as readonly string[]).includes(method)) return fail("Choose how they paid.");
      return json(await recordPayment(invoiceId, { amountCents: cents, method, reference: body.reference?.trim() || undefined, note: body.note?.trim() || undefined }));
    }
    if (body.action === "amount") {
      const cents = Math.round(Number(body.total) * 100);
      const reason = String(body.reason ?? "").trim();
      if (!Number.isFinite(cents) || cents <= 0) return fail("Enter the new invoice total.");
      if (reason.length < 3) return fail("Add a short reason, like \"10% loyalty discount\".");
      return json(await amendInvoice(invoiceId, cents, reason));
    }
    return fail("Choose what to change.");
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    const detail = m.replace(/^FinanceOps \d+: /, "");
    if (/FinanceOps 409/.test(m)) return fail(detail.includes("Overpayment") ? "That's more than they owe. Check the amount." : detail, 409);
    if (/FinanceOps 422/.test(m)) return fail(detail, 422);
    console.error("editing an invoice failed:", m);
    return fail("Couldn't update the invoice right now. Is Money running?", 502);
  }
});
