// Runs once when the FinanceOps server starts (Next.js instrumentation hook). Starts the morning-briefing clock: every
// 10 minutes it checks which businesses have passed 7am today in their own time zone and sends each its briefing once.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as unknown as { __pulseBriefingClock?: NodeJS.Timeout };
  if (g.__pulseBriefingClock) return; // one clock per server process, even across reloads in development
  const { briefingTick } = await import("./lib/briefing");
  const tick = () => briefingTick().catch((e) => console.error("briefing clock:", e instanceof Error ? e.message : e));
  g.__pulseBriefingClock = setInterval(tick, 10 * 60_000);
  setTimeout(tick, 30_000); // and shortly after start, so a restart after 7am still sends today's
}
