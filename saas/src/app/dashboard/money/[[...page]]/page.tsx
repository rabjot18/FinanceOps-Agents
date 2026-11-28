import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CasesTabs, ReceptionistTabs } from "@/components/Sections";

// FinanceOps' screens (its "inside Pulse" build) shown inside Pulse. FinanceOps uses hash routes, so each URL here
// opens the matching FinanceOps screen; navigation inside the screen stays inside it.
// The main money screens now live in their own tabs (Flow, My decisions, Cases); their old URLs redirect there.
const MOVED: Record<string, string> = {
  "": "/dashboard",
  decisions: "/dashboard/decisions?tab=money",
  outcomes: "/dashboard/cases?view=results",
  cases: "/dashboard/cases",
};
// Still shown here: the money agents and policy (under Receptionist), and the activity feed and demo lab (by URL).
const SCREENS: Record<string, { hash: string; title: string; under?: "receptionist" }> = {
  activity: { hash: "/activity", title: "Activity" },
  agents: { hash: "/agents", title: "Agents", under: "receptionist" },
  policy: { hash: "/policy", title: "Policy", under: "receptionist" },
  demo: { hash: "/demo", title: "Demo lab" },
};

export default async function MoneyPage({ params }: { params: Promise<{ page?: string[] }> }) {
  const parts = (await params).page ?? [];
  const key = parts.join("/");
  if (key in MOVED) redirect(MOVED[key]);
  // A single case, e.g. linked from a call about money: /dashboard/money/cases/<case id>
  const isCase = parts[0] === "cases" && parts.length === 2;
  const screen = isCase ? { hash: `/cases/${encodeURIComponent(decodeURIComponent(parts[1]))}`, title: "Case" } : SCREENS[key];
  if (!screen) notFound();
  const t = (await cookies()).get("pulse_theme")?.value;
  const theme = t === "light" || t === "system" ? t : "dark";
  const frame = <iframe className="money-frame" src={`/finance/app/?theme=${theme}#${screen.hash}`} title={`Money: ${screen.title}`} />;
  if (isCase) return <div className="money-split"><CasesTabs active="" />{frame}</div>;
  if ("under" in screen && screen.under === "receptionist") return <div className="money-split"><ReceptionistTabs active={`/dashboard/money/${key}`} />{frame}</div>;
  return frame;
}
