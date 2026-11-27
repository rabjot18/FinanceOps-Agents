import { bookAppointment, checkAvailability, fallbackReply, type ToolReply } from "@/lib/calendar-tools";
import { db } from "@/lib/db";
import { lookupAccount, recordBillingIssue } from "@/lib/finance";
import { parseProfile } from "@/lib/profile";
import { vapiVerified } from "@/lib/vapisig";
import { liveCallStarted, liveEvent } from "@/lib/live";

// Vapi tool calls (check_availability, book_appointment) → the same calendar logic the Retell routes use.
// Vapi posts {message: {type: "tool-calls", call, toolCallList: [{id, function: {name, arguments}}]}} and wants
// {results: [{toolCallId, result}]} back, with result as a string.
type ToolCallItem = { id: string; function?: { name?: string; arguments?: string | Record<string, unknown> } };

export async function POST(req: Request) {
  if (!vapiVerified(req)) return new Response("unauthorized", { status: 401 });
  const { message: m } = (await req.json()) as { message?: { call?: { id?: string; assistantId?: string; customer?: { number?: string } }; toolCallList?: ToolCallItem[] } };
  const row = db.prepare("SELECT id, profile_json FROM businesses WHERE agent_id = ?").get(m?.call?.assistantId ?? "") as { id: string; profile_json: string } | undefined;
  const results = await Promise.all(
    (m?.toolCallList ?? []).map(async (tc) => {
      let reply: ToolReply;
      if (!row) reply = fallbackReply("This line isn't linked to a business.");
      else {
        const raw = tc.function?.arguments;
        let args: Record<string, unknown> = {};
        try { args = typeof raw === "string" ? JSON.parse(raw || "{}") : raw ?? {}; } catch { args = {}; }
        const t = { businessId: row.id, profile: parseProfile(row.profile_json), callId: m?.call?.id, args };
        const name = tc.function?.name;
        liveCallStarted(row.id, m?.call?.id, m?.call?.customer?.number);
        reply = name === "check_availability" ? await checkAvailability(t)
          : name === "book_appointment" ? await bookAppointment(t)
          : name === "lookup_account" || name === "lookup_invoice" ? await lookupAccount(row.id, args, m?.call?.customer?.number, m?.call?.id)
          : name === "record_billing_issue" ? await recordBillingIssue(row.id, args, m?.call?.customer?.number, m?.call?.id, t.profile.receptionist.name || "Maya")
          : fallbackReply("That tool isn't available.");
        logTool(row.id, name, reply as Record<string, unknown>, m?.call?.id);
      }
      return { toolCallId: tc.id, result: JSON.stringify(reply) };
    }),
  );
  return Response.json({ results });
}

// What Maya just did, for the live flow board.
const ISSUE: Record<string, string> = { dispute: "dispute", promise_to_pay: "promise to pay", already_paid: "\"already paid\" claim", other: "billing note" };
function logTool(biz: string, name: string | undefined, reply: Record<string, unknown>, callId?: string) {
  const ok = reply.ok !== false;
  const first = (s: unknown) => String(s ?? "").split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  if (name === "check_availability") liveEvent(biz, "calendar", ok ? "Maya checked the calendar for open slots" : "Maya couldn't reach the calendar, so she'll take a booking request", callId);
  else if (name === "book_appointment") liveEvent(biz, ok ? "booked" : "maya", ok ? first(reply.message) : "Maya took the booking details as a request", callId);
  else if (name === "lookup_account" || name === "lookup_invoice") liveEvent(biz, "verify", ok ? "Maya verified the caller (name + phone) and read their account from FinanceOps" : "Maya is verifying the caller before sharing anything", callId);
  else if (name === "record_billing_issue") liveEvent(biz, ok && reply.recorded ? "billing" : "maya",
    ok && reply.recorded ? `Maya recorded a ${ISSUE[String(reply.recorded)] ?? "billing note"} on ${reply.invoice} and sent it to FinanceOps` : "Maya is noting a billing question", callId);
}
