/** Where a fact came from: a file in a repo (repo-relative path). */
export interface Source {
  repo: string;
  path: string;
  line?: number;
}

export type Confidence = "high" | "low";
export type OwnerType = "team" | "user" | "email" | "name";
export type Ecosystem = "npm" | "pypi" | "go";
export type DependencyScope = "runtime" | "dev";

export type Fact =
  | {
      kind: "owner";
      handle: string;
      ownerType: OwnerType;
      confidence: Confidence;
      source: Source;
    }
  | { kind: "language"; value: string; source: Source }
  | { kind: "framework"; value: string; source: Source }
  | { kind: "package"; name: string; ecosystem: Ecosystem; source: Source }
  | {
      kind: "dependency";
      name: string;
      version: string | null;
      ecosystem: Ecosystem;
      scope: DependencyScope;
      source: Source;
    }
  | { kind: "doc"; title: string; path: string; excerpt: string; source: Source }
  | {
      /** A GitHub Actions workflow that runs for this service (spec 05). */
      kind: "workflow";
      /** The workflow's `name:`, or its path when it has none (as GitHub shows it). */
      name: string;
      path: string;
      /** Event names under `on:`, in file order. */
      triggers: string[];
      /** Job ids, in file order. */
      jobs: string[];
      source: Source;
    };

export type FactKind = Fact["kind"];
export type FactOf<K extends FactKind> = Extract<Fact, { kind: K }>;

export interface AnalyzerWarning {
  message: string;
  source: Source;
}

/**
 * Input to every analyzer: the whole repo's text files (repo-relative paths)
 * and the folder of the service being analyzed ("" for the repo root).
 */
export interface RepoFiles {
  repo: string;
  root: string;
  files: Readonly<Record<string, string>>;
}

export interface AnalyzerResult {
  facts: Fact[];
  warnings: AnalyzerWarning[];
}

export type Analyzer = (files: RepoFiles) => AnalyzerResult;
