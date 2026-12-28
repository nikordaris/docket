/** Pure helpers for the file explorer and the file tabs. */

/** A row in the explorer tree. `children` is null for files and an array for folders. */
export interface FileNode {
  /** Absolute path. */
  id: string;
  name: string;
  children: FileNode[] | null;
  /** Folders: whether `children` has been read from disk. */
  loaded?: boolean;
}

export interface EntryLike {
  name: string;
  isDirectory: boolean;
}

const HIDDEN = new Set([".git", ".DS_Store"]);

/** Folders first, then files, each by name; `.git` and `.DS_Store` hidden. */
export function sortEntries<T extends EntryLike>(entries: T[]): T[] {
  return entries
    .filter((e) => !HIDDEN.has(e.name))
    .sort((a, b) => (a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1));
}

export const join = (dir: string, name: string) => `${dir.replace(/\/+$/, "")}/${name}`;
export const parentOf = (path: string) => path.replace(/\/[^/]+\/?$/, "") || "/";
export const baseName = (path: string) => path.replace(/\/+$/, "").split("/").pop() ?? path;

export function toNodes(dir: string, entries: EntryLike[]): FileNode[] {
  return sortEntries(entries).map((e) => ({
    id: join(dir, e.name),
    name: e.name,
    children: e.isDirectory ? [] : null,
    loaded: false,
  }));
}

/** Replace the children of folder `id`, keeping already-loaded grandchildren where names match. */
export function setChildren(nodes: FileNode[], id: string, children: FileNode[]): FileNode[] {
  return nodes.map((n) => {
    if (n.id === id) {
      const old = new Map((n.children ?? []).map((c) => [c.id, c]));
      const merged = children.map((c) => {
        const o = old.get(c.id);
        return o && o.children && c.children ? { ...c, children: o.children, loaded: o.loaded } : c;
      });
      return { ...n, children: merged, loaded: true };
    }
    return n.children ? { ...n, children: setChildren(n.children, id, children) } : n;
  });
}

/** Ids of folders whose children have been read. */
export function loadedFolders(nodes: FileNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children && n.loaded) {
      out.push(n.id);
      loadedFolders(n.children, out);
    }
  }
  return out;
}

/** The next step to show `path` in the tree: load a folder on the way, or it's ready (every folder
 * down to it is loaded), or it isn't there. */
export type RevealStep = { kind: "load"; dir: string } | { kind: "ready" } | { kind: "missing" };

export function revealStep(nodes: FileNode[], path: string): RevealStep {
  const under = (id: string) => path === id || path.startsWith(id + "/");
  let n = nodes.filter((r) => path.startsWith(r.id + "/")).sort((a, b) => b.id.length - a.id.length)[0];
  while (n) {
    if (!n.loaded) return { kind: "load", dir: n.id };
    const next = (n.children ?? []).find((c) => under(c.id));
    if (!next) break;
    if (next.id === path) return { kind: "ready" };
    if (!next.children) break;
    n = next;
  }
  return { kind: "missing" };
}

/** What a docket context's file tree shows: only what the user configures.
 * - A docket (`root` is `dockets/<name>`): `docket.json`, `sources.json`, the `items.json` index and
 *   `worker.md` and `agents/` (each agent's folder, `agents/<name>/` with `AGENTS.md` and `settings.json`:
 *   what it's for and may do, for the user to edit).
 *   Its `items/` (each item has its own tree) and workspace plugin folders (clones, worktrees) are hidden.
 * - Every docket (`root` is the Docket folder): the plugin folders and each docket's files as above.
 *   Hidden: `.internal/` (Docket's hook scripts, session settings and plugin enable records), `items/`,
 *   `run/` and anything else Docket keeps there. */
export function docketVisible(root: string, path: string, scope: "docket" | "all"): boolean {
  if (!path.startsWith(root + "/")) return false;
  let parts = path.slice(root.length + 1).split("/");
  const DOCKET_FILES = ["docket.json", "sources.json", "items.json", "worker.md"];
  // In a docket's folder: its files, and `agents/` with each agent's folder and its files.
  const docketOwn = (p: string[]) => (p.length === 1 && (DOCKET_FILES.includes(p[0]) || p[0] === "agents")) || (p.length >= 2 && p.length <= 3 && p[0] === "agents");
  if (scope === "docket") return docketOwn(parts);
  if (parts[0] === "source-plugins" || parts[0] === "workspace-plugins") return true;
  if (parts[0] !== "dockets") return false;
  parts = parts.slice(1);
  return parts.length <= 1 || docketOwn(parts.slice(1));
}

