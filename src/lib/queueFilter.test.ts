// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Item } from "./api";
import { ACTIVE, DEFAULT_FILTER, EVERY, groupByStatus, loadFilter, matches, saveFilter, shownStatuses, sortItems, type QueueFilter } from "./queueFilter";

const item = (slug: string, o: Partial<Item> = {}): Item => ({
  slug,
  source: "github",
  id: slug,
  title: `Item ${slug}`,
  updatedAt: "2026-12-01",
  tags: {},
  userTags: {},
  payload: null,
  status: "triage",
  sourceState: "open",
  session: null,
  docket: { name: "web", cwd: "", dirs: [] },
  ...o,
});
const f = (o: Partial<QueueFilter>) => ({ ...DEFAULT_FILTER, ...o });

afterEach(() => localStorage.clear());

describe("matches", () => {
  it("shows active items by default, one status, or everything", () => {
    expect(matches(item("a"), DEFAULT_FILTER)).toBe(true);
    expect(matches(item("a", { status: "done" }), DEFAULT_FILTER)).toBe(false);
    expect(matches(item("a", { status: "done" }), f({ status: "done" }))).toBe(true);
    expect(matches(item("a"), f({ status: "done" }))).toBe(false);
    expect(matches(item("a", { status: "declined" }), f({ status: EVERY }))).toBe(true);
    expect(f({}).status).toBe(ACTIVE);
  });

  it("searches the title and tags, ignoring case", () => {
    const i = item("a", { title: "Fix Checkout", tags: { repo: "acme/web" }, userTags: { area: "ui" } });
    expect(matches(i, f({ q: "checkout" }))).toBe(true);
    expect(matches(i, f({ q: "repo=acme" }))).toBe(true);
    expect(matches(i, f({ q: "area=ui" }))).toBe(true);
    expect(matches(i, f({ q: "nope" }))).toBe(false);
    expect(matches(i, f({ q: "  " }))).toBe(true);
  });

  it("narrows to the picked sources, ignoring ones that are gone", () => {
    const web = item("a");
    const ops = item("b", { docket: { name: "ops", cwd: "", dirs: [] } });
    const names = ["web", "ops"];
    expect(matches(web, f({ sources: ["ops"] }), names)).toBe(false);
    expect(matches(ops, f({ sources: ["ops"] }), names)).toBe(true);
    expect(matches(web, f({ sources: ["web", "ops"] }), names)).toBe(true);
    expect(matches(web, f({ sources: ["gone"] }), names), "none left means all").toBe(true);
  });
});

it("sorts newest updated first", () => {
  const out = sortItems([item("a", { updatedAt: "2026-01-01" }), item("b", { updatedAt: "2026-03-01" }), item("c", { updatedAt: "2026-02-01" })]);
  expect(out.map((i) => i.slug)).toEqual(["b", "c", "a"]);
});

it("groups by status top to bottom: declined, done, in progress, todo, triage, newest first in each, no empty groups", () => {
  const out = groupByStatus([
    item("t1", { updatedAt: "2026-01-01" }),
    item("z", { status: "declined" }),
    item("p", { status: "in_progress" }),
    item("t2", { updatedAt: "2026-02-01" }),
    item("x", { status: "done" }),
  ]);
  expect(out.map(([s, list]) => [s, list.map((i) => i.slug)])).toEqual([
    ["declined", ["z"]],
    ["done", ["x"]],
    ["in_progress", ["p"]],
    ["triage", ["t2", "t1"]],
  ]);
  expect(groupByStatus([])).toEqual([]);
});

it("says which statuses the status pick lets through, in process order", () => {
  expect(shownStatuses(f({ status: ACTIVE }))).toEqual(["triage", "todo", "in_progress"]);
  expect(shownStatuses(f({ status: EVERY }))).toEqual(["triage", "todo", "in_progress", "done", "declined"]);
  expect(shownStatuses(f({ status: "done" }))).toEqual(["done"]);
});

describe("load and save", () => {
  it("keeps each workspace's filter separately", () => {
    saveFilter("app", f({ q: "x", status: "done", sources: ["web"], sort: "updated" }));
    expect(loadFilter("app")).toEqual({ q: "x", status: "done", sources: ["web"], sort: "updated" });
    expect(loadFilter("other")).toEqual(DEFAULT_FILTER);
  });

  it("falls back to the default for bad saved state", () => {
    localStorage.setItem("docket.filters.app", "{not json");
    expect(loadFilter("app")).toEqual(DEFAULT_FILTER);
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: 3, sources: [1, "web"] }));
    expect(loadFilter("app")).toEqual({ q: "", status: ACTIVE, sources: ["web"], sort: "status" });
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "", status: "", sources: [], sort: "created" }));
    expect(loadFilter("app").sort, "an unknown sort").toBe("status");
  });

  it("sorts by status when a filter saved before sorting has none", () => {
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "x", status: "", sources: [] }));
    expect(loadFilter("app")).toEqual({ q: "x", status: ACTIVE, sources: [], sort: "status" });
    expect(DEFAULT_FILTER.sort).toBe("status");
  });
});
