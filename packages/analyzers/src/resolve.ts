// Org-wide step after all services are analyzed: which dependencies are other services.
import type { Ecosystem, Fact, FactOf } from "@catalog/shared";
import { byCodePoint } from "./paths";

export interface ServiceFacts {
  id: string;
  facts: readonly Fact[];
}

export interface InternalEdge {
  from: string;
  to: string;
  dependency: FactOf<"dependency">;
}

/** PEP 503 for Python; npm and Go names are compared exactly. */
export function normalizePackageName(ecosystem: Ecosystem, name: string): string {
  return ecosystem === "pypi" ? name.toLowerCase().replace(/[-_.]+/g, "-") : name;
}

const key = (ecosystem: Ecosystem, name: string) =>
  `${ecosystem}:${normalizePackageName(ecosystem, name)}`;

/**
 * Lookup from (ecosystem, package name) to the service that publishes it.
 * If two services publish the same name, the first by id wins.
 */
export function packagePublishers(
  services: readonly ServiceFacts[],
): (ecosystem: Ecosystem, name: string) => string | undefined {
  const publishers = new Map<string, string>();
  for (const s of [...services].sort((a, b) => byCodePoint(a.id, b.id))) {
    for (const f of s.facts) {
      const k = f.kind === "package" ? key(f.ecosystem, f.name) : null;
      if (k && !publishers.has(k)) publishers.set(k, s.id);
    }
  }
  return (ecosystem, name) => publishers.get(key(ecosystem, name));
}

/** One edge per (from, to) pair, citing the first dependency that links them. */
export function resolveInternalDependencies(services: readonly ServiceFacts[]): InternalEdge[] {
  const publisherOf = packagePublishers(services);
  const edges: InternalEdge[] = [];
  const seen = new Set<string>();
  for (const s of services) {
    for (const f of s.facts) {
      if (f.kind !== "dependency") continue;
      const to = publisherOf(f.ecosystem, f.name);
      const edgeKey = `${s.id}->${to}`;
      if (!to || to === s.id || seen.has(edgeKey)) continue;
      seen.add(edgeKey);
      edges.push({ from: s.id, to, dependency: f });
    }
  }
  return edges.sort((a, b) => byCodePoint(a.from, b.from) || byCodePoint(a.to, b.to));
}
