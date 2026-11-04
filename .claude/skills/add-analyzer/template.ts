// Template for packages/analyzers/src/<name>.ts. See packages/analyzers/CONTRACT.md.
import type { AnalyzerResult, Fact, RepoFiles } from "@catalog/shared";
import { joinRoot } from "./paths";

export function exampleAnalyzer(input: RepoFiles): AnalyzerResult {
  const path = joinRoot(input.root, "example.json");
  const content = input.files[path];
  if (content === undefined) return { facts: [], warnings: [] };

  const source = { repo: input.repo, path };
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    return { facts: [], warnings: [{ source, message: `invalid JSON: ${String(err)}` }] };
  }
  if (typeof parsed !== "object" || parsed === null || !("owner" in parsed)) {
    return { facts: [], warnings: [{ source, message: "missing owner field" }] };
  }
  const fact: Fact = {
    kind: "owner",
    handle: String(parsed.owner),
    ownerType: "name",
    confidence: "low",
    source,
  };
  return { facts: [fact], warnings: [] };
}
