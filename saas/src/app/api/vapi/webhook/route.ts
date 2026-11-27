import { upsertCall } from "@/lib/calls";
import { db } from "@/lib/db";
import { businessFor } from "@/lib/auth";
import { notifyCall } from "@/lib/notify";
import { linkMoneyCall, markConfirmation } from "@/lib/finance";
import { vapiVerified } from "@/lib/vapisig";
import { liveCallStarted, liveEvent } from "@/lib/live";
import { fillAnalysis, toPulseCall, type VapiCall } from "@/lib/vapi-agent";

// Vapi server messages (needs a public https APP_URL). On end-of-call-report: save the call and send the owner its summary.
type Report = { type: string; status?: string; call?: VapiCall; artifact?: VapiCall["artifact"]; analysis?: VapiCall["analysis"]; startedAt?: string; endedAt?: string; endedReason?: string };

export async function POST(req: Request) {
  if (!vapiVerified(req)) return new Response("unauthorized", { status: 401 });
  const { message: m } = (await req.json()) as { message?: Report };
  if (m?.type === "status-update" && m.call?.id) {
    // Live flow: the call just connected.
    const live = db.prepare("SELECT id FROM businesses WHERE agent_id = ?").get(m.call.assistantId ?? "") as { id: string } | undefined;
    const kind = (m.call.assistantOverrides?.metadata as { pulse_kind?: string } | undefined)?.pulse_kind;
    if (live && kind !== "confirm" && m.status === "in-progress") liveCallStarted(live.id, m.call.id, (m.call as { customer?: { number?: string } }).customer?.number);
    return new Response(null, { status: 204 });
  }
  if (m?.type !== "end-of-call-report" || !m.call?.id) return new Response(null, { status: 204 });
  const call: VapiCall = {
    ...m.call,
    status: "ended",
    startedAt: m.startedAt ?? m.call.startedAt,
    endedAt: m.endedAt ?? m.call.endedAt,
    endedReason: m.endedReason ?? m.call.endedReason,
    artifact: m.artifact ?? m.call.artifact,
    analysis: m.analysis ?? m.call.analysis,
  };
  const biz = db.prepare("SELECT id, user_id FROM businesses WHERE agent_id = ?").get(call.assistantId ?? "") as { id: string; user_id: string } | undefined;
  if (!biz) return new Response(null, { status: 204 });
  const meta = { ...(call.assistantOverrides?.metadata ?? {}), ...(call.metadata ?? {}) };
  if (meta.pulse_kind === "confirm" && typeof meta.booking_id === "string") {
    // An outgoing "is your booking still on?" call: record the answer on the booking (and confirm it if they said yes).
    const b = businessFor(biz.user_id);
    upsertCall(biz.id, { ...toPulseCall(call), call_analysis: undefined }); // in the call history, as an outgoing call
    db.prepare("UPDATE calls SET call_type = 'outbound_call', outcome = 'Info', follow_up = 0, done = 1, reason = 'Appointment confirmation call', summary = ? WHERE id = ?")
      .run(call.analysis?.summary ?? null, call.id);
    await markFromVapi(b, meta.booking_id, call);
    return new Response(null, { status: 204 });
  }
  const pulse = await fillAnalysis(toPulseCall(call));
  upsertCall(biz.id, pulse);
  {
    const r = db.prepare("SELECT outcome, caller_name, service FROM calls WHERE id = ?").get(call.id) as { outcome: string; caller_name: string | null; service: string | null } | undefined;
    if (r?.outcome === "Booked") liveEvent(biz.id, "booked", `Booking for ${r.caller_name || "the caller"}${r.service ? ` (${r.service})` : ""}, waiting for confirmation`, call.id);
    liveEvent(biz.id, "ended", `Call ended · ${r?.outcome === "Booked" ? "booking" : (r?.outcome ?? "summary").toLowerCase()} summary sent to the owner`, call.id);
  }
  if (pulse.call_analysis) {
    const b = businessFor(biz.user_id);
    await linkMoneyCall(b.id, pulse.call_id, b.profile.receptionist.name);
    await notifyCall(b, pulse.call_id);
  }
  return new Response(null, { status: 204 });
}

const NO_ANSWER = /no-answer|did-not-answer|busy|voicemail|failed|silence/i;
async function markFromVapi(b: ReturnType<typeof businessFor>, bookingId: string, call: VapiCall) {
  const d = (call.analysis?.structuredData ?? {}) as { confirmation?: string; new_time?: string; note?: string };
  const status = d.confirmation ? String(d.confirmation) : NO_ANSWER.test(call.endedReason ?? "") ? "no_answer" : "unclear";
  await markConfirmation(b, bookingId, { status, newTime: d.new_time, note: d.note, callId: call.id });
}
