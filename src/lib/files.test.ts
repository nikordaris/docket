import { describe, expect, it } from "vitest";
import {
  inGitDir,
  isDirty,
  isProbablyBinary,
  isReadOnly,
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
    const ro = { ...tab("/doc.md"), readOnly: true };
    expect(tabsReducer([ro], { type: "edit", path: "/doc.md", content: "z" })[0].content).toBe("a");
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
    expect(isReadOnly("/w/items/s/doc.md", "/w/items/s")).toBe(true);
    expect(isReadOnly("/w/items/s/item.json", "/w/items/s")).toBe(true);
    expect(isReadOnly("/w/items/s/notes/a.md", "/w/items/s")).toBe(false);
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
