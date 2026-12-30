import { describe, expect, it } from "vitest";
import {
  revealStep,
  docketVisible,
  inGitDir,
  isDirty,
  isProbablyBinary,
  isReadOnly,
  readOnlyReason,
  labelFor,
  loadedFolders,
  rangeHeading,
  setChildren,
  sortEntries,
  tabsReducer,
  toNodes,
  type FileNode,
  type FileTab,
} from "./files";

const tab = (path: string, text = "a"): FileTab => ({
  path,
  label: path,
  content: text,
  saved: text,
  readOnly: false,
  diskChanged: null,
  problem: null,
});

describe("explorer tree", () => {
  it("lists folders first by name and hides .git", () => {
    const e = [
      { name: "b.ts", isDirectory: false },
      { name: ".git", isDirectory: true },
      { name: "src", isDirectory: true },
      { name: "a.ts", isDirectory: false },
      { name: "docs", isDirectory: true },
    ];
    expect(sortEntries(e).map((x) => x.name)).toEqual(["docs", "src", "a.ts", "b.ts"]);
    const nodes = toNodes("/r/", e);
    expect(nodes[0]).toMatchObject({ id: "/r/docs", children: [], loaded: false });
    expect(nodes[2]).toMatchObject({ id: "/r/a.ts", children: null });
  });

  it("fills a folder lazily and keeps loaded subfolders on refresh", () => {
    let tree: FileNode[] = [{ id: "/r", name: "Item", children: [], loaded: false }];
    tree = setChildren(tree, "/r", toNodes("/r", [{ name: "src", isDirectory: true }]));
    tree = setChildren(tree, "/r/src", toNodes("/r/src", [{ name: "a.ts", isDirectory: false }]));
    expect(loadedFolders(tree)).toEqual(["/r", "/r/src"]);
    // A refresh of /r (a new file appeared) keeps what was loaded under src.
    tree = setChildren(tree, "/r", toNodes("/r", [{ name: "src", isDirectory: true }, { name: "new.md", isDirectory: false }]));
    expect(tree[0].children!.map((c) => c.name)).toEqual(["src", "new.md"]);
    expect(tree[0].children![0].children!.map((c) => c.name)).toEqual(["a.ts"]);
  });

  it("knows .git paths", () => {
    expect(inGitDir("/w/code/wt/.git/index")).toBe(true);
    expect(inGitDir("/w/code/wt/.github/x.yml")).toBe(false);
  });
});

describe("file tabs", () => {
  it("opens a file once and closes it", () => {
    let t = tabsReducer([], { type: "open", tab: tab("/a") });
    t = tabsReducer(t, { type: "open", tab: tab("/a", "other") });
    expect(t).toHaveLength(1);
    expect(tabsReducer(t, { type: "close", path: "/a" })).toEqual([]);
  });

  it("tracks edits and saves", () => {
    let t = tabsReducer([tab("/a", "x")], { type: "edit", path: "/a", content: "y" });
    expect(isDirty(t[0])).toBe(true);
    t = tabsReducer(t, { type: "saved", path: "/a", content: "y" });
    expect(isDirty(t[0])).toBe(false);
    const ro = { ...tab("/item.md"), readOnly: true };
    expect(tabsReducer([ro], { type: "edit", path: "/item.md", content: "z" })[0].content).toBe("a");
  });

  it("reloads a clean tab from disk and asks for a dirty one", () => {
    // Clean: just take the new text.
    let t = tabsReducer([tab("/a", "x")], { type: "disk", path: "/a", content: "claude" });
    expect(t[0]).toMatchObject({ content: "claude", saved: "claude", diskChanged: null });
    // Dirty: keep my edits and flag the change.
    t = tabsReducer(t, { type: "edit", path: "/a", content: "mine" });
    t = tabsReducer(t, { type: "disk", path: "/a", content: "claude2" });
    expect(t[0]).toMatchObject({ content: "mine", diskChanged: "claude2" });
    expect(tabsReducer(t, { type: "reload", path: "/a" })[0]).toMatchObject({ content: "claude2", saved: "claude2", diskChanged: null });
    const kept = tabsReducer(t, { type: "keep", path: "/a" })[0];
    expect(kept).toMatchObject({ content: "mine", saved: "claude2", diskChanged: null });
    expect(isDirty(kept)).toBe(true);
    // Our own save echoing back from the watcher changes nothing.
    const s = tabsReducer([tab("/a", "x")], { type: "disk", path: "/a", content: "x" });
    expect(s[0].diskChanged).toBeNull();
  });
});

