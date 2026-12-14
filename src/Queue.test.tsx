// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Item } from "./lib/api";

const api = vi.hoisted(() => ({ setStatus: vi.fn(async () => {}), setUserTags: vi.fn() }));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));

import { ALL_DOCKETS, Queue } from "./Queue";

const item = (slug: string, source: string, ws: string | null, extra: Partial<Item> = {}): Item => ({
  slug,
  source,
  id: slug,
  title: `Item ${slug}`,
  updatedAt: "2026-12-01",
  tags: {},
  userTags: {},
  payload: null,
  status: "triage",
  sourceState: "open",
  session: null,
  docket: ws ? { name: ws, cwd: `/d/${ws}/items/${slug}`, dirs: [] } : null,
  ...extra,
});

const items = [item("a", "prs", "web"), item("b", "issues", "web"), item("c", "prs", "ops"), item("d", "old", null)];
const titles = () => screen.queryAllByText(/^Item /).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

const dockets = [
  { name: "web", plugins: [] },
  { name: "ops", plugins: [{ name: "code", plugin: "git", config: {}, status: "error" as const, error: "boom" }] },
];
const show = (props: Partial<Parameters<typeof Queue>[0]> = {}) => {
  const onDocket = vi.fn();
  const onSelect = vi.fn();
  render(<Queue items={items} dockets={dockets} docket="web" onDocket={onDocket} selected={null} home={false} onSelect={onSelect} {...props} />);
  return { onDocket, onSelect };
};
const group = (name: string) => screen.getByRole("region", { name });
const groupTitles = (name: string) => within(group(name)).queryAllByText(/^Item /).map((e) => e.textContent);

describe("Queue dockets", () => {
  it("groups items under their docket, by name, with old items in no docket last", () => {
    show();
    const heads = screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"));
    expect(heads).toEqual(["ops", "web", "No docket"]);
    expect(groupTitles("web").sort()).toEqual(["Item a", "Item b"]);
    expect(groupTitles("ops")).toEqual(["Item c"]);
    expect(groupTitles("No docket")).toEqual(["Item d"]);
    expect(within(group("web")).getByText("2 to triage")).toBeTruthy();
    // A docket whose workspace failed shows it on its header.
    expect(group("ops").querySelector(".dot.err")).toBeTruthy();
  });

  it("a header opens its docket; the chevron folds it, and that's remembered", () => {
    const { onDocket } = show();
    fireEvent.click(within(group("ops")).getByText("ops"));
    expect(onDocket).toHaveBeenCalledWith("ops");
    fireEvent.click(screen.getByLabelText("Collapse web"));
    expect(groupTitles("web")).toEqual([]);
    expect(onDocket).toHaveBeenCalledTimes(1);
    cleanup();
    show({ docket: "ops" });
    expect(groupTitles("web")).toEqual([]);
    fireEvent.click(screen.getByLabelText("Expand web"));
    expect(groupTitles("web").sort()).toEqual(["Item a", "Item b"]);
  });

  it("unfolds the docket of what's open", () => {
    localStorage.setItem("docket.collapsed", JSON.stringify(["web", "ops"]));
    show({ selected: "c" });
    expect(groupTitles("ops")).toEqual(["Item c"]);
    expect(groupTitles("web")).toEqual([]);
  });

  it("marks the current docket's header when its context is shown", () => {
    show({ home: true });
    expect(group("web").querySelector(".group-head")?.getAttribute("aria-current")).toBe("page");
    expect(group("ops").querySelector(".group-head")?.getAttribute("aria-current")).toBeNull();
  });

  it("hides the filters but keeps them applying", () => {
    const props = { items, dockets, docket: "web", onDocket: vi.fn(), selected: null, home: false, onSelect: vi.fn() };
    const { container, rerender } = render(<Queue {...props} />);
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "prs" } });
    rerender(<Queue {...props} showFilters={false} />);
    expect((container.querySelector(".queue-filters") as HTMLElement).hidden).toBe(true);
    expect(groupTitles("web")).toEqual(["Item a"]);
  });

  it("filters apply in every group", () => {
    show();
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "prs" } });
    expect(groupTitles("web")).toEqual(["Item a"]);
    expect(groupTitles("ops")).toEqual(["Item c"]);
    expect(within(group("No docket")).getByText("Nothing matches the filters.")).toBeTruthy();
  });

  it("says how to start with no dockets", () => {
    show({ items: [], dockets: [], docket: ALL_DOCKETS });
    expect(screen.getByText(/No dockets yet/)).toBeTruthy();
  });
});

describe("Queue status", () => {
  const mixed = [
    item("t", "prs", "web"),
    item("o", "prs", "web", { status: "todo" }),
    item("p", "prs", "web", { status: "in_progress", sourceState: "closed" }),
    item("x", "prs", "web", { status: "done" }),
    item("z", "prs", "web", { status: "declined" }),
  ];
  const showMixed = (selected: string | null = null) =>
    render(<Queue items={mixed} dockets={[{ name: "web", plugins: [] }]} docket="web" onDocket={vi.fn()} selected={selected} home={false} onSelect={vi.fn()} />);

  it("shows active items by default; done and declined (the archive) on request", () => {
    showMixed();
    expect(titles().sort()).toEqual(["Item o", "Item p", "Item t"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "declined" } });
    expect(titles()).toEqual(["Item z"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "all" } });
    expect(titles()).toHaveLength(5);
  });

  it("badges the status, and a source close separately", () => {
    showMixed();
    expect(screen.getByText("triage").className).toContain("status triage");
    expect(screen.getByText("in progress")).toBeTruthy();
    expect(screen.getAllByText("closed at source")).toHaveLength(1);
  });

  it("changes an item's status from the selected row", () => {
    showMixed("t");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "todo" } });
    expect(api.setStatus).toHaveBeenCalledWith("t", "todo");
  });

  it("shows an item's PRs as rows, stacks indented; picking one opens the item on it", () => {
    const prs = [
      { number: 1, branch: "s1", base: "main", author: "me", role: "author", state: "open", review: "approved", checks: "passing" },
      { number: 2, branch: "s2", base: "s1", author: "me", role: "author", state: "draft", review: "pending", checks: "failing" },
      { number: 9, branch: "x", base: "main", author: "lee", role: "reviewer", state: "merged", review: "pending", checks: "" },
    ];
    const onPr = vi.fn();
    const { onSelect } = show({ items: [item("a", "prs", "web", { tags: { pr: "2" }, payload: { prs } }), item("b", "prs", "web", { payload: { prs: [prs[2]] } })], onPr, prSel: {} });
    const rows = within(screen.getByRole("listbox", { name: "Pull requests" })).getAllByRole("option");
    expect(rows.map((r) => r.textContent)).toEqual(["#1s1youapproved", "└#2s2youdraft", "#9x@leemerged"]);
    // The source's starting PR until you pick one.
    expect(rows[1].getAttribute("aria-selected")).toBe("true");
    expect(rows[1].style.paddingLeft).not.toBe(rows[0].style.paddingLeft);
    fireEvent.click(rows[2]);
    expect(onPr).toHaveBeenCalledWith("a", 9);
    expect(onSelect).toHaveBeenCalledWith("a");
    // An item with one PR shows its chip in its row instead.
    expect(screen.getAllByText("merged")).toHaveLength(2);
  });
});
