import type { SourceDto } from "@catalog/shared";

/** The file a fact came from, small and muted: "storefront/.github/CODEOWNERS:3". */
export function SourceRef({ source }: { source: SourceDto }) {
  const label = `${source.repo}/${source.path}${source.line ? `:${source.line}` : ""}`;
  return (
    <span className="font-mono text-xs text-slate-400" title={`Source: ${label}`}>
      {label}
    </span>
  );
}
