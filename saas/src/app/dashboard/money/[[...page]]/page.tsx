import { notFound } from "next/navigation";
import { cookies } from "next/headers";

// The Money section: FinanceOps' screens (its "inside FinanceOps" build) shown in FinanceOps' shell. FinanceOps uses hash routes,
// so each FinanceOps URL opens the matching FinanceOps screen; navigation inside the screen stays inside it.
const SCREENS: Record<string, { hash: string; title: string }> = {
  "": { hash: "/", title: "Flow" },
  decisions: { hash: "/decisions", title: "Your decisions" },
  outcomes: { hash: "/outcomes", title: "Outcomes" },
  cases: { hash: "/cases", title: "Cases" },
  activity: { hash: "/activity", title: "Activity" },
  agents: { hash: "/agents", title: "Agents" },
  policy: { hash: "/policy", title: "Policy" },
  demo: { hash: "/demo", title: "Demo lab" },
};

export default async function MoneyPage({ params }: { params: Promise<{ page?: string[] }> }) {
  const parts = (await params).page ?? [];
  // A single case, e.g. linked from a call about money: /dashboard/money/cases/<case id>
  const screen = parts[0] === "cases" && parts[1] ? { hash: `/cases/${encodeURIComponent(decodeURIComponent(parts[1]))}`, title: "Case" } : SCREENS[parts.join("/")];
  if (!screen) notFound();
  const t = (await cookies()).get("pulse_theme")?.value;
  const theme = t === "light" || t === "system" ? t : "dark";
  return <iframe className="money-frame" src={`/finance/app/?theme=${theme}#${screen.hash}`} title={`Money: ${screen.title}`} />;
}
