// Owners analyzer: CODEOWNERS first, manifest author/maintainers as a low-confidence fallback.
import { matchPattern } from "codeowners-utils";
import type { AnalyzerResult, AnalyzerWarning, Fact, OwnerType, RepoFiles } from "@catalog/shared";
import { primaryManifest } from "./manifests";
import { joinRoot } from "./paths";

/** GitHub's lookup order. */
export const CODEOWNERS_PATHS = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"];

interface Rule {
  pattern: string;
  owners: string[];
  line: number;
}

export function ownerType(handle: string): OwnerType {
  if (handle.startsWith("@")) return handle.includes("/") ? "team" : "user";
  return handle.includes("@") ? "email" : "name";
}

function parseCodeowners(
  repo: string,
  path: string,
  content: string,
): { rules: Rule[]; warnings: AnalyzerWarning[] } {
  const rules: Rule[] = [];
  const warnings: AnalyzerWarning[] = [];
  content.split("\n").forEach((raw, i) => {
    const line = i + 1;
    // A comment starts with "#" at the line start or after whitespace; "\#" is a literal "#"
    // (the backslash is kept: the pattern matcher understands it).
    const text = raw.replace(/(^|\s)#.*$/, "$1").trim();
    if (!text) return;
    const [pattern = "", ...owners] = text.split(/\s+/);
    if (owners.length === 0 && pattern.includes("@")) {
      warnings.push({
        source: { repo, path, line },
        message: `"${pattern}" looks like an owner without a file pattern`,
      });
      return;
    }
    const bad = owners.filter((o) => !o.includes("@"));
    if (bad.length > 0) {
      warnings.push({
        source: { repo, path, line },
        message: `invalid owner(s): ${bad.join(", ")}`,
      });
    }
    rules.push({ pattern, owners: owners.filter((o) => o.includes("@")), line });
  });
  return { rules, warnings };
}

/** Name or email from "Name <email>" (email preferred: it's actionable). */
function personHandle(personText: string): string {
  const email = /<([^>]+@[^>]+)>/.exec(personText)?.[1];
  return email ?? personText.trim();
}

export function ownersAnalyzer(input: RepoFiles): AnalyzerResult {
  const { repo, root, files } = input;
  const warnings: AnalyzerWarning[] = [];
  const manifest = primaryManifest(files, root);
  // The file that stands for the service when matching CODEOWNERS patterns.
  const target = manifest?.path ?? joinRoot(root, "README.md");

  const codeownersPath = CODEOWNERS_PATHS.find((p) => files[p] !== undefined);
  if (codeownersPath) {
    const parsed = parseCodeowners(repo, codeownersPath, files[codeownersPath] ?? "");
    warnings.push(...parsed.warnings);
    let match: Rule | undefined;
    for (const rule of parsed.rules) {
      try {
        if (matchPattern(target, rule.pattern)) match = rule; // last match wins
      } catch {
        warnings.push({
          source: { repo, path: codeownersPath, line: rule.line },
          message: `unparseable pattern "${rule.pattern}"`,
        });
      }
    }
    if (match && match.owners.length > 0) {
      const facts: Fact[] = match.owners.map((handle) => ({
        kind: "owner",
        handle,
        ownerType: ownerType(handle),
        confidence: "high",
        source: { repo, path: codeownersPath, line: match.line },
      }));
      return { facts, warnings };
    }
  }

  const facts: Fact[] = (manifest?.people ?? []).map((p) => {
    const handle = personHandle(p);
    return {
      kind: "owner",
      handle,
      ownerType: ownerType(handle),
      confidence: "low",
      source: { repo, path: manifest?.path ?? target },
    };
  });
  return { facts, warnings };
}