describe("file helpers", () => {
  it("spots binary files", () => {
    expect(isProbablyBinary(new TextEncoder().encode("fn main() {}"))).toBe(false);
    expect(isProbablyBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe(true);
  });

  it("names line ranges", () => {
    expect(rangeHeading("/w/a.rs", 12, 30)).toBe("/w/a.rs:L12-L30");
    expect(rangeHeading("/w/a.rs", 5, 5)).toBe("/w/a.rs:L5");
  });

  it("keeps Docket's mirrored files read-only", () => {
    expect(isReadOnly("/w/items/s/item.md", "/w/items/s")).toBe(true);
    expect(isReadOnly("/w/items/s/item.json", "/w/items/s")).toBe(true);
    expect(isReadOnly("/w/items/s/notes/a.md", "/w/items/s")).toBe(false);
    // A docket's index, from any context (the docket's tree has no data folder to guard).
    expect(isReadOnly("/d/dockets/web/items.json", null)).toBe(true);
    expect(readOnlyReason("/d/dockets/web/items.json")).toMatch(/index Docket rebuilds/);
    expect(isReadOnly("/d/dockets/web/sources.json", null)).toBe(false);
    expect(isReadOnly("/d/dockets/web/items/s/items.json", null)).toBe(false);
  });

  it("labels files by their explorer root", () => {
    const roots = [
      { label: "Item", path: "/w/items/s" },
      { label: "code/worktrees/s", path: "/w/code/worktrees/s" },
    ];
    expect(labelFor("/w/items/s/notes/a.md", roots)).toBe("notes/a.md");
    expect(labelFor("/w/code/worktrees/s/src/a.rs", roots)).toBe("code/worktrees/s/src/a.rs");
    expect(labelFor("/elsewhere/x.txt", roots)).toBe("x.txt");
  });
});

describe("revealStep", () => {
  const f = (id: string): FileNode => ({ id, name: id.split("/").pop()!, children: null });
  const d = (id: string, children: FileNode[] | null = null): FileNode => ({
    id,
    name: id.split("/").pop()!,
    children: children ?? [],
    loaded: children !== null,
  });
  it("loads each folder on the way, then is ready", () => {
    expect(revealStep([d("/r")], "/r/a/b.md")).toEqual({ kind: "load", dir: "/r" });
    expect(revealStep([d("/r", [d("/r/a")])], "/r/a/b.md")).toEqual({ kind: "load", dir: "/r/a" });
    expect(revealStep([d("/r", [d("/r/a", [f("/r/a/b.md")])])], "/r/a/b.md")).toEqual({ kind: "ready" });
  });
  it("picks the innermost root, and says when the file isn't there", () => {
    const roots = [d("/r", []), d("/r/wt", [f("/r/wt/x.ts")])];
    expect(revealStep(roots, "/r/wt/x.ts")).toEqual({ kind: "ready" });
    expect(revealStep([d("/r", [f("/r/other.md")])], "/r/gone.md")).toEqual({ kind: "missing" });
    expect(revealStep([d("/r", [])], "/elsewhere/x")).toEqual({ kind: "missing" });
  });
});

describe("docketVisible", () => {
  it("in a docket, shows its own files only", () => {
    const v = (rel: string) => docketVisible("/dk/dockets/web", `/dk/dockets/web/${rel}`, "docket");
    for (const p of ["docket.json", "sources.json", "items.json"]) expect(v(p), p).toBe(true);
    for (const p of ["items", "items/a/item.json", "code", "code/repo/README.md", ".claude"]) expect(v(p), p).toBe(false);
  });
  it("for every docket, shows plugins, agents, workspaces' rules and each docket's files", () => {
    const v = (rel: string) => docketVisible("/dk", `/dk/${rel}`, "all");
    for (const p of ["source-plugins", "source-plugins/github/plugin.py", "workspace-plugins/README.md", "dockets", "dockets/web", "dockets/web/sources.json", "agents", "agents/plan/AGENTS.md", "agents/plan/skills/x/SKILL.md", "workspaces", "workspaces/code", "workspaces/code/AGENTS.md", "workspaces/code/rules/a.md"]) {
      expect(v(p), p).toBe(true);
    }
    for (const p of [".internal", ".internal/bin/session_start.py", "items", "run", "legacy", "dockets/web/items", "dockets/web/code", "workspaces/code/checkout", "workspaces/code/items", "workspaces/code/checkout/repo/a.ts"]) {
      expect(v(p), p).toBe(false);
    }
    expect(docketVisible("/dk", "/other/sources", "all")).toBe(false);
  });
});
