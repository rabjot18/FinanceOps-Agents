import { db } from "./db";

// The live flow's front-desk feed: one row per thing the receptionist or the app does on a call
// (call starts, checks the calendar, books, verifies a caller, records a billing issue, call ends,
// booking confirmed, invoice raised). The money side comes from FinanceOps' own recorded flow steps.
export type LiveNode = "call" | "maya" | "calendar" | "booked" | "confirmed" | "invoice" | "verify" | "billing" | "ended";
export type LiveEvent = { id: number; at: number; node: LiveNode; text: string; call_id: string | null };

let ready = false;
function init() {
  if (ready) return;
  db.exec("CREATE TABLE IF NOT EXISTS live_events (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, at INTEGER NOT NULL, node TEXT NOT NULL, text TEXT NOT NULL, call_id TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS live_events_biz ON live_events(business_id, id)");
  ready = true;
}

// Never let the feed break a call: logging failures are swallowed.
export function liveEvent(businessId: string, node: LiveNode, text: string, callId?: string | null) {
  try {
    init();
    db.prepare("INSERT INTO live_events (business_id, at, node, text, call_id) VALUES (?, ?, ?, ?, ?)").run(businessId, Date.now(), node, text.slice(0, 300), callId ?? null);
  } catch (e) {
    console.error("live event not saved:", e instanceof Error ? e.message : e);
  }
}

// The first sign of a call (a status update or Maya's first tool call) opens it on the board, once.
export function liveCallStarted(businessId: string, callId: string | undefined, from?: string | null) {
  if (!callId) return;
  init();
  if (db.prepare("SELECT 1 FROM live_events WHERE business_id = ? AND call_id = ? AND node = 'call'").get(businessId, callId)) return;
  const digits = String(from ?? "").replace(/\D/g, "");
  liveEvent(businessId, "call", digits.length >= 7 ? `Incoming call from ···${digits.slice(-4)}` : "Incoming call", callId);
}

export function liveEvents(businessId: string, after = 0, limit = 60): LiveEvent[] {
  init();
  const rows = db.prepare("SELECT id, at, node, text, call_id FROM live_events WHERE business_id = ? AND id > ? ORDER BY id DESC LIMIT ?").all(businessId, after, limit) as LiveEvent[];
  return rows.reverse();
}

// A call is "on" from its first event until it ends (or goes quiet for 20 minutes).
export function liveActiveCall(businessId: string): { call_id: string; text: string; at: number } | null {
  init();
  const r = db.prepare(`SELECT call_id, text, at FROM live_events e WHERE business_id = ? AND node = 'call' AND at > ?
    AND NOT EXISTS (SELECT 1 FROM live_events x WHERE x.business_id = e.business_id AND x.call_id = e.call_id AND x.node = 'ended')
    ORDER BY id DESC LIMIT 1`).get(businessId, Date.now() - 20 * 60_000) as { call_id: string; text: string; at: number } | undefined;
  return r ?? null;
}
