import { businessFor, saveBusiness } from "@/lib/auth";
import { syncAgent } from "@/lib/agent";
import { db } from "@/lib/db";
import { DEMO_BOOKING_SQL, runDemoFlow } from "@/lib/finance";
import { fail, json, withBusiness } from "@/lib/http";

// Live demo mode ("show the whole flow"). PUT {on}: switch it on or off for this business.
// POST {callId?}: run the demo now on a booking (the latest unconfirmed, uninvoiced booking when no callId is given),
// for showing it again without another phone call.
export const PUT = withBusiness(async (b, req) => {
  const { on } = (await req.json()) as { on?: boolean };
  saveBusiness(b.id, { profile: { ...b.profile, demoFlow: !!on } });
  // Demo mode also gives Maya a short booking script (service, name, number), so update the live assistant.
  let agentUpdated = false;
  if (b.agent_id) {
    try { await syncAgent(businessFor(b.user_id)); agentUpdated = true; }
    catch (e) { console.error("demo mode: receptionist update failed:", e instanceof Error ? e.message : e); }
  }
  return json({ ok: true, demoFlow: !!on, agentUpdated });
});

export const POST = withBusiness(async (b, req) => {
  const { callId } = (await req.json().catch(() => ({}))) as { callId?: string };
  const row = (callId
    ? db.prepare("SELECT id FROM calls WHERE id = ? AND business_id = ? AND invoice_id IS NULL").get(callId, b.id)
    : db.prepare(`SELECT id FROM calls WHERE business_id = ? AND ${DEMO_BOOKING_SQL} AND invoice_id IS NULL AND done = 0 ORDER BY started_at DESC LIMIT 1`).get(b.id)) as { id: string } | undefined;
  if (!row) return fail("No booking waiting for confirmation to run the demo on.", 404);
  const r = await runDemoFlow(b, row.id, true);
  return r.error && !r.invoiceId ? fail(r.error, 409) : json({ ok: !r.error, ...r });
});
