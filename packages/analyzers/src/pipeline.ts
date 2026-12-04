// Org-level pipeline: discovery -> every analyzer per service -> internal edges.
// Pure: the seed script loads files and writes the result to Postgres.
import { slugify, type AnalyzerWarning, type Fact } from "@catalog/shared";
import { discoverServices, type DiscoveredService, type RepoSnapshot } from "./discovery";
import { byCodePoint } from "./paths";
import { analyzers } from "./registry";
import { duplicatePublishers, resolveInternalDependencies, type InternalEdge } from "./resolve";

export interface AnalyzedService extends DiscoveredService {
  facts: Fact[];
  /** Analyzer warnings plus repo-level warnings (e.g. a broken pnpm-workspace.yaml). */
  warnings: AnalyzerWarning[];
}

export interface OrgAnalysis {
  services: AnalyzedService[];
  edges: InternalEdge[];
  /** Repo-level warnings, including fetch warnings (also attached to each of that repo's services). */
  warnings: AnalyzerWarning[];
}

/** Make slugs unique across the org: slug, then repo-slug, then repo-root, then a counter. */
export function uniqueSlugs(services: readonly DiscoveredService[]): DiscoveredService[] {
  const taken = new Set<string>();
  const counts = new Map<string, number>();
  for (const s of services) counts.set(s.slug, (counts.get(s.slug) ?? 0) + 1);
  return services.map((s) => {
    const collides = (counts.get(s.slug) ?? 0) > 1;
    // A colliding slug is never used as-is, so neither service "wins" the plain name.
    const candidates = [
      s.slug,
      slugify(`${s.repo}-${s.slug}`),
      slugify(`${s.repo}-${s.root}`),
    ].filter((c, i) => !(collides && c === s.slug) || (i === 0 && !collides));
    let slug = candidates.find((c) => c && !taken.has(c));
    for (let n = 2; !slug; n++) {
      const base = slugify(`${s.repo}-${s.slug}`);
      if (!taken.has(`${base}-${n}`)) slug = `${base}-${n}`;
    }
    taken.add(slug);
    return { ...s, slug };
  });
}

export function analyzeOrg(repos: readonly RepoSnapshot[]): OrgAnalysis {
  const warnings: AnalyzerWarning[] = [];
  const repoWarnings = new Map<string, AnalyzerWarning[]>();
  const discovered: DiscoveredService[] = [];
  for (const repo of [...repos].sort((a, b) => byCodePoint(a.metadata.name, b.metadata.name))) {
    const result = discoverServices(repo);
    const repoLevel = [...(repo.warnings ?? []), ...result.warnings];
    discovered.push(...result.services);
    warnings.push(...repoLevel);
    repoWarnings.set(repo.metadata.name, repoLevel);
  }

  const filesByRepo = new Map(repos.map((r) => [r.metadata.name, r.files]));
  const services: AnalyzedService[] = uniqueSlugs(discovered).map((s) => {
    const input = { repo: s.repo, root: s.root, files: filesByRepo.get(s.repo) ?? {} };
    const facts: Fact[] = [];
    const serviceWarnings: AnalyzerWarning[] = [...(repoWarnings.get(s.repo) ?? [])];
    for (const name of Object.keys(analyzers).sort(byCodePoint)) {
      const result = analyzers[name]?.(input);
      facts.push(...(result?.facts ?? []));
      serviceWarnings.push(...(result?.warnings ?? []));
    }
    return { ...s, facts, warnings: serviceWarnings };
  });

  const serviceFacts = services.map((s) => ({ id: s.slug, facts: s.facts }));
  for (const dup of duplicatePublishers(serviceFacts)) {
    services
      .find((s) => s.slug === dup.serviceId)
      ?.warnings.push({
        source: dup.fact.source,
        message: `package "${dup.fact.name}" is also published by ${dup.winner}; dependencies on it resolve to ${dup.winner}`,
      });
  }
  const edges = resolveInternalDependencies(serviceFacts);
  return { services, edges, warnings };
}
