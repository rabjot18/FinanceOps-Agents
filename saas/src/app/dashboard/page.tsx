import { businessFor, requireUser } from "@/lib/auth";
import { BriefingCard, WelcomeNote } from "@/components/Dashboard";
import { buildBriefing } from "@/lib/briefing";
import LiveFlow from "@/components/LiveFlow";

export const metadata = { title: "Flow · FinanceOps" };

// Flow, the home tab: every agent on one board (front desk above, money below), updating as calls and
// payments happen, with the morning briefing underneath.
export default async function FlowPage({ searchParams }: PageProps<"/dashboard">) {
  const welcome = (await searchParams).welcome === "1";
  const u = await requireUser();
  const b = businessFor(u.id);
  const briefing = await buildBriefing(b);
  return (
    <div>
      {welcome && <div className="mb-5"><WelcomeNote name={b.profile.receptionist.name} /></div>}
      <LiveFlow />
      <div className="mt-8"><BriefingCard br={briefing} /></div>
    </div>
  );
}
