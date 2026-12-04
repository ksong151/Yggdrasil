// How a GitHub Actions run reads in the UI (spec 05). Pure, shared by the
// read-side queries and their tests.

export type CiState = "passing" | "failing" | "running" | "other";
export type CiBadge = "passing" | "failing" | "running";

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);

/** A run's display state from GitHub's `status` and `conclusion`. */
export function runState(status: string, conclusion: string | null): CiState {
  if (status !== "completed") return "running";
  if (conclusion === "success") return "passing";
  if (conclusion && FAILED.has(conclusion)) return "failing";
  return "other";
}

/**
 * One badge for a service from the latest run of each workflow covering it:
 * any failing beats running beats passing. null when there's nothing to show.
 */
export function ciBadge(states: readonly (CiState | null)[]): CiBadge | null {
  for (const badge of ["failing", "running", "passing"] as const) {
    if (states.includes(badge)) return badge;
  }
  return null;
}
