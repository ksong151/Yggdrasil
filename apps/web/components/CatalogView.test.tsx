import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServiceList } from "@catalog/shared";
import { CatalogView } from "./CatalogView";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const svc = (name: string, owner: string, language: string) => ({
  id: `acme.${name}`,
  name,
  description: `${name} description`,
  repo: name,
  language,
  framework: null,
  owners: [owner],
  ci: null,
});
const all: ServiceList = {
  items: [
    svc("checkout-api", "@acme/payments", "TypeScript"),
    svc("inventory-service", "@acme/fulfillment", "Go"),
    svc("recommendations", "@acme/data", "Python"),
  ],
  total: 3,
  page: 1,
  pageSize: 20,
};
const facets = {
  owners: ["@acme/data", "@acme/fulfillment", "@acme/payments"],
  languages: ["Go", "Python", "TypeScript"],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  // The fake API filters by name substring, like the real one.
  fetchMock = vi.fn(async (url: string) => {
    const q = new URL(url, "http://localhost").searchParams.get("q") ?? "";
    const items = all.items.filter((s) => s.name.includes(q));
    return new Response(JSON.stringify({ ...all, items, total: items.length }));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const renderView = () =>
  render(<CatalogView orgId="acme" initial={all} initialQuery={{ page: 1 }} facets={facets} />);

describe("CatalogView", () => {
  it("shows every service with its owner and language", () => {
    renderView();
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByRole("link", { name: "checkout-api" }).getAttribute("href")).toBe(
      "/services/acme.checkout-api",
    );
    expect(within(rows[0]!).getByText("@acme/payments")).toBeTruthy();
    expect(within(rows[1]!).getByText("Go")).toBeTruthy();
    expect(screen.getByText("3 services")).toBeTruthy();
  });

  it("shows the repo only when it differs from the service name", () => {
    render(
      <CatalogView
        orgId="acme"
        initial={{
          ...all,
          items: [
            { ...svc("checkout-api", "@acme/payments", "TypeScript"), repo: "storefront" },
            svc("inventory-service", "@acme/fulfillment", "Go"),
          ],
          total: 2,
        }}
        initialQuery={{ page: 1 }}
        facets={facets}
      />,
    );
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]!).getByText("in storefront")).toBeTruthy();
    expect(within(rows[1]!).queryByText(/^in /)).toBeNull();
  });

  it("shows a CI badge only for services with synced runs", () => {
    render(
      <CatalogView
        orgId="acme"
        initial={{
          ...all,
          items: [
            { ...svc("checkout-api", "@acme/payments", "TypeScript"), ci: "failing" },
            { ...svc("inventory-service", "@acme/fulfillment", "Go"), ci: "passing" },
            svc("recommendations", "@acme/data", "Python"),
          ],
        }}
        initialQuery={{ page: 1 }}
        facets={facets}
      />,
    );
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]!).getByText("CI failing")).toBeTruthy();
    expect(within(rows[1]!).getByText("CI passing")).toBeTruthy();
    expect(within(rows[2]!).queryByText(/^CI /)).toBeNull();
  });

  it("filters results as you type", async () => {
    renderView();
    fireEvent.change(screen.getByLabelText("Search services"), { target: { value: "inv" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/orgs/acme/services?q=inv", expect.anything());
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "inventory-service" })).toBeTruthy();
    expect(screen.getByText("1 service")).toBeTruthy();
  });

  it("shows an empty state when nothing matches", async () => {
    renderView();
    fireEvent.change(screen.getByLabelText("Search services"), { target: { value: "zzz" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(screen.getByText("No services match.")).toBeTruthy();
  });

  it("sends owner and language filters to the API", async () => {
    renderView();
    fireEvent.change(screen.getByLabelText("Filter by language"), { target: { value: "Go" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/services?language=Go",
      expect.anything(),
    );
  });

  it("sends the CI status filter to the API", async () => {
    renderView();
    fireEvent.change(screen.getByLabelText("Filter by CI status"), {
      target: { value: "failing" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/orgs/acme/services?ci=failing", expect.anything());
  });

  it("focuses the search box when you press /", () => {
    renderView();
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(screen.getByLabelText("Search services"));
  });
});
