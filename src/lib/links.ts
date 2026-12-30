/** Links to files in a doc's Markdown: Claude cites code as `[mcp.rs:695](/…/src/mcp.rs#L695)` and its
 * notes as `[runs](notes/runs.md)`. Pure; `DocLinks.tsx` opens them. */

/** The file and line `href` names, or null when it isn't a file link (a web address, a heading, or
 * any other scheme). The line is written `#L12`, `#L12-L30` or `:12`. */
export function fileLink(href: string): { path: string; line: number | null } | null {
  let s = href.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // A stray %: take it as written.
  }
  const [, before, hash] = s.match(/^([^#]*)(?:#(.*))?$/s) ?? [];
  if (!before) return null;
  const [, path, colon] = before.match(/^(.*?)(?::(\d+))?(?::\d+)?$/s)!;
  if (!path || path.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  const line = Number(hash?.match(/^L(\d+)/)?.[1] ?? colon ?? 0);
  return { path, line: line || null };
}

/** `path` without `.` and `..` steps. */
function normalize(path: string): string {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return "/" + out.join("/");
}

/** Where a link's file may be: a full path as it is, a relative one in each of the item's folders
 * (`roots`), in order. Only paths inside those folders: the app can't read any other. */
export function linkTargets(path: string, roots: string[]): string[] {
  const all = path.startsWith("/") ? [path] : roots.map((r) => `${r}/${path}`);
  return all.map(normalize).filter((p) => roots.some((r) => p.startsWith(r + "/")));
}
