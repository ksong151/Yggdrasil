// Org-wide step after all services are analyzed: which dependencies are other services.
import type { Ecosystem, Fact, FactOf } from "@catalog/shared";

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

export function resolveInternalDependencies(services: readonly ServiceFacts[]): InternalEdge[] {
  const publishers = new Map<string, string>();
  for (const s of services) {
    for (const f of s.facts)
      if (f.kind === "package") publishers.set(key(f.ecosystem, f.name), s.id);
  }
  const edges: InternalEdge[] = [];
  const seen = new Set<string>();
  for (const s of services) {
    for (const f of s.facts) {
      if (f.kind !== "dependency") continue;
      const to = publishers.get(key(f.ecosystem, f.name));
      const edgeKey = `${s.id}->${to}`;
      if (!to || to === s.id || seen.has(edgeKey)) continue;
      seen.add(edgeKey);
      edges.push({ from: s.id, to, dependency: f });
    }
  }
  return edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}
