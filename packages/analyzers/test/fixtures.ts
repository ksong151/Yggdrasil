import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadOrg, type LoadedRepo } from "../loader/load";

export const FIXTURES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures",
);

export const acmeRepos = (): LoadedRepo[] => loadOrg(path.join(FIXTURES_DIR, "orgs/acme"));
export const edgeCaseRepos = (): LoadedRepo[] => loadOrg(path.join(FIXTURES_DIR, "edge-cases"));
export const allFixtureRepos = (): LoadedRepo[] => [...acmeRepos(), ...edgeCaseRepos()];

export function repoByName(name: string): LoadedRepo {
  const repo = allFixtureRepos().find((r) => r.metadata.name === name);
  if (!repo) throw new Error(`no fixture repo named ${name}`);
  return repo;
}
