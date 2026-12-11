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

/** Files Docket rewrites on every sync; edits there would be lost. */
export function isReadOnly(path: string, dataDir: string | null): boolean {
  if (!dataDir) return false;
  return path === join(dataDir, "doc.md") || path === join(dataDir, "item.json");
}

/** The tab label for `path`: the explorer root's label plus the path inside it. */
export function labelFor(path: string, roots: { label: string; path: string }[]): string {
  const r = roots.filter((r) => path === r.path || path.startsWith(r.path + "/")).sort((a, b) => b.path.length - a.path.length)[0];
  if (!r) return baseName(path);
  const rest = path.slice(r.path.length + 1);
  return r.label === "Item" ? rest : `${r.label}/${rest}`;
}