/** Paths inside a `.git` folder (noisy, never shown). */
export const inGitDir = (path: string) => /(^|\/)\.git(\/|$)/.test(path);

export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** A NUL byte in the first 8 KB means binary, as git decides. */
export function isProbablyBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8000);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

/** `label:L12-L30` (or `label:L12` for one line) for a highlight sent to Claude. */
export function rangeHeading(label: string, fromLine: number, toLine: number): string {
  return fromLine === toLine ? `${label}:L${fromLine}` : `${label}:L${fromLine}-L${toLine}`;
}

// ---- Tabs ------------------------------------------------------------------

export interface FileTab {
  path: string;
  /** Shown on the tab and in highlights: the path inside its explorer root, e.g. `code/wt/src/a.rs`. */
  label: string;
  /** What the editor holds. */
  content: string;
  /** What is on disk as of the last load or save. */
  saved: string;
  readOnly: boolean;
  /** Set when the file changed on disk while the tab had unsaved edits. */
  diskChanged: string | null;
  /** Why the file isn't shown in the editor. */
  problem: "binary" | "large" | "missing" | null;
}

export const isDirty = (t: FileTab) => t.content !== t.saved;

export type TabAction =
  | { type: "open"; tab: FileTab }
  | { type: "close"; path: string }
  | { type: "edit"; path: string; content: string }
  | { type: "saved"; path: string; content: string }
  /** The file on disk now holds `content`. */
  | { type: "disk"; path: string; content: string }
  | { type: "reload"; path: string }
  | { type: "keep"; path: string }
  | { type: "reset"; tabs: FileTab[] };

export function tabsReducer(tabs: FileTab[], a: TabAction): FileTab[] {
  const map = (path: string, f: (t: FileTab) => FileTab) => tabs.map((t) => (t.path === path ? f(t) : t));
  switch (a.type) {
    case "open":
      return tabs.some((t) => t.path === a.tab.path) ? tabs : [...tabs, a.tab];
    case "close":
      return tabs.filter((t) => t.path !== a.path);
    case "edit":
      return map(a.path, (t) => (t.readOnly ? t : { ...t, content: a.content }));
    case "saved":
      return map(a.path, (t) => ({ ...t, saved: a.content, content: a.content, diskChanged: null }));
    case "disk":
      return map(a.path, (t) => {
        if (a.content === t.saved) return t;
        if (!isDirty(t)) return { ...t, content: a.content, saved: a.content, diskChanged: null };
        return a.content === t.content ? { ...t, saved: a.content, diskChanged: null } : { ...t, diskChanged: a.content };
      });
    case "reload":
      return map(a.path, (t) => (t.diskChanged === null ? t : { ...t, content: t.diskChanged, saved: t.diskChanged, diskChanged: null }));
    case "keep":
      // Keep my edits; saving will overwrite the disk version.
      return map(a.path, (t) => (t.diskChanged === null ? t : { ...t, saved: t.diskChanged, diskChanged: null }));
    case "reset":
      return a.tabs;
  }
}

/** A docket's `items.json`: an index Docket rebuilds from the item records. */
export const isDocketIndex = (path: string) => /\/dockets\/[^/]+\/items\.json$/.test(path);

/** Files Docket rewrites (on every sync, or every item change); edits there would be lost. */
export function isReadOnly(path: string, dataDir: string | null): boolean {
  if (isDocketIndex(path)) return true;
  if (!dataDir) return false;
  return path === join(dataDir, "item.md") || path === join(dataDir, "item.json");
}

/** Why a read-only file can't be edited, and where to make the change instead. */
export function readOnlyReason(path: string): string {
  if (isDocketIndex(path)) {
    return (
      "Read-only: an index Docket rebuilds from the items whenever one changes. Change items in the queue " +
      "(status, tags), or ask the docket's Claude session; to stop an item, decline it."
    );
  }
  return "Read-only: Docket rewrites this file from the source on every sync.";
}

/** The tab label for `path`: the explorer root's label plus the path inside it. */
export function labelFor(path: string, roots: { label: string; path: string }[]): string {
  const r = roots.filter((r) => path === r.path || path.startsWith(r.path + "/")).sort((a, b) => b.path.length - a.path.length)[0];
  if (!r) return baseName(path);
  const rest = path.slice(r.path.length + 1);
  // The main root of a context (an item's folder, the Docket folder) needs no prefix.
  return r.label === "Item" || r.label === "Docket" ? rest : `${r.label}/${rest}`;
}
