import { describe, expect, it } from "vitest";
import type { Item } from "./api";
import { remember, shellFor } from "./shells";

const item = (workspace: Item["workspace"] = null) => ({ slug: "a", workspace }) as Item;

describe("shellFor", () => {
  it("follows the selection", () => {
    expect(shellFor({ kind: "settings" }, null).spec).toEqual({ kind: "settings-shell" });
    expect(shellFor({ kind: "workspace", name: "web" }, null).spec).toEqual({ kind: "workspace-shell", name: "web" });
    expect(shellFor({ kind: "source", name: "gh" }, null).spec).toEqual({ kind: "source-shell", name: "gh" });
    expect(shellFor({ kind: "item" }, item()).spec).toEqual({ kind: "shell", slug: "a" });
  });

  it("uses home when nothing with a folder is selected", () => {
    expect(shellFor({ kind: "item" }, null).spec).toEqual({ kind: "home" });
    expect(shellFor({ kind: "workspace", name: null }, null).spec).toEqual({ kind: "home" });
    expect(shellFor({ kind: "source", name: null }, null).spec).toEqual({ kind: "home" });
  });

  it("gives an item a new shell when it moves into a workspace folder", () => {
    const bound = item({ name: "web", cwd: "/w/a", dirs: [] });
    expect(shellFor({ kind: "item" }, item()).key).not.toBe(shellFor({ kind: "item" }, bound).key);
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
