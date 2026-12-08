// Shared mocks for route tests: a fake session and fake @catalog/db queries.
import { vi } from "vitest";

export const session = { user: null as { id: string; email: string; name: string } | null };
export const signedIn = () => {
  session.user = { id: "u1", email: "demo@example.com", name: "Demo User" };
};
export const signedOut = () => {
  session.user = null;
};

export const db = {
  findUser: vi.fn(async (id: string) => (id === "u1" ? { email: null } : null)),
  dbHealthy: vi.fn(async () => true),
  isMember: vi.fn(async (userId: string, orgId: string) => userId === "u1" && orgId === "acme"),
  orgExists: vi.fn(async (orgId: string) => orgId === "acme" || orgId === "globex"),
  listServices: vi.fn(),
  getService: vi.fn(),
  getGraph: vi.fn(),
  orgInstallationId: vi.fn(async (orgId: string): Promise<string | null> =>
    orgId === "acme" ? "7" : null,
  ),
  disconnectInstallation: vi.fn(async (_installationId: string) => 1),
  enqueueSync: vi.fn(async (_installationId: string, _reason: string) => ({
    id: "job1",
    created: true,
  })),
};

export const req = (path: string) => new Request(`http://localhost${path}`);
export const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
