import { cookies } from "next/headers";
import { businessFor, requireUser } from "@/lib/auth";
import { listCalls } from "@/lib/calls";
import { CallBrowser } from "@/components/Dashboard";
import { SectionTabs } from "@/components/Sections";
import { financeAvailable, financeFlow } from "@/lib/finance";

// My decisions: everything waiting on the owner, in one place. Calls to return (urgent calls and call-back
// requests, the old "Needs you") and money cases the agents passed to the owner (FinanceOps' decisions screen).
export default async function DecisionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = (await searchParams).tab;
  const u = await requireUser();
  const b = businessFor(u.id);
  const calls = listCalls(b.id);
  const callsWaiting = calls.filter((c) => !c.done && (c.follow_up || c.urgency === "urgent")).length;
  let moneyWaiting = 0;
  if (financeAvailable()) {
    try { moneyWaiting = (await financeFlow()).cases.filter((c) => c.needs_owner).length; } catch { /* Money offline: its tab says so */ }
  }
  // Open the side that has something waiting, calls first.
  const tab = asked === "calls" || asked === "money" ? asked : callsWaiting || !moneyWaiting ? "calls" : "money";
  const tabs = (
    <SectionTabs label="My decisions" active={tab} items={[
      { id: "calls", href: "/dashboard/decisions?tab=calls", label: "Calls to return", count: callsWaiting },
      { id: "money", href: "/dashboard/decisions?tab=money", label: "Money decisions", count: moneyWaiting },
    ]} />
  );
  if (tab === "money") {
    const t = (await cookies()).get("pulse_theme")?.value;
    const theme = t === "light" || t === "system" ? t : "dark";
    return (
      <div className="money-split">
        {tabs}
        <iframe className="money-frame" src={`/finance/app/?theme=${theme}#/decisions`} title="Money: Your decisions" />
      </div>
    );
  }
  return (
    <div>
      {tabs}
      <CallBrowser calls={calls} mode="inbox" title="Calls to return" agentName={b.profile.receptionist.name} timezone={b.profile.timezone} />
    </div>
  );
}
