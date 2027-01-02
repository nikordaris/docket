// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Docket, Item, Workspace } from "./lib/api";

const api = vi.hoisted(() => ({
  setStatus: vi.fn(async () => {}),
  setUserTags: vi.fn(),
  syncNow: vi.fn(async (_docket: string) => {}),
  listDockets: vi.fn(async (): Promise<Docket[]> => []),
}));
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

// Most tests use the filters, so both test workspaces start with them open.
beforeEach(() => localStorage.setItem("docket.filtersOpen", JSON.stringify(["app", "api"])));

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
const dockets = [docket("web", "app"), docket("ops", "app", { title: "Ops desk", status: { lastSync: null, lastError: "HTTP 502", lastReport: null } })];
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
const app = () => group("Workspace My app");

describe("Queue workspaces", () => {
  it("lists a workspace's items from all its dockets as one list, newest first, each badged with its docket", () => {
    const dated = [item("a", "prs", "web", { updatedAt: "2026-12-01" }), item("b", "issues", "web", { updatedAt: "2026-12-03" }), item("c", "prs", "ops", { updatedAt: "2026-12-02" }), item("d", "old", null)];
    show({ items: dated });
    expect(screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"))).toEqual(["Workspace My app", "No docket"]);
    expect(groupTitles("Workspace My app")).toEqual(["Item b", "Item c", "Item a"]);
    const badge = (slug: string) => screen.getByText(`Item ${slug}`).closest("li")!.querySelector(".badge.docket")?.textContent;
    expect(badge("a")).toBe("web");
    expect(badge("c")).toBe("Ops desk");
    expect(groupTitles("No docket")).toEqual(["Item d"]);
    expect(within(app()).getByText("3 to triage")).toBeTruthy();
  });

  it("shows a docket's sync problem on the workspace header and on its source chip", () => {
    show();
    const dot = app().querySelector(".workspace-head .dot.err") as HTMLElement;
    expect(dot.title).toBe("Ops desk: HTTP 502");
    expect(within(app()).getByRole("button", { name: "Ops desk" }).querySelector(".dot.err")).toBeTruthy();
  });

  it("puts each workspace's header on top: it opens the workspace and adds a docket to it", () => {
    const { onWorkspace, onNewDocket, onDocket } = show({ workspaces: [...workspaces, workspace("api", { problem: "there is no folder /work/api" })], workspace: "app" });
    expect(screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"))).toEqual(["Workspace api", "Workspace My app", "No docket"]);
    expect(app().querySelector(".workspace-head")?.getAttribute("aria-current")).toBe("page");
    const api = group("Workspace api");
    expect(within(api).getByText(/No dockets yet/)).toBeTruthy();
    expect(within(api).getByTitle("there is no folder /work/api")).toBeTruthy();
    expect(within(api).queryByRole("textbox"), "no filters without dockets").toBeNull();

    fireEvent.click(within(app()).getByText("My app"));
    expect(onWorkspace).toHaveBeenCalledWith("app");
    fireEvent.click(screen.getByLabelText("New docket in My app"));
    expect(onNewDocket).toHaveBeenCalledWith("app");
    expect(onWorkspace).toHaveBeenCalledTimes(1);
    expect(onDocket).not.toHaveBeenCalled();
  });

  it("folds a workspace, remembers it, and unfolds the workspace of what's open", () => {
    show();
    fireEvent.click(screen.getByLabelText("Collapse workspace My app"));
    expect(groupTitles("Workspace My app")).toEqual([]);
    expect(within(app()).queryByRole("textbox"), "its filters fold with it").toBeNull();
    cleanup();
    show({ docket: ALL_DOCKETS });
    expect(groupTitles("Workspace My app"), "remembered").toEqual([]);
    cleanup();
    show({ selected: "a" });
    expect(groupTitles("Workspace My app"), "what's open shows").toContain("Item a");
  });

  it("the no-docket group's header opens its page and marks it when shown", () => {
    const { onDocket } = show({ docket: "\u0000none", home: true });
    const head = group("No docket").querySelector(".group-head") as HTMLElement;
    expect(head.getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(group("No docket")).getByText("No docket"));
    expect(onDocket).toHaveBeenCalledWith("\u0000none");
  });

  it("says how to start with no workspaces", () => {
    show({ items: [], workspaces: [], dockets: [], docket: ALL_DOCKETS });
    expect(screen.getByText(/No workspaces yet/)).toBeTruthy();
  });
});

describe("Queue filters", () => {
  const two = [workspace("app", { title: "My app" }), workspace("api")];
  const twoDockets = [...dockets, docket("srv", "api")];
  const twoItems = [...items, item("s", "prs", "srv", ui)];
  const showTwo = () => show({ items: twoItems, workspaces: two, dockets: twoDockets });

  it("searches titles and tags, in the one workspace", () => {
    showTwo();
    fireEvent.change(screen.getByLabelText("Search My app"), { target: { value: "area=ui" } });
    expect(groupTitles("Workspace My app").sort()).toEqual(["Item a", "Item c"]);
    expect(groupTitles("Workspace api"), "the other workspace keeps its own").toEqual(["Item s"]);
    fireEvent.change(screen.getByLabelText("Search My app"), { target: { value: "item b" } });
    expect(groupTitles("Workspace My app")).toEqual(["Item b"]);
    fireEvent.change(screen.getByLabelText("Search api"), { target: { value: "nothing" } });
    expect(within(group("Workspace api")).getByText("Nothing matches the filters.")).toBeTruthy();
    expect(groupTitles("Workspace My app")).toEqual(["Item b"]);
  });

  it("narrows to the pressed sources, and has none with one docket", () => {
    showTwo();
    const chip = within(app()).getByRole("button", { name: "Ops desk" });
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(groupTitles("Workspace My app")).toEqual(["Item c"]);
    fireEvent.click(within(app()).getByRole("button", { name: "web" }));
    expect(groupTitles("Workspace My app").sort()).toEqual(["Item a", "Item b", "Item c"]);
    fireEvent.click(chip);
    expect(groupTitles("Workspace My app").sort()).toEqual(["Item a", "Item b"]);
    expect(within(group("Workspace api")).queryByRole("group"), "nothing to narrow").toBeNull();
  });

  it("remembers each workspace's filters across restarts", () => {
    showTwo();
    fireEvent.change(screen.getByLabelText("Search My app"), { target: { value: "area=ui" } });
    fireEvent.click(within(app()).getByRole("button", { name: "Ops desk" }));
    cleanup();
    showTwo();
    expect((screen.getByLabelText("Search My app") as HTMLInputElement).value).toBe("area=ui");
    expect(groupTitles("Workspace My app")).toEqual(["Item c"]);
    expect((screen.getByLabelText("Search api") as HTMLInputElement).value).toBe("");
  });

  it("opens each workspace's filters from the funnel on its header, and remembers it", () => {
    localStorage.clear();
    const { onWorkspace } = showTwo();
    const funnel = (name: string) => screen.getByRole("button", { name: `Filters for ${name}` });
    expect(screen.queryByLabelText("Search My app"), "closed at first").toBeNull();
    expect(funnel("My app").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(funnel("My app"));
    expect(funnel("My app").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Search api"), "only that workspace's").toBeNull();
    expect(onWorkspace, "it doesn't open the workspace").not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Search My app"), { target: { value: "area=ui" } });
    cleanup();
    showTwo();
    expect((screen.getByLabelText("Search My app") as HTMLInputElement).value).toBe("area=ui");
    expect(screen.queryByLabelText("Search api")).toBeNull();
  });

  it("closed filters still apply, and light the funnel", () => {
    localStorage.setItem("docket.filtersOpen", "[]");
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "area=ui", status: "", sources: [] }));
    showTwo();
    expect(groupTitles("Workspace My app").sort()).toEqual(["Item a", "Item c"]);
    expect(screen.getByRole("button", { name: "Filters for My app" }).className).toContain("applied");
    expect(screen.getByRole("button", { name: "Filters for api" }).className).not.toContain("applied");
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
    fireEvent.change(screen.getByLabelText("Filter My app by status"), { target: { value: "declined" } });
    expect(titles()).toEqual(["Item z"]);
    fireEvent.change(screen.getByLabelText("Filter My app by status"), { target: { value: "all" } });
    expect(titles().sort(), "done and declined start folded next to active items").toEqual(["Item o", "Item p", "Item t"]);
    fireEvent.change(screen.getByLabelText("Sort My app"), { target: { value: "updated" } });
    expect(titles()).toHaveLength(5);
  });

  const groupHeads = () => [...document.querySelectorAll(".status-group-head .title")].map((e) => e.textContent);

  it("groups the list by status by default, in process order from the bottom (triage last), newest first in each group", () => {
    const dated = [
      item("t1", "prs", "web", { updatedAt: "2026-12-01" }),
      item("t2", "prs", "web", { updatedAt: "2026-12-05" }),
      item("o", "prs", "web", { status: "todo", updatedAt: "2026-12-09" }),
      item("p", "prs", "web", { status: "in_progress", updatedAt: "2026-11-01" }),
    ];
    show({ items: dated });
    expect(groupHeads()).toEqual(["In progress", "Todo", "Triage"]);
    expect(groupTitles("Workspace My app")).toEqual(["Item p", "Item o", "Item t2", "Item t1"]);
    expect(screen.getByRole("listitem", { name: "Triage items" }).querySelector(".status-group-head .when")?.textContent).toBe("2");
    fireEvent.change(screen.getByLabelText("Sort My app"), { target: { value: "updated" } });
    expect(groupHeads(), "one flat list").toEqual([]);
    expect(groupTitles("Workspace My app")).toEqual(["Item o", "Item t2", "Item t1", "Item p"]);
  });

  it("folds done and declined next to active items, unfolds them on click, and remembers it", () => {
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "", status: "all", sources: [] }));
    showMixed();
    expect(groupHeads()).toEqual(["Declined", "Done", "In progress", "Todo", "Triage"]);
    expect(screen.getByRole("button", { name: "Expand Done" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Expand Done" }));
    expect(titles()).toContain("Item x");
    expect(titles()).not.toContain("Item z");
    fireEvent.click(screen.getByRole("button", { name: "Collapse Triage" }));
    expect(titles()).not.toContain("Item t");
    cleanup();
    showMixed();
    expect(titles().sort()).toEqual(["Item o", "Item p", "Item x"]);
  });

  it("doesn't fold done or declined when they're all that shows", () => {
    showMixed();
    fireEvent.change(screen.getByLabelText("Filter My app by status"), { target: { value: "done" } });
    expect(groupHeads()).toEqual(["Done"]);
    expect(titles()).toEqual(["Item x"]);
  });

  it("remembers the sort across restarts, and the sort doesn't light the funnel", () => {
    showMixed();
    fireEvent.change(screen.getByLabelText("Sort My app"), { target: { value: "updated" } });
    cleanup();
    showMixed();
    expect((screen.getByLabelText("Sort My app") as HTMLSelectElement).value).toBe("updated");
    expect(groupHeads()).toEqual([]);
    expect(screen.getByRole("button", { name: "Filters for My app" }).className).not.toContain("applied");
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

describe("Queue board", () => {
  const mixed = [
    item("t1", "prs", "web", { updatedAt: "2026-12-01" }),
    item("t2", "prs", "web", { updatedAt: "2026-12-05" }),
    item("p", "prs", "web", { status: "in_progress", sourceState: "closed" }),
    item("x", "prs", "web", { status: "done" }),
    item("z", "prs", "web", { status: "declined" }),
    item("d", "old", null),
  ];
  const board = (props: Partial<Parameters<typeof Queue>[0]> = {}) => show({ items: mixed, layout: "board", ...props });
  const heads = () => screen.getAllByRole("columnheader").map((h) => h.getAttribute("aria-label"));
  const cell = (lane: string, status: string) => within(screen.getByRole("region", { name: `Lane ${lane}` })).getByRole("list", { name: `${status} items` });
  const cards = (lane: string, status: string) => within(cell(lane, status)).queryAllByText(/^Item /).map((e) => e.textContent);

  it("has a column per Docket status in process order, with counts, and a lane per workspace", () => {
    board();
    expect(heads()).toEqual(["Triage (3)", "Todo (0)", "In progress (1)", "Done (0)"]);
    expect(cards("My app", "Triage"), "newest first, as the list").toEqual(["Item t2", "Item t1"]);
    expect(cards("My app", "In progress")).toEqual(["Item p"]);
    expect(cards("No docket", "Triage")).toEqual(["Item d"]);
    expect(screen.queryByLabelText("Sort My app"), "the board has no sort").toBeNull();
  });

  it("shows columns the filter hides as empty drop targets", () => {
    board();
    expect(cards("My app", "Todo")).toEqual([]);
    expect(within(cell("My app", "Todo")).queryByText(/Hidden by the filter/)).toBeNull();
    expect(within(cell("My app", "Done")).getByText(/Hidden by the filter/)).toBeTruthy();
  });

  it("follows the workspace's filter", () => {
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "", status: "all", sources: [] }));
    board();
    expect(cards("My app", "Done")).toEqual(["Item x"]);
  });

  it("has no declined column: declined items stay in the list, and a card's status pick declines it", () => {
    localStorage.setItem("docket.filters.app", JSON.stringify({ q: "", status: "all", sources: [] }));
    board({ selected: "t1" });
    expect(screen.queryByRole("list", { name: "Declined items" })).toBeNull();
    expect(screen.queryByText("Item z")).toBeNull();
    const card = screen.getByText("Item t1").closest("li")!;
    fireEvent.change(within(card).getByLabelText("Status"), { target: { value: "declined" } });
    expect(api.setStatus).toHaveBeenCalledWith("t1", "declined");
  });

  it("selects a card on click, shows what a row shows, and its status pick still works", () => {
    const { onSelect } = board({ selected: "p" });
    fireEvent.click(screen.getByText("Item t2"));
    expect(onSelect).toHaveBeenCalledWith("t2");
    const card = screen.getByText("Item p").closest("li")!;
    expect(card.className).toContain("sel");
    expect(within(card).getByText("closed at source")).toBeTruthy();
    expect(card.querySelector(".badge.status"), "the column says the status").toBeNull();
    fireEvent.change(within(card).getByLabelText("Status"), { target: { value: "done" } });
    expect(api.setStatus).toHaveBeenCalledWith("p", "done");
  });

  it("folds a lane with the same fold as the list", () => {
    board({ docket: ALL_DOCKETS });
    fireEvent.click(screen.getByRole("button", { name: "Collapse workspace My app" }));
    expect(screen.queryByText("Item t1")).toBeNull();
    expect(heads()[0], "counts only unfolded lanes").toBe("Triage (1)");
    cleanup();
    show({ items: mixed, docket: ALL_DOCKETS });
    expect(screen.queryByText("Item t1")).toBeNull();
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

describe("Queue code", () => {
  const p = { started: true, briefSubmitted: true, plan: true, doc: true, approved: true, accepted: true };
  const code = (ci: "failing" | "pending") => ({
    branch: "x", worktree: true, local: true, upstream: "origin/x", ahead: 0, behind: 0, behindBase: 0, uncommitted: 0, stale: false, changedAt: 0,
    prs: [{ number: 7, repo: "o/n", title: "", url: "", state: "open" as const, mergeable: "clean" as const, newComments: 0, ci: { state: ci, failing: ci === "failing" ? [{ name: "test" }] : [] } }],
  });
  it("says why an item's code needs you, and stays quiet when it doesn't", () => {
    show({ progress: { a: p, b: p }, code: { a: code("failing"), b: code("pending") } });
    const row = (slug: string) => screen.getByText(`Item ${slug}`).closest("li")!;
    expect(row("a").querySelector(".badge.attention")?.textContent).toBe("needs you");
    expect(row("a").querySelector(".needs-you.code")?.textContent).toContain("#7: CI failed (test)");
    expect(row("b").querySelector(".badge.attention")?.textContent).toBe("blocked externally");
    expect(row("b").querySelector(".needs-you")).toBeNull();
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
    const lines = [...app().querySelectorAll(".needs-you")].map((l) => l.textContent);
    expect(lines).toEqual(["needs youtrust this folder", "needs youplan: Has a question"]);
    const row = screen.getByText("Item a").closest("li")!;
    expect(row.querySelectorAll(".needs-you").length).toBe(2);
    expect(screen.getByText("Item b").closest("li")!.querySelector(".needs-you")).toBeNull();
  });
});

describe("Queue refresh", () => {
  const report = (added: number, updated: number, closed: number) => ({ lastSync: 1, lastError: null, lastReport: { added, updated, closed } });
  const mixed = [
    docket("web", "app"),
    docket("ops", "app", { title: "Ops desk" }),
    docket("design", "app", { title: "Design reviews", paused: true }),
    docket("off", "app", { pluginReady: false }),
    docket("infra", "api"),
  ];
  const both = [workspace("app", { title: "My app" }), workspace("api")];
  const button = () => within(app()).getByRole("button", { name: "Sync My app's dockets now" });
  // Earlier tests' scripted syncs don't carry over.
  beforeEach(() => {
    api.syncNow.mockReset().mockImplementation(async () => {});
    api.listDockets.mockReset().mockResolvedValue([]);
  });

  it("syncs every unpaused, ready docket in that workspace only, and says which paused ones it skips", async () => {
    show({ dockets: mixed, workspaces: both });
    expect(button().getAttribute("title")).toBe("Sync this workspace's dockets now · never synced · skips paused: Design reviews");
    fireEvent.click(button());
    await waitFor(() => expect(api.listDockets).toHaveBeenCalled());
    expect(api.syncNow.mock.calls.map(([d]) => d).sort()).toEqual(["ops", "web"]);
  });

  it("is disabled while the syncs run, so a second click starts nothing, then shows what came in", async () => {
    let finish = () => {};
    api.syncNow.mockImplementation(() => new Promise<void>((r) => (finish = r)));
    api.listDockets.mockResolvedValue([docket("web", "app", { status: report(2, 0, 1) })]);
    const { onWorkspace } = show({ dockets: [docket("web", "app")] });
    fireEvent.click(button());
    fireEvent.click(button());
    expect(api.syncNow).toHaveBeenCalledTimes(1);
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    expect(button().getAttribute("aria-busy")).toBe("true");
    expect(onWorkspace).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(await within(app()).findByRole("status")).toHaveProperty("textContent", "2 new, 1 closed");
    expect((button() as HTMLButtonElement).disabled).toBe(false);
  });

  it("says up to date, then hides the counts", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.listDockets.mockResolvedValue([docket("web", "app", { status: report(0, 0, 0) })]);
      show({ dockets: [docket("web", "app")] });
      fireEvent.click(button());
      expect((await within(app()).findByRole("status")).textContent).toBe("Up to date");
      await act(async () => vi.advanceTimersByTime(5000));
      expect(within(app()).queryByRole("status")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows each docket whose sync failed until closed", async () => {
    api.syncNow.mockImplementation(async (d: string) => {
      if (d === "ops") throw "gh: not logged in";
    });
    api.listDockets.mockResolvedValue([docket("web", "app", { status: report(1, 0, 0) }), docket("ops", "app", { title: "Ops desk" })]);
    show({ dockets: [docket("web", "app"), docket("ops", "app", { title: "Ops desk" })] });
    fireEvent.click(button());
    const status = await within(app()).findByRole("status");
    expect(status.querySelector(".note")?.textContent).toBe("1 new");
    expect(status.querySelector(".err-line")?.textContent).toBe("Ops desk: gh: not logged in");
    fireEvent.click(within(status).getByRole("button", { name: "Close My app's sync errors" }));
    expect(within(app()).queryByRole("status")).toBeNull();
  });

  it("is disabled when every docket is paused", () => {
    show({ dockets: [docket("web", "app", { paused: true })] });
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    expect(button().getAttribute("title")).toBe("All of this workspace's dockets are paused");
  });

  it("makes the header's controls labelled icon buttons", () => {
    show();
    for (const name of ["Filters for My app", "Sync My app's dockets now", "New docket in My app"]) {
      const b = within(app()).getByRole("button", { name });
      expect(b.tagName).toBe("BUTTON");
      expect(b.classList.contains("icon-btn")).toBe(true);
      expect(b.getAttribute("title")).toBeTruthy();
      expect(b.querySelector("svg")).not.toBeNull();
    }
  });
});
