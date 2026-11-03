import type { Analyzer } from "@catalog/shared";
import { ownersAnalyzer } from "./owners";

/** Every analyzer the seed (and later the worker) runs, by name. */
export const analyzers: Record<string, Analyzer> = {
  owners: ownersAnalyzer,
};
