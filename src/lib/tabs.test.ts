import { describe, expect, it } from "vitest";
import type { Item } from "./api";
import { closeTab, docketTab, itemTab, pageTab, sourceLabel, tabLabel, tabPage, withTab } from "./tabs";
import type { Named } from "./names";

const item = (over: Partial<Item> = {}) => ({ slug: "issues-1", source: "issues", id: "nikordaris/docket#1234", title: "Fix it", tags: { url: "https://github.com/nikordaris/docket/issues/1234" }, ...over }) as Item;

describe("content tabs", () => {
  it("says what each tab shows", () => {
    expect(tabPage(itemTab("a"))).toEqual({ page: { kind: "item" }, slug: "a", docket: null });
    expect(tabPage(docketTab("web")).docket).toBe("web");
    expect(tabPage(docketTab("")).docket).toBeNull();
    expect(tabPage("source:web:gh").page).toEqual({ kind: "source", docket: "web", name: "gh" });
    expect(tabPage("source:web:").page).toEqual({ kind: "source", docket: "web", name: null });
    expect(tabPage(pageTab({ kind: "workspace", name: "repo" })).page).toEqual({ kind: "workspace", name: "repo" });
    // Saved when workspaces belonged to a docket.
    expect(tabPage("workspace:web:repo").page).toEqual({ kind: "workspace", name: "repo" });
    expect(tabPage(pageTab({ kind: "settings" })).page.kind).toBe("settings");
  });

  it("labels items by title and pages by name", () => {
    expect(tabLabel(itemTab("issues-1"), [item()], "\0")).toBe("Fix it");
    expect(tabLabel("source:web:gh", [], "\0")).toBe("Source · gh");
    const named = { dockets: [{ name: "web", title: "The web" }], sources: [{ docket: "web", name: "gh", title: "My PRs" }], workspaces: [{ name: "app", title: "Web app" }] } as unknown as Named;
    expect(tabLabel("source:web:gh", [], "\0", named)).toBe("Source · My PRs");
    expect(tabLabel(docketTab("web"), [], "\0", named)).toBe("The web");
    expect(tabLabel("source:ops:gh", [], "\0", named)).toBe("Source · gh");
    expect(tabLabel("workspace:app", [], "\0", named)).toBe("Workspace · Web app");
    expect(tabLabel(docketTab(""), [], "\0")).toBe("All dockets");
  });

  it("appends a tab once, and closing one shows its neighbour", () => {
    expect(withTab(["a"], "b")).toEqual(["a", "b"]);
    expect(withTab(["a", "b"], "a")).toEqual(["a", "b"]);
    expect(closeTab(["a", "b", "c"], "b")).toEqual({ open: ["a", "c"], next: "c" });
    expect(closeTab(["a", "b"], "b")).toEqual({ open: ["a"], next: "a" });
    expect(closeTab(["a"], "a")).toEqual({ open: [], next: "" });
  });

  it("names an item's source short: GH:#1234", () => {
    expect(sourceLabel(item())).toBe("GH:#1234");
    expect(sourceLabel(item({ id: "PROJ-7", source: "jira", tags: { url: "https://acme.atlassian.net/browse/PROJ-7" } }))).toBe("JIRA:PROJ-7");
    expect(sourceLabel(item({ id: "x1", source: "manual", tags: {} }))).toBe("MA:x1");
  });
});
