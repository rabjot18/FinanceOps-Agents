import { cookies } from "next/headers";
import { CasesTabs } from "@/components/Sections";

// Cases: every money case (FinanceOps' case list, with its own state filter and search), and Results
// (what the money agents achieved, FinanceOps' outcomes screen). Both are FinanceOps screens shown inside Pulse.
export default async function CasesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const view = (await searchParams).view === "results" ? "results" : "all";
  const t = (await cookies()).get("pulse_theme")?.value;
  const theme = t === "light" || t === "system" ? t : "dark";
  return (
    <div className="money-split">
      <CasesTabs active={view} />
      <iframe key={view} className="money-frame" src={`/finance/app/?theme=${theme}#${view === "results" ? "/outcomes" : "/cases"}`} title={view === "results" ? "Money: Results" : "Money: Cases"} />
    </div>
  );
}
