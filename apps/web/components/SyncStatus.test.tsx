import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SyncStatus } from "./SyncStatus";

let fetchMock: ReturnType<typeof vi.fn>;
const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SyncStatus (spec 06)", () => {
  it("shows when the org was last synced", () => {
    render(<SyncStatus orgId="acme" syncedAt="2026-12-04T14:03:27.000Z" connected={false} />);
    expect(screen.getByText("Last synced from GitHub 2026-12-04 14:03 UTC")).toBeTruthy();
  });

  it("says the data is fixture data when it was never synced, with no button", () => {
    render(<SyncStatus orgId="acme" syncedAt={null} connected={false} />);
    expect(screen.getByText("Fixture data, not synced from GitHub")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("queues a sync and says so", async () => {
    respond(202, { jobId: "j1", alreadyQueued: false });
    render(<SyncStatus orgId="acme" syncedAt="2026-12-04T14:03:00.000Z" connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/orgs/acme/sync", { method: "POST" });
    expect(screen.getByRole("status").textContent).toBe(
      "Sync queued. Refresh in a minute to see changes.",
    );
  });

  it("says when a sync is already queued", async () => {
    respond(202, { jobId: "j1", alreadyQueued: true });
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(screen.getByRole("status").textContent).toBe("A sync is already queued.");
  });

  it("shows the API's error message", async () => {
    respond(409, { error: "org is not connected to a GitHub App installation" });
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "org is not connected to a GitHub App installation",
    );
  });

  it("says the sync was queued when a 202 has an unexpected body", async () => {
    respond(202, { queued: "yes" });
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(screen.getByRole("status").textContent).toBe(
      "Sync queued. Refresh in a minute to see changes.",
    );
  });

  it("falls back to the status code when the error has no message", async () => {
    respond(500, { nope: true });
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Sync failed (500)");
  });

  it("says when the server can't be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Couldn't reach the server.");
  });

  it("disables the button while the request is in flight", async () => {
    let resolve: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    render(<SyncStatus orgId="acme" syncedAt={null} connected />);
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    const busy = await screen.findByRole("button", { name: "Queuing…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      resolve(new Response(JSON.stringify({ jobId: "j", alreadyQueued: false }), { status: 202 }));
    });
    expect(screen.getByRole("button", { name: "Sync now" })).toBeTruthy();
  });
});
