// Docs analyzer: every Markdown file in the service, with a title and short excerpt.
import type { AnalyzerResult, Fact, RepoFiles } from "@catalog/shared";
import { filesUnder, joinRoot } from "./paths";

const MAX_EXCERPT = 200;

/** Strip inline Markdown: links, images, emphasis, code spans. */
function plain(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|\*|_)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(text: string): string {
  if (text.length <= MAX_EXCERPT) return text;
  const cut = text.slice(0, MAX_EXCERPT);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : MAX_EXCERPT)}…`;
}

export function parseMarkdown(
  content: string,
  fallbackTitle: string,
): { title: string; excerpt: string } {
  let body = content.replace(/\r\n/g, "\n");
  body = body.replace(/^---\n[\s\S]*?\n---\n/, ""); // front matter
  body = body.replace(/```[\s\S]*?(```|$)/g, ""); // fenced code
  const lines = body.split("\n");

  let title: string | null = null;
  for (let i = 0; i < lines.length && !title; i++) {
    const line = lines[i] ?? "";
    const atx = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (atx?.[1]) title = plain(atx[1]);
    else if (line.trim() && /^(=+|-+)\s*$/.test(lines[i + 1] ?? "")) title = plain(line);
  }

  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim());
  const firstProse = paragraphs.find(
    (p) => p && !/^(#|<|\||>|[-*+] |\d+\. |={3,}|-{3,})/.test(p) && !/\n(=+|-+)\s*$/.test(p),
  );
  return { title: title || fallbackTitle, excerpt: firstProse ? truncate(plain(firstProse)) : "" };
}

/** README first, then root-level docs, then the rest alphabetically. */
function rank(root: string, path: string): string {
  const rel = root ? path.slice(root.length + 1) : path;
  if (/^readme\.mdx?$/i.test(rel)) return `0:${rel}`;
  return `${rel.includes("/") ? 2 : 1}:${rel}`;
}

export function docsAnalyzer(input: RepoFiles): AnalyzerResult {
  const { repo, root, files } = input;
  const docs = filesUnder(files, root)
    .filter((p) => /\.mdx?$/i.test(p))
    .filter((p) => !p.startsWith(joinRoot(root, ".github/")))
    .sort((a, b) => rank(root, a).localeCompare(rank(root, b)));

  const facts: Fact[] = docs.map((path) => {
    const filename = path.split("/").pop() ?? path;
    const { title, excerpt } = parseMarkdown(files[path] ?? "", filename.replace(/\.mdx?$/i, ""));
    return { kind: "doc", title, path, excerpt, source: { repo, path } };
  });
  return { facts, warnings: [] };
}
