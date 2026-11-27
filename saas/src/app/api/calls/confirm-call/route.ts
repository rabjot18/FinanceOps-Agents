import { db } from "@/lib/db";
import { callerNumber, type CallRow } from "@/lib/calls";
import { fail, json, withBusiness } from "@/lib/http";
import { OutboundUnavailable, startConfirmationCall } from "@/lib/vapi-agent";
import { VapiError } from "@/lib/vapi";
import { retellConfirmationCall } from "@/lib/retell-lines";
import { RetellError } from "@/lib/retell";

// "Call to confirm": Maya phones the customer to check the booking is still on. The answer comes back through the
// Vapi webhook and is shown on the booking (and a "yes" confirms it, which raises its invoice).
// Guardrails: only the number the customer gave, only 9am–8pm in the business's time zone, one call in flight.
export const POST = withBusiness(async (b, req) => {
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  const c = db.prepare("SELECT * FROM calls WHERE id = ? AND business_id = ?").get(String(id ?? ""), b.id) as (CallRow & { analysis_json?: string | null }) | undefined;
  if (!c) return fail("That booking wasn't found.", 404);
  if (c.confirm_status === "calling") return fail("Maya is already calling about this booking.", 409);

  let given: unknown;
  try { given = (JSON.parse(c.analysis_json || "{}") as { custom_analysis_data?: Record<string, unknown> }).custom_analysis_data?.callback_number; } catch {}
  const number = callerNumber(c.from_number, given);
  if (!number || !/^\+\d{10,15}$/.test(number)) return fail("There's no phone number on this booking to call.");

  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: b.profile.timezone }).format(new Date()));
  // PULSE_CALL_ANY_HOUR=1 (in .env.local) turns the calling-hours rule off for testing. Remove it before real customers.
  if (process.env.PULSE_CALL_ANY_HOUR !== "1" && (hour < 9 || hour >= 20)) return fail("Maya only calls customers between 9am and 8pm your time. Try again then.");

  try {
    const callId = b.rt_number && b.rt_out_agent ? await retellConfirmationCall(b, c, number) : await startConfirmationCall(b, c, number);
    db.prepare("UPDATE calls SET confirm_status = 'calling', confirm_note = NULL, confirm_call_id = ? WHERE id = ?").run(callId, c.id);
    return json({ ok: true, callId });
  } catch (e) {
    if (e instanceof OutboundUnavailable) return fail(e.message, 409);
    console.error("confirmation call failed:", e instanceof Error ? e.message : e);
    return fail(e instanceof VapiError || e instanceof RetellError ? `The call couldn't start: ${e.message}` : "The call couldn't start right now.", 502);
  }
});
