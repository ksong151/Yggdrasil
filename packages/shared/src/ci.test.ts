// Display state of a GitHub Actions run and the catalog badge (spec 05, requirements 10-11).
import { describe, expect, it } from "vitest";
import { ciBadge, runState, type CiState } from "./ci";

const NOT_COMPLETED = ["in_progress", "queued", "waiting", "requested", "pending"];

describe("runState", () => {
  // AC: runState maps each status/conclusion in requirement 10.
  it("is passing for a completed, successful run", () => {
    expect(runState("completed", "success")).toBe("passing");
  });

  it("is failing for completed runs that failed, timed out or failed to start", () => {
    expect(runState("completed", "failure")).toBe("failing");
    expect(runState("completed", "timed_out")).toBe("failing");
    expect(runState("completed", "startup_failure")).toBe("failing");
  });

  it("is other for completed runs with any other conclusion", () => {
    for (const conclusion of [
      "cancelled",
      "skipped",
      "neutral",
      "action_required",
      "stale",
      null,
    ]) {
      expect(runState("completed", conclusion), String(conclusion)).toBe("other");
    }
  });

  it("is running for every status other than completed, whatever the conclusion", () => {
    for (const status of NOT_COMPLETED) {
      expect(runState(status, null), status).toBe("running");
    }
    // Requirement 10 keys "running" on status alone.
    expect(runState("in_progress", "failure")).toBe("running");
    expect(runState("queued", "success")).toBe("running");
  });
});

describe("ciBadge", () => {
  // AC: ciBadge follows the precedence in requirement 11 and returns null for no runs.
  it("is null when there are no runs", () => {
    expect(ciBadge([])).toBeNull();
    expect(ciBadge([null])).toBeNull();
    expect(ciBadge([null, null])).toBeNull();
  });

  it("is null when every run is in some other state", () => {
    expect(ciBadge(["other"])).toBeNull();
    expect(ciBadge(["other", null, "other"])).toBeNull();
  });

  it("is failing when any covering workflow's latest run fails", () => {
    expect(ciBadge(["failing"])).toBe("failing");
    expect(ciBadge(["passing", "running", "failing"])).toBe("failing");
    expect(ciBadge(["failing", "passing", "running"])).toBe("failing");
    expect(ciBadge([null, "other", "failing"])).toBe("failing");
  });

  it("is running when none fails and any is running", () => {
    expect(ciBadge(["running"])).toBe("running");
    expect(ciBadge(["passing", "running"])).toBe("running");
    expect(ciBadge(["running", "passing", null, "other"])).toBe("running");
  });

  it("is passing when none fails or runs and any passes", () => {
    expect(ciBadge(["passing"])).toBe("passing");
    expect(ciBadge(["passing", null])).toBe("passing");
    expect(ciBadge(["other", "passing"])).toBe("passing");
  });

  it("does not depend on order", () => {
    const states: (CiState | null)[] = [null, "other", "passing", "running"];
    expect(ciBadge(states)).toBe("running");
    expect(ciBadge([...states].reverse())).toBe("running");
  });

  // End to end with runState: one cancelled run doesn't hide a green one.
  it("combines runState results", () => {
    const states = [
      runState("completed", "cancelled"),
      runState("completed", "success"),
      runState("completed", "skipped"),
    ];
    expect(ciBadge(states)).toBe("passing");
    expect(ciBadge([...states, runState("completed", "timed_out")])).toBe("failing");
  });
});
