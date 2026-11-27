import { businessFor, requireUser } from "@/lib/auth";
import { listCalls, type CallRow } from "@/lib/calls";
import { PageHead } from "@/components/Dashboard";
import { AppointmentBook, type ApptGroup } from "@/components/Appointments";
import { financeAvailable, priceFor, syncDemoCustomers } from "@/lib/finance";
import { syncConfirmationCalls } from "@/lib/retell-lines";

const DAY = 86_400_000;
const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const ymdIn = (ms: number, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(ms);
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const longDate = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

// Read the day and time a caller asked for out of what the receptionist wrote down ("Thursday 2:30 pm",
// "Tomorrow 11:00 am", "today 4:15 pm"), relative to the day they called. Anything vaguer stays unsettled.
function requested(c: CallRow, tz: string): { ymd: string | null; time: string | null; mins: number } {
  const text = (c.appointment_time ?? "").toLowerCase();
  const called = ymdIn(c.started_at, tz);
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  const part = /morning/.test(text) ? "Morning" : /afternoon/.test(text) ? "Afternoon" : /evening/.test(text) ? "Evening" : null;
  const time = m ? `${Number(m[1])}${m[2] && m[2] !== "00" ? `:${m[2]}` : ""} ${m[3]}` : part;
  const mins = m ? ((Number(m[1]) % 12) + (m[3] === "pm" ? 12 : 0)) * 60 + Number(m[2] ?? 0) : part === "Morning" ? 540 : part === "Afternoon" ? 780 : part === "Evening" ? 1080 : 1440;
  if (/\bnext week\b/.test(text)) return { ymd: null, time, mins };
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(text)) return { ymd: called, time, mins };
  if (/\btomorrow\b/.test(text)) return { ymd: addDays(called, 1), time, mins };
  const w = WEEK.findIndex((d) => new RegExp(`\\b${d}\\b`).test(text));
  if (w >= 0) {
    const dow = new Date(called + "T12:00:00Z").getUTCDay();
    return { ymd: addDays(called, (w - dow + 7) % 7 || 7), time, mins };
  }
  return { ymd: null, time, mins };
}

export default async function AppointmentsPage() {
  const u = await requireUser();
  const b = businessFor(u.id);
  const tz = b.profile.timezone;
  await syncDemoCustomers(b).catch(() => 0); // synthetic plumbing customers from "Run the flow"
  await syncConfirmationCalls(b).catch(() => 0); // answers from Maya's outgoing calls, if a webhook was missed
  const reqs = listCalls(b.id).filter((c) => c.call_type !== "outbound_call" && (c.outcome === "Booked" || c.outcome === "Request" || c.appointment_time));
  const today = ymdIn(Date.now(), tz);
  const tomorrow = addDays(today, 1);

  // Order of the page: bookings still to confirm (by the day asked for, upcoming first, then any whose day has
  // passed), then those with no day agreed yet, then everything already confirmed at the bottom.
  type Item = { c: CallRow; time: string | null; mins: number; ymd: string | null };
  const items: Item[] = reqs.map((c) => { const r = requested(c, tz); return { c, time: r.time, mins: r.mins, ymd: r.ymd }; });
  const byDay = new Map<string, Item[]>();
  for (const it of items.filter(({ c }) => !c.done)) {
    const key = it.ymd === null ? "unsettled" : it.ymd < today ? "earlier" : it.ymd;
    byDay.set(key, [...(byDay.get(key) ?? []), it]);
  }
  const order = (k: string) => (k === "unsettled" ? "9" : k === "earlier" ? "8" : `1${k}`);
  const groups: ApptGroup[] = [...byDay]
    .sort(([a], [z]) => order(a).localeCompare(order(z)))
    .map(([key, its]) => ({
      key,
      label: key === "unsettled" ? "Day not settled" : key === "earlier" ? "Date already passed" : key === today ? "Today" : key === tomorrow ? "Tomorrow" : longDate(key),
      sub: key === today || key === tomorrow ? longDate(key) : key === "unsettled" ? "call to agree a day" : key === "earlier" ? "still not confirmed" : undefined,
      items: its.sort((a, z) => a.mins - z.mins).map(({ c, time }) => ({ c, time })),
    }));
  const confirmed = items.filter(({ c }) => c.done).sort((a, z) => {
    const ka = a.ymd ?? "", kz = z.ymd ?? "";
    const upA = ka >= today, upZ = kz >= today;
    if (upA !== upZ) return upA ? -1 : 1; // upcoming before past
    if (ka !== kz) return upA ? ka.localeCompare(kz) : kz.localeCompare(ka); // upcoming: soonest first; past: newest first
    return a.mins - z.mins;
  });
  const shortDay = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (confirmed.length)
    groups.push({
      key: "confirmed",
      label: "Confirmed",
      sub: `${confirmed.length} booking${confirmed.length === 1 ? "" : "s"}, upcoming first`,
      items: confirmed.map(({ c, time, ymd }) => ({ c, time: ymd ? `${ymd === today ? "Today" : shortDay(ymd)}${time ? ` · ${time}` : ""}` : time })),
    });
  const open = reqs.filter((c) => !c.done).length;

  return (
    <div>
      <PageHead title="Appointments"
        sub={reqs.length ? `${open} booking request${open === 1 ? "" : "s"} to confirm, at the top, by the day the caller asked for. Confirmed bookings are at the bottom.` : `Booking requests ${b.profile.receptionist.name} takes land here.`} />
      <AppointmentBook groups={groups} timezone={tz}
        money={financeAvailable() ? {
          currency: process.env.FINANCEOPS_CURRENCY || "CAD",
          prices: Object.fromEntries(reqs.map((c) => [c.id, priceFor(c.service, b.profile.catalog, process.env.FINANCEOPS_CURRENCY || "CAD")])),
        } : null} />
      <p className="small mt-8">Days are read from what the caller said. Live calendar booking arrives with calendar connections.</p>
    </div>
  );
}
