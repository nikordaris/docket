// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Docket, Item, Workspace } from "./lib/api";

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

const ui = { tags: { area: "ui" } };
const items = [item("a", "prs", "web", ui), item("b", "issues", "web"), item("c", "prs", "ops", ui), item("d", "old", null)];
const titles = () => screen.queryAllByText(/^Item /).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

const docket = (name: string, workspace: string, o: Partial<Docket> = {}): Docket => ({
  name,
  workspace,
  plugin: "github",
  config: {},
  paused: false,
  pluginReady: true,
  intervalSeconds: null,
  status: { lastSync: null, lastError: null, lastReport: null },
  ...o,
});
const workspace = (name: string, o: Partial<Workspace> = {}) => ({ name, folder: `/work/${name}`, problem: null, ...o }) as Workspace;
const dockets = [docket("web", "app"), docket("ops", "app", { status: { lastSync: null, lastError: "HTTP 502", lastReport: null } })];
const workspaces = [workspace("app", { title: "My app" })];
const show = (props: Partial<Parameters<typeof Queue>[0]> = {}) => {
  const onDocket = vi.fn();
  const onSelect = vi.fn();
  const onWorkspace = vi.fn();
  const onNewDocket = vi.fn();
  render(<Queue items={items} workspaces={workspaces} dockets={dockets} docket="web" onDocket={onDocket} onWorkspace={onWorkspace} onNewDocket={onNewDocket} selected={null} home={false} onSelect={onSelect} {...props} />);
  return { onDocket, onSelect, onWorkspace, onNewDocket };
};
const group = (name: string) => screen.getByRole("region", { name });
const groupTitles = (name: string) => within(group(name)).queryAllByText(/^Item /).map((e) => e.textContent);

describe("Queue dockets", () => {
  it("groups items under their docket, by name, with old items in no docket last", () => {
    show();
    const heads = screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"));
    expect(heads).toEqual(["Workspace My app", "ops", "web", "No docket"]);
    expect(groupTitles("web").sort()).toEqual(["Item a", "Item b"]);
    expect(groupTitles("ops")).toEqual(["Item c"]);
    expect(groupTitles("No docket")).toEqual(["Item d"]);
    expect(within(group("web")).getByText("2 to triage")).toBeTruthy();
    // A docket that failed to sync shows it on its header.
    expect(group("ops").querySelector(".dot.err")).toBeTruthy();
  });

  it("puts each docket under its workspace, whose header opens it and adds a docket to it", () => {
    const { onWorkspace, onNewDocket, onDocket } = show({ workspaces: [...workspaces, workspace("api", { problem: "there is no folder /work/api" })], workspace: "app" });
    expect(screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"))).toEqual(["Workspace api", "Workspace My app", "ops", "web", "No docket"]);
    const app = group("Workspace My app");
    expect(within(app).getAllByRole("region").map((g) => g.getAttribute("aria-label"))).toEqual(["ops", "web"]);
    expect(app.querySelector(".workspace-head")?.getAttribute("aria-current")).toBe("page");
    const api = group("Workspace api");
    expect(within(api).getByText(/No dockets yet/)).toBeTruthy();
    expect(within(api).getByTitle("there is no folder /work/api")).toBeTruthy();

    fireEvent.click(within(app).getByText("My app"));
    expect(onWorkspace).toHaveBeenCalledWith("app");
    fireEvent.click(screen.getByLabelText("New docket in My app"));
    expect(onNewDocket).toHaveBeenCalledWith("app");
    expect(onWorkspace).toHaveBeenCalledTimes(1);
    expect(onDocket).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Collapse workspace My app"));
    expect(screen.queryByRole("region", { name: "web" })).toBeNull();
    cleanup();
    show({ docket: ALL_DOCKETS });
    expect(screen.queryByRole("region", { name: "web" }), "remembered").toBeNull();
    cleanup();
    show({ selected: "a" });
    expect(groupTitles("web"), "what's open shows").toContain("Item a");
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
    const props = { items, workspaces, dockets, docket: "web", onDocket: vi.fn(), onWorkspace: vi.fn(), onNewDocket: vi.fn(), selected: null, home: false, onSelect: vi.fn() };
    const { container, rerender } = render(<Queue {...props} />);
    fireEvent.change(screen.getByPlaceholderText(/Filter tags/), { target: { value: "area=ui" } });
    rerender(<Queue {...props} showFilters={false} />);
    expect((container.querySelector(".queue-filters") as HTMLElement).hidden).toBe(true);
    expect(groupTitles("web")).toEqual(["Item a"]);
  });

  it("filters apply in every group", () => {
    show();
    fireEvent.change(screen.getByPlaceholderText(/Filter tags/), { target: { value: "area=ui" } });
    expect(groupTitles("web")).toEqual(["Item a"]);
    expect(groupTitles("ops")).toEqual(["Item c"]);
    expect(within(group("No docket")).getByText("Nothing matches the filters.")).toBeTruthy();
  });

  it("says how to start with no workspaces", () => {
    show({ items: [], workspaces: [], dockets: [], docket: ALL_DOCKETS });
    expect(screen.getByText(/No workspaces yet/)).toBeTruthy();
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
    render(<Queue items={mixed} workspaces={workspaces} dockets={dockets} docket="web" onDocket={vi.fn()} onWorkspace={vi.fn()} onNewDocket={vi.fn()} selected={selected} home={false} onSelect={vi.fn()} />);

  it("shows active items by default; done and declined (the archive) on request", () => {
    showMixed();
    expect(titles().sort()).toEqual(["Item o", "Item p", "Item t"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "declined" } });
    expect(titles()).toEqual(["Item z"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "all" } });
    expect(titles()).toHaveLength(5);
  });

  it("says where each item came from", () => {
    show({ items: [item("t", "github", "web", { id: "acme/web#12", tags: { url: "https://github.com/acme/web/pull/12" } })] });
    expect(screen.getByText("GH:#12", { selector: ".src" })).toBeTruthy();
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
});

describe("Queue attention", () => {
  const p = { started: true, briefSubmitted: true, plan: true, doc: false, approved: false, accepted: false };
  it("badges each started item with what it needs from you, from its progress and sessions", () => {
    show({
      progress: { a: p, b: { ...p, approved: true, doc: true }, c: { ...p, approved: true, doc: true, accepted: true } },
      states: [{ agent: "dk-b", slug: "b", status: "idle" }],
    });
    const badge = (slug: string) => screen.getByText(`Item ${slug}`).closest("li")!.querySelector(".badge.attention")?.textContent;
    expect(badge("a")).toBe("needs you");
    expect(badge("b")).toBe("ready to verify");
    expect(badge("c")).toBe("blocked externally");
    expect(badge("d")).toBeUndefined();
  });
});

describe("Queue needs you", () => {
  it("shows a line per blocked session of an item, with Claude's reason", () => {
    show({
      states: [
        { agent: "dk-a", slug: "a", status: "blocked", kind: "permission", msg: "trust this folder" },
        { agent: "dk-a-plan", slug: "a", task: "plan", status: "blocked", kind: "question" },
        { agent: "dk-b", slug: "b", status: "working" },
      ],
    });
    const lines = [...group("web").querySelectorAll(".needs-you")].map((l) => l.textContent);
    expect(lines).toEqual(["needs youtrust this folder", "needs youplan: Has a question"]);
    const row = screen.getByText("Item a").closest("li")!;
    expect(row.querySelectorAll(".needs-you").length).toBe(2);
    expect(screen.getByText("Item b").closest("li")!.querySelector(".needs-you")).toBeNull();
  });
});
