// Template for packages/analyzers/src/<name>.ts.
// Types come from packages/shared once the alpha defines them; adjust names to match CONTRACT.md.
import type { AnalyzerInput, AnalyzerResult, Fact } from "@catalog/shared";

export const name = "example";

export function analyze(input: AnalyzerInput): AnalyzerResult {
  const path = "example.json";
  const content = input.files[path];
  if (content === undefined) return { facts: [], diagnostics: [] };

  try {
    const parsed: unknown = JSON.parse(content);
    if (typeof parsed !== "object" || parsed === null || !("owner" in parsed)) {
      return {
        facts: [],
        diagnostics: [{ source: { repo: input.repo, path }, message: "missing owner field" }],
      };
    }
    const fact: Fact = {
      kind: "owner",
      value: String((parsed as { owner: unknown }).owner),
      source: { repo: input.repo, path },
    };
    return { facts: [fact], diagnostics: [] };
  } catch (err) {
    return {
      facts: [],
      diagnostics: [{ source: { repo: input.repo, path }, message: `invalid JSON: ${String(err)}` }],
    };
  }
}
