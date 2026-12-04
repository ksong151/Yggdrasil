import type { Analyzer } from "@catalog/shared";
import { docsAnalyzer } from "./docs";
import { ownersAnalyzer } from "./owners";
import { stackAnalyzer } from "./stack";
import { workflowsAnalyzer } from "./workflows";

/** Every analyzer the seed (and later the worker) runs, by name. */
export const analyzers: Record<string, Analyzer> = {
  docs: docsAnalyzer,
  owners: ownersAnalyzer,
  stack: stackAnalyzer,
  workflows: workflowsAnalyzer,
};
