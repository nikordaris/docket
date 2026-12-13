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

  it("gives an item a new shell when it moves into a docket folder", () => {
    const bound = item({ name: "web", cwd: "/w/a", dirs: [] });
    expect(shellFor({ kind: "item" }, item(), null, "plan").key).not.toBe(shellFor({ kind: "item" }, bound, null, "plan").key);
  });

  it("follows the item's step: docket folder, item folder, then its worktree", () => {
    const bound = item({ name: "web", cwd: "/w/a", dirs: ["/w/code/worktrees/a"] });
    const at = (step: "item" | "plan" | "artifact", it = bound) => shellFor({ kind: "item" }, it, null, step);
    expect(at("item").spec).toEqual({ kind: "docket-shell", name: "web" });
    expect(at("plan").spec).toEqual({ kind: "shell", slug: "a" });
    expect(at("artifact").spec).toEqual({ kind: "shell", slug: "a", step: "artifact" });
    expect(new Set([at("item").key, at("plan").key, at("artifact").key]).size).toBe(3);
    // An item in no docket has only its own folder.
    expect(at("item", item()).spec).toEqual({ kind: "shell", slug: "a" });
    // A new worktree is a new shell.
    expect(at("artifact").key).not.toBe(at("artifact", item({ name: "web", cwd: "/w/a", dirs: [] })).key);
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
    const list = [s("item:a:plan:"), s("item:a:artifact:/w/t"), s("item:ab:plan:"), s("home")];
    expect(remember(list, s("item:a:plan:/w/a")).map((x) => x.key)).toEqual(["item:a:plan:/w/a", "item:a:artifact:/w/t", "item:ab:plan:", "home"]);
  });
});
