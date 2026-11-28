import "server-only";
import type { Business } from "./auth";
import { db } from "./db";
import { isDemoBookingCall, runDemoFlow } from "./finance";
import { liveCallStarted, liveEvent } from "./live";

// What happens on the Flow board once a receptionist call is saved, however it arrived: the platform's webhook, or
// the catch-up sync that pulls calls from Vapi/Retell when the webhook can't reach this app (tunnel down, local run).
// Each step runs once per call, so the webhook and the sync can both see the same call safely.
const RECENT_MS = 30 * 60_000; // older calls found by a sync are history: no board animation, no demo
const demoRunning = new Set<string>();

type Row = { outcome: string | null; caller_name: string | null; service: string | null; from_number: string | null; started_at: number; duration_ms: number | null; invoice_id: string | null; done: number };

export async function afterCall(b: Business, callId: string, opts: { analysed: boolean }) {
  const r = db.prepare("SELECT outcome, caller_name, service, from_number, started_at, duration_ms, invoice_id, done FROM calls WHERE id = ? AND business_id = ?")
    .get(callId, b.id) as Row | undefined;
  if (!r || Date.now() - (r.started_at + (r.duration_ms ?? 0)) > RECENT_MS) return;
  const booking = isDemoBookingCall(callId) && !!r.caller_name?.trim(); // no name means nothing was really booked
  // Front desk lane: the call, the booking (or booking request), and the end of the call.
  if (!db.prepare("SELECT 1 FROM live_events WHERE business_id = ? AND call_id = ? AND node = 'ended'").get(b.id, callId)) {
    liveCallStarted(b.id, callId, r.from_number);
    const who = r.caller_name || "the caller", what = r.service ? ` (${r.service})` : "";
    if (booking) liveEvent(b.id, "booked", `${r.outcome === "Booked" ? "Booking" : "Booking request"} for ${who}${what}, waiting for confirmation`, callId);
    const label = r.outcome === "Booked" ? "booking" : (r.outcome ?? "summary").toLowerCase();
    liveEvent(b.id, "ended", `Call ended · ${label} summary sent to the owner`, callId);
  }
  // Live demo mode: a booking call goes straight on through the whole money flow, once.
  if (opts.analysed && b.profile.demoFlow && booking && !r.invoice_id && !r.done && !demoRunning.has(callId)) {
    demoRunning.add(callId);
    try {
      await runDemoFlow(b, callId);
    } catch (e) {
      console.error("demo flow failed:", e instanceof Error ? e.message : e);
    } finally {
      demoRunning.delete(callId);
    }
  }
}
