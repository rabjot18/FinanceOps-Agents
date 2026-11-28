import Link from "next/link";

// Second-level tabs inside one sidebar tab (Receptionist, My decisions, Cases). Plain links, so they work
// in server components; the page says which one is active.
export type Section = { id?: string; href: string; label: string; count?: number };

export function SectionTabs({ items, active, label }: { items: Section[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="section-tabs">
      {items.map((t) => (
        <Link key={t.href} href={t.href} aria-current={(t.id ?? t.href) === active ? "page" : undefined}>
          {t.label}
          {t.count ? <span className="section-count">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

// Everything about the receptionist itself: the day's calls, every call, the numbers, and the settings
// (including the money agents and their policy, which are configuration too).
export const RECEPTIONIST_TABS: Section[] = [
  { href: "/dashboard/receptionist", label: "Today" },
  { href: "/dashboard/history", label: "Call history" },
  { href: "/dashboard/analytics", label: "Stats" },
  { href: "/dashboard/settings", label: "Settings" },
  { href: "/dashboard/money/agents", label: "Money agents" },
  { href: "/dashboard/money/policy", label: "Money policy" },
];

export function ReceptionistTabs({ active }: { active: string }) {
  return <SectionTabs items={RECEPTIONIST_TABS} active={active} label="Receptionist" />;
}

export function CasesTabs({ active }: { active: "all" | "results" | "" }) {
  return (
    <SectionTabs label="Cases" active={active} items={[
      { id: "all", href: "/dashboard/cases", label: "All cases" },
      { id: "results", href: "/dashboard/cases?view=results", label: "Results" },
    ]} />
  );
}
