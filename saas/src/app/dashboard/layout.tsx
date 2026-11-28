import { redirect } from "next/navigation";
import { businessFor, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Nav } from "@/components/Dashboard";
import { financeAvailable, financeFlow } from "@/lib/finance";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const u = await requireUser();
  const b = businessFor(u.id);
  if (b.onboarding_step !== "done") redirect("/onboarding");
  // The count on "My decisions": urgent calls and call-back requests not yet ticked off, plus money cases the
  // agents passed to the owner. Money is asked for briefly; if FinanceOps is slow or offline the calls still count.
  const waiting = db
    .prepare("SELECT COUNT(*) AS n, SUM(urgency = 'urgent') AS u FROM calls WHERE business_id = ? AND done = 0 AND (follow_up = 1 OR urgency = 'urgent')")
    .get(b.id) as { n: number; u: number | null };
  const money = financeAvailable()
    ? await Promise.race([
        financeFlow().then((f) => f.cases.filter((c) => c.needs_owner).length).catch(() => 0),
        new Promise<number>((r) => setTimeout(() => r(0), 1500)),
      ])
    : 0;
  return (
    <div className="shell">
      <Nav business={b.profile.name} agentName={b.profile.receptionist.name} live={b.status === "live"} needs={waiting.n + money} urgent={waiting.u ?? 0} timezone={b.profile.timezone} />
      <main className="page">{children}</main>
    </div>
  );
}
