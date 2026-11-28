import { apiBusiness } from "@/lib/auth";
import { financeAvailable, financeClock, financeFlow, syncDemoCustomers, type FlowOutData } from "@/lib/finance";
import { liveActiveCall, liveEvents } from "@/lib/live";
import { syncCalls } from "@/lib/calls";

// The board also pulls new calls from the voice platform every few seconds, so a call still shows up (and the demo
// still runs) when the platform's webhook can't reach this app. One sync at a time per business.
const SYNC_EVERY_MS = 8000;
const syncing = new Set<string>();

export const dynamic = "force-dynamic";

// The live flow feed: what the receptionist did on calls (front desk) plus FinanceOps' recorded flow (money).
// The board polls this; ?after=<last desk event id> returns only newer front-desk events.
export async function GET(req: Request) {
  const b = await apiBusiness();
  if (!b) return Response.json({ error: "Sign in first." }, { status: 401 });
  const after = Number(new URL(req.url).searchParams.get("after")) || 0;
  if (b.agent_id && !syncing.has(b.id) && Date.now() - (b.last_synced_at ?? 0) > SYNC_EVERY_MS) {
    syncing.add(b.id);
    void syncCalls(b).catch((e) => console.error("live flow: call sync failed:", e instanceof Error ? e.message : e)).finally(() => syncing.delete(b.id));
  }
  let money: FlowOutData | null = null;
  let clock: { playing: boolean; speed: number; now: string } | null = null;
  if (financeAvailable()) {
    await syncDemoCustomers(b).catch(() => 0); // a running plumbing month: its customers get their bookings
    try { [money, clock] = await Promise.all([financeFlow(), financeClock().catch(() => null)]); } catch (e) { console.error("live flow: FinanceOps unavailable:", e instanceof Error ? e.message : e); }
  }
  return Response.json({ desk: liveEvents(b.id, after, after ? 60 : 30), money, active: liveActiveCall(b.id), clock, demoFlow: !!b.profile.demoFlow, now: Date.now() });
}
