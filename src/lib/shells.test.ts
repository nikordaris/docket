import { describe, expect, it } from "vitest";
import type { Item } from "./api";
import { remember, shellFor } from "./shells";

const item = (docket: Item["docket"] = null) => ({ slug: "a", docket }) as Item;

describe("shellFor", () => {
  it("follows the selection", () => {
    expect(shellFor({ kind: "settings" }, null).spec).toEqual({ kind: "settings-shell" });
    expect(shellFor({ kind: "home" }, null, "web").spec).toEqual({ kind: "docket-shell", name: "web" });
    expect(shellFor({ kind: "source", docket: "web", name: "gh" }, null).spec).toEqual({ kind: "docket-shell", name: "web" });
    expect(shellFor({ kind: "item" }, item()).spec).toEqual({ kind: "shell", slug: "a" });
  });

  it("uses home when nothing with a folder is selected", () => {
    expect(shellFor({ kind: "item" }, null).spec).toEqual({ kind: "home" });
    expect(shellFor({ kind: "new-docket" }, null).spec).toEqual({ kind: "home" });
    expect(shellFor({ kind: "home" }, null, null).spec).toEqual({ kind: "home" });
  });

  it("opens an item's shell in its worktree, or its folder until it has one", () => {
    const folder = shellFor({ kind: "item" }, item({ name: "web", cwd: "/w/a", dirs: [] }));
    const worktree = shellFor({ kind: "item" }, item({ name: "web", cwd: "/w/a", dirs: ["/w/code/worktrees/a"] }));
    expect(worktree.spec).toEqual({ kind: "shell", slug: "a" });
    // A different folder is a new shell: into a docket, then into a worktree.
    expect(new Set([shellFor({ kind: "item" }, item()).key, folder.key, worktree.key]).size).toBe(3);
  });
});

describe("remember", () => {
  const s = (key: string) => ({ key, spec: { kind: "home" as const } });

  it("puts the shown shell first without duplicates", () => {
    expect(remember([s("a"), s("b")], s("b")).map((x) => x.key)).toEqual(["b", "a"]);
  });

  it("keeps at most max, dropping the least recently shown", () => {
    expect(remember([s("a"), s("b"), s("c")], s("d"), 3).map((x) => x.key)).toEqual(["d", "a", "b"]);
  });

  it("drops an item's shell for its old folder", () => {
    const list = [s("item:a:"), s("item:ab:"), s("home")];
    expect(remember(list, s("item:a:/w/a")).map((x) => x.key)).toEqual(["item:a:/w/a", "item:ab:", "home"]);
  });
});
