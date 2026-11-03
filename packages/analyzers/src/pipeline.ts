// Org-level pipeline: discovery -> every analyzer per service -> internal edges.
// Pure: the seed script loads files and writes the result to Postgres.
import type { AnalyzerWarning, Fact } from "@catalog/shared";
import { discoverServices, type DiscoveredService, type RepoSnapshot } from "./discovery";
import { analyzers } from "./registry";
import { resolveInternalDependencies, type InternalEdge } from "./resolve";

export interface AnalyzedService extends DiscoveredService {
  facts: Fact[];
  warnings: AnalyzerWarning[];
}

export interface OrgAnalysis {
  services: AnalyzedService[];
  edges: InternalEdge[];
  /** Repo-level warnings (e.g. a broken pnpm-workspace.yaml). */
  warnings: AnalyzerWarning[];
}

export function analyzeOrg(repos: readonly RepoSnapshot[]): OrgAnalysis {
  const warnings: AnalyzerWarning[] = [];
  const discovered: DiscoveredService[] = [];
  for (const repo of [...repos].sort((a, b) => a.metadata.name.localeCompare(b.metadata.name))) {
    const result = discoverServices(repo);
    discovered.push(...result.services);
    warnings.push(...result.warnings);
  }

  // Slugs must be unique across the org; prefix the repo name on collision.
  const counts = new Map<string, number>();
  for (const s of discovered) counts.set(s.slug, (counts.get(s.slug) ?? 0) + 1);
  const unique = discovered.map((s) =>
    (counts.get(s.slug) ?? 0) > 1 && s.root ? { ...s, slug: `${s.repo}-${s.slug}` } : s,
  );

  const filesByRepo = new Map(repos.map((r) => [r.metadata.name, r.files]));
  const services: AnalyzedService[] = unique.map((s) => {
    const input = { repo: s.repo, root: s.root, files: filesByRepo.get(s.repo) ?? {} };
    const facts: Fact[] = [];
    const serviceWarnings: AnalyzerWarning[] = [];
    for (const name of Object.keys(analyzers).sort()) {
      const result = analyzers[name]?.(input);
      facts.push(...(result?.facts ?? []));
      serviceWarnings.push(...(result?.warnings ?? []));
    }
    return { ...s, facts, warnings: serviceWarnings };
  });

  const edges = resolveInternalDependencies(services.map((s) => ({ id: s.slug, facts: s.facts })));
  return { services, edges, warnings };
}
