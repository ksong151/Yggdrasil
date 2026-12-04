import type { CiWorkflow } from "@catalog/shared";

type State = NonNullable<CiWorkflow["run"]>["state"];

const STYLE: Record<State, { label: string; className: string }> = {
  passing: { label: "Passing", className: "bg-emerald-100 text-emerald-800" },
  failing: { label: "Failing", className: "bg-red-100 text-red-800" },
  running: { label: "Running", className: "bg-sky-100 text-sky-800" },
  other: { label: "Other", className: "bg-slate-100 text-slate-700" },
};

/** A run's state as a small pill: "Passing", "Failing", "Running", or the conclusion. */
export function CiStatePill({ state, conclusion }: { state: State; conclusion?: string | null }) {
  const { label, className } = STYLE[state];
  const text = state === "other" && conclusion ? conclusion.replace(/_/g, " ") : label;
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${className}`}>{text}</span>;
}

/** The catalog row badge ("CI failing"), from ServiceListItem.ci. */
export function CiBadge({ badge }: { badge: "passing" | "failing" | "running" }) {
  const { className } = STYLE[badge];
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-xs font-medium ${className}`}
      title="Latest GitHub Actions runs on the default branch"
    >
      CI {badge}
    </span>
  );
}

/** "2026-12-01 14:03 UTC": fixed format, so server and client render the same text. */
export function formatRunTime(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}
