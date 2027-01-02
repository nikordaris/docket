// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";

// These tests click through the whole app. On a busy CI runner a screen can take longer than the
// default 1 s to appear (one took 1.13 s), so wait longer before calling it missing.
configure({ asyncUtilTimeout: 5000 });

const item: Record<string, unknown> = { slug: "a", source: "s", id: "1", title: "Item A", updatedAt: "", tags: {}, userTags: {}, payload: null, status: "triage", sourceState: "open", session: null, docket: null };
/** A second item, listed when set. */
let itemB: Record<string, unknown> | null = null;
let dockets = [{ name: "web" }];
/** When set, listDockets waits for it (to order the load against clicks). */
let docketsGate: Promise<void> | null = null;
/** The dockets whose file roots were asked for. */
const rootsAsked = vi.hoisted(() => [] as (string | null)[]);
/** The open item's flow (null: none yet), and whether its session is running. */
let flow: unknown = null;
let alive = false;
/** What `closeItem` returns: ending the item's session, for as long as it takes. */
let closing: Promise<string[]> = Promise.resolve([]);
const termMounts = vi.hoisted(() => [] as string[]);
/** Each `setFocus` the app sent, and how often it opened the orchestrator. */
const focus = vi.hoisted(() => [] as { view: string; docket: string | null; item: string | null; section: string | null }[]);
const opened = vi.hoisted(() => ({ orchestrator: 0 }));
vi.mock("./lib/api", () => ({
  api: new Proxy(
    {},
    {
      get: (_t, k) =>
        k === "listItems"
          ? async () => (itemB ? [item, itemB] : [item])
          : k === "listDockets"
            ? async () => (await docketsGate, dockets)
            : k === "docketRoots"
              ? async (name: string | null) => (rootsAsked.push(name), [])
            : k === "claudeTrust"
              ? async () => ({ path: "/h/.docket", state: "trusted", by: "/h/.docket" })
            : k === "openOrchestrator"
              ? async () => (opened.orchestrator++, "dk-orchestrator")
            : k === "setFocus"
              ? async (f: (typeof focus)[number]) => void focus.push(f)
              : k === "readFlow"
                ? async () => flow
                : k === "sessionAlive"
                  ? async () => alive
                : k === "closeItem"
                  ? () => closing
                  : async () => (String(k).startsWith("list") || k === "readDocs" ? [] : null),
    },
  ),
  effectiveTags: () => ({}),
  isActive: () => true,
  STATUSES: ["triage", "todo", "in_progress", "done", "declined"],
  STATUS_LABEL: {},
}));
vi.mock("./lib/ask", () => ({ ask: async () => true }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./ItemTab", () => ({
  ItemTab: ({ onView, onShow }: { onView: (v: string) => void; onShow: (t: unknown) => void }) => (
    <div>
      item tab
      {["brief", "plan", "review"].map((v) => (
        <button key={v} onClick={() => onView(v)}>
          view {v}
        </button>
      ))}
      <button onClick={() => onShow({ kind: "task", slug: "a", agent: "dk-a-plan", task: "plan" })}>show plan</button>
    </div>
  ),
}));
vi.mock("./Term", async () => {
  const { useEffect } = await import("react");
  return {
    Term: ({ spec, watch, onExit }: { spec: { kind: string; agent?: string | null }; watch?: boolean; onExit?: () => void }) => {
      const name = `term:${spec.kind}`;
      useEffect(() => void termMounts.push(`${name}:${spec.agent ?? ""}`), [name, spec.agent]);
      return (
        <div>
          {name}
          {watch ? " (watching)" : ""}
          {spec.kind === "chat" && <button onClick={onExit}>claude exits</button>}
        </div>
      );
    },
  };
});
vi.mock("./Viewer", async () => ({
  // Tabs (each closable), history buttons and the active tab's view; enough to drive navigation.
  // Loads its file roots when they change, as the real one does.
  Viewer: function Viewer({
    tabs,
    active,
    onActivate,
    onClose,
    nav,
    files,
  }: {
    tabs: { id: string; label: string; render: () => React.ReactNode }[];
    active: string;
    onActivate: (ctx: string, tab: string) => void;
    onClose: (id: string) => void;
    nav: { back: () => void; forward: () => void; canBack: boolean; canForward: boolean };
    files: { loadRoots: () => Promise<unknown>; rootsKey: string } | null;
  }) {
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => void files?.loadRoots(), [files?.rootsKey]);
    return (
      <div className="viewer">
        <button aria-label="Back" disabled={!nav.canBack} onClick={nav.back} />
        <button aria-label="Forward" disabled={!nav.canForward} onClick={nav.forward} />
        {tabs.map((t) => (
          <span key={t.id}>
            <button onClick={() => onActivate(t.id, t.id)}>tab:{t.label}</button>
            <button aria-label={`Close ${t.label}`} onClick={() => onClose(t.id)} />
          </span>
        ))}
        <div data-testid="active">{active}</div>
        {tabs.find((t) => t.id === active)?.render()}
      </div>
    );
  },
  DocView: () => null,
}));
vi.mock("./Queue", () => ({
  ALL_DOCKETS: "",
  NO_DOCKET: "\u0000none",
  Queue: ({
    items,
    dockets,
    docket,
    onDocket,
    onNewDocket,
    onSelect,
    layout,
  }: {
    layout?: string;
    items: { slug: string; title: string }[];
    dockets: { name: string }[];
    docket: string;
    onDocket: (d: string) => void;
    onNewDocket: (workspace: string) => void;
    onSelect: (s: string) => void;
  }) => (
    <ul>
      {dockets.map((d) => (
        <li key={d.name} onClick={() => onDocket(d.name)}>
          Open docket {d.name}
        </li>
      ))}
      <li onClick={() => onNewDocket("app")}>New docket in app</li>
      <li>current:{docket || "none"}</li>
      <li>layout:{layout}</li>
      {items.map((i) => (
        <li key={i.slug} onClick={() => onSelect(i.slug)}>
          {i.title}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./Workspaces", () => ({
  WorkspacePage: () => <div>workspace page</div>,
  NewWorkspacePage: ({ onCreated }: { onCreated: (name: string) => void }) => <button onClick={() => onCreated("app")}>Create app</button>,
  WorkspacesSection: () => null,
}));
vi.mock("./Dockets", () => ({
  DocketPage: ({ name, onOpen }: { name: string; onOpen: (p: { kind: string; name: string }) => void }) => (
    <div>
      docket page {name}
      <button onClick={() => onOpen({ kind: "workspace", name: "app" })}>Open workspace app</button>
    </div>
  ),
  // Creating "fresh" adds it to the list the backend returns, as create_docket does.
  NewDocketPage: ({ onCreated }: { onCreated: (name: string) => void }) => (
    <div>
      new docket
      <button
        onClick={() => {
          dockets = [...dockets, { name: "fresh" }];
          onCreated("fresh");
        }}
      >
        Create fresh
      </button>
    </div>
  ),
}));
vi.mock("./Home", () => ({ AllDocketsPage: () => <div>all dockets page</div> }));
vi.mock("./Setup", () => ({ SetupBanner: () => null, ToolsSection: () => null }));

import App from "./App";
import { BOARD_MIN_WIDTH } from "./lib/board";

afterEach(() => {
  cleanup();
  localStorage.clear();
  dockets = [{ name: "web" }];
  rootsAsked.length = 0;
  flow = null;
  alive = false;
  item.docket = null;
  itemB = null;
  termMounts.length = 0;
  focus.length = 0;
  opened.orchestrator = 0;
  docketsGate = null;
});

const shell = () => screen.getByText("term:shell").closest("section") as HTMLElement;
const grid = (c: HTMLElement) => (c.querySelector("main") as HTMLElement).style.gridTemplateAreas;

describe("startup", () => {
  it("keeps an item opened while the dockets load", async () => {
    let open!: () => void;
    docketsGate = new Promise((r) => (open = r));
    render(<App />);
    const a = await screen.findByText("Item A");
    // The dockets arrive, and the item is clicked once they render but before React runs that
    // render's effects (a MutationObserver callback runs right after the commit).
    await new Promise<void>((done) => {
      const seen = new MutationObserver(() => {
        if (!screen.queryByText("current:web")) return;
        seen.disconnect();
        fireEvent.click(a);
        done();
      });
      seen.observe(document.body, { subtree: true, childList: true, characterData: true });
      open();
    });
    await screen.findByText("item tab");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("item tab")).toBeTruthy();
    expect(screen.queryByText(/docket page/)).toBeNull();
  });
});

describe("terminal toggle", () => {
  it("hides the item's shell without closing it, and shows it again", async () => {
    const { container } = render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    // The first item page in this file renders cold, which can take over findBy's 1 s default on CI.
    await screen.findByText("term:shell", {}, { timeout: 5000 });
    expect(shell().hidden).toBe(false);
    expect(grid(container)).toContain("shell");

    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    await waitFor(() => expect(shell().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    expect(screen.getByText("term:shell")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    await waitFor(() => expect(shell().hidden).toBe(false));
  });

  it("shows a home shell when no item or docket is open, and keeps it running while hidden", async () => {
    dockets = [];
    const { container } = render(<App />);
    await screen.findByText("term:home");
    const home = () => screen.getByText("term:home").closest("section") as HTMLElement;
    expect(home().hidden).toBe(false);
    expect(grid(container)).toContain("shell");
    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    await waitFor(() => expect(home().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(home().hidden).toBe(true);
    expect(shell().hidden).toBe(false);
  });

  it("starts nothing while off, and the selection's shell when switched on", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    fireEvent.click(await screen.findByText("Item A"));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("term:shell")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    expect((await screen.findByText("term:shell")).closest("section")?.hidden).toBe(false);
  });

  it("switches to the Docket folder's shell on Settings and back", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    fireEvent.click(screen.getByRole("button", { name: /Settings/ }));
    const settings = await screen.findByText("term:settings-shell");
    expect(settings.closest("section")?.hidden).toBe(false);
    expect(shell().hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(shell().hidden).toBe(false));
    expect(settings.closest("section")?.hidden).toBe(true);
  });
});

describe("Docket panel toggle", () => {
  it("hides the Docket panel from the footer and remembers it", async () => {
    const { container, unmount } = render(<App />);
    await screen.findByText("Item A");
    const panel = () => container.querySelector(".docket-panel") as HTMLElement;
    const toggle = () => screen.getByRole("button", { name: "Docket" });
    expect(toggle().title).toBe("Docket");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle());
    expect(panel().hidden).toBe(true);
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector("[aria-label='Resize queue']")).toBeNull();
    unmount();
    const again = render(<App />);
    await screen.findByText("Item A");
    expect((again.container.querySelector(".docket-panel") as HTMLElement).hidden).toBe(true);
  });
});

describe("docket panel width", () => {
  it("shows the list until the panel is wide enough for every status column, then the board", async () => {
    localStorage.setItem("docket.layout", JSON.stringify({ queue: BOARD_MIN_WIDTH - 1 }));
    const { unmount } = render(<App />);
    expect(await screen.findByText("layout:list")).toBeTruthy();
    unmount();
    localStorage.setItem("docket.layout", JSON.stringify({ queue: BOARD_MIN_WIDTH }));
    render(<App />);
    expect(await screen.findByText("layout:board")).toBeTruthy();
  });
});

describe("dockets", () => {
  it("starts on every docket at a glance when there are none, with the orchestrator in the panel", async () => {
    dockets = [];
    render(<App />);
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(await screen.findByText("term:agent")).toBeTruthy();
    expect(opened.orchestrator).toBe(1);
    expect((screen.getByText("term:home").closest("section") as HTMLElement).hidden).toBe(false);
  });

  it("opens a new docket once it's created", async () => {
    render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByText("New docket in app"));
    fireEvent.click(await screen.findByText("Create fresh"));
    expect(await screen.findByText("docket page fresh")).toBeTruthy();
    expect(screen.getByText("current:fresh")).toBeTruthy();
    expect(screen.queryByText("new docket")).toBeNull();
  });

  it("opens a new workspace once it's added", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "New workspace" }));
    fireEvent.click(await screen.findByText("Create app"));
    expect(await screen.findByText("workspace page")).toBeTruthy();
    expect(screen.queryByText("tab:New workspace")).toBeNull();
  });

  it("closes a saved tab of a page the app no longer has", async () => {
    localStorage.setItem("docket.openTabs", JSON.stringify(["source:web:gh", "docket:web"]));
    localStorage.setItem("docket.activeTab", "source:web:gh");
    render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    expect(screen.getAllByText(/^tab:/).map((t) => t.textContent)).toEqual(["tab:web"]);
  });

  it("forgets a remembered docket that's gone when there are none, without reading its folder", async () => {
    dockets = [];
    localStorage.setItem("docket.docket", "gone");
    render(<App />);
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(screen.getByText("current:none")).toBeTruthy();
    await waitFor(() => expect(rootsAsked).toContain(null));
    expect(rootsAsked).not.toContain("gone");
  });

  it("starts on the first docket when none is picked", async () => {
    dockets = [
      { name: "web" },
      { name: "ops" },
    ];
    render(<App />);
    expect(await screen.findByText("docket page ops")).toBeTruthy();
    expect(screen.getByText("current:ops")).toBeTruthy();
  });

  it("a docket has its own page and shell, and can be reached again from an item", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open docket web"));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    expect(screen.getByText("current:web")).toBeTruthy();
    const docketShell = () => screen.getByText("term:docket-shell").closest("section") as HTMLElement;
    await waitFor(() => expect(docketShell().hidden).toBe(false));

    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(docketShell().hidden).toBe(true);

    fireEvent.click(screen.getByText("Open docket web"));
    await waitFor(() => expect(docketShell().hidden).toBe(false));
    expect(shell().hidden).toBe(true);
  });

  it("remembers the current docket, and falls back to the first when it's gone", async () => {
    localStorage.setItem("docket.docket", "web");
    const { unmount } = render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    unmount();
    dockets = [{ name: "ops" }];
    render(<App />);
    expect(await screen.findByText("docket page ops")).toBeTruthy();
    expect(screen.getByText("current:ops")).toBeTruthy();
  });
});

describe("tabs and history", () => {
  it("opens a workspace as a tab next to a docket's, and walks back and forward across tabs", async () => {
    render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByText("Open workspace app"));
    expect(await screen.findByText("tab:Workspace · app")).toBeTruthy();
    expect(screen.getByText("workspace page")).toBeTruthy();

    fireEvent.click(screen.getByText("tab:web"));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("workspace page")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    await screen.findByText("term:shell");
    expect(screen.getByTestId("active").textContent).toBe("item:a");
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps every tab in one strip, appending items and dockets, and closes any of them", async () => {
    dockets = [
      { name: "web" },
      { name: "ops" },
    ];
    render(<App />);
    fireEvent.click(await screen.findByText("Open docket web"));
    fireEvent.click(await screen.findByText("Open workspace app"));
    expect(await screen.findByText("tab:Workspace · app")).toBeTruthy();
    fireEvent.click(screen.getByText("Open docket ops"));
    await screen.findByText("docket page ops");
    fireEvent.click(screen.getByText("Item A"));
    await screen.findByText("item tab");
    expect(screen.getAllByText(/^tab:/).map((t) => t.textContent)).toEqual(["tab:ops", "tab:web", "tab:Workspace · app", "tab:Item A"]);
    // Opening it again shows its tab; it isn't added twice.
    fireEvent.click(screen.getByText("Open docket web"));
    await screen.findByText("docket page web");
    expect(screen.getAllByText("tab:web")).toHaveLength(1);
    // Closing the tab shown shows its neighbour; closing another leaves the shown one.
    fireEvent.click(screen.getByRole("button", { name: "Close web" }));
    expect(await screen.findByText("workspace page")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close Item A" }));
    expect(screen.getByText("workspace page")).toBeTruthy();
    expect(screen.getAllByText(/^tab:/).map((t) => t.textContent)).toEqual(["tab:ops", "tab:Workspace · app"]);
    expect(JSON.parse(localStorage.getItem("docket.openTabs")!)).toEqual(["docket:ops", "workspace:app"]);
  });

  it("goes back with ⌘[", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open workspace app"));
    await screen.findByText("workspace page");
    fireEvent.keyDown(window, { key: "[", metaKey: true });
    await waitFor(() => expect(screen.queryByText("workspace page")).toBeNull());
    expect(screen.getByText("docket page web")).toBeTruthy();
  });
});

describe("the orchestrator", () => {
  const openItem = async () => {
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("item tab");
  };
  const chatPanel = () => document.querySelector("section.chat") as HTMLElement | null;

  const orchestratorPane = () => screen.getByText("term:agent").closest(".chat-pane") as HTMLElement;
  const crumb = (name: string) => screen.getByRole("button", { name });

  it("stays mounted while an item's worker is shown, and is started once", async () => {
    item.docket = { name: "web", cwd: "/w", dirs: [] };
    render(<App />);
    await screen.findByText("docket page web");
    await screen.findByText("term:agent");
    expect(crumb("Docket chat").getAttribute("aria-current")).toBe("page");
    await openItem();
    expect(orchestratorPane().hidden).toBe(true);
    fireEvent.click(crumb("Docket chat"));
    expect(orchestratorPane().hidden).toBe(false);
    // Settings has no session of its own: the panel stays on the same conversation.
    fireEvent.click(screen.getByRole("button", { name: "⚙ Settings" }));
    await waitFor(() => expect(screen.queryByText("item tab")).toBeNull());
    expect(crumb("Docket chat").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("button", { name: "Settings chat" })).toBeNull();
    expect(orchestratorPane().hidden).toBe(false);
    fireEvent.click(screen.getByText("Open docket web"));
    await waitFor(() => expect(screen.queryByText("item tab")).toBeNull());
    expect(orchestratorPane().hidden).toBe(false);
    expect(opened.orchestrator).toBe(1);
    expect(termMounts.filter((t) => t === "term:agent:dk-orchestrator")).toHaveLength(1);
  });

  it("hides and shows from the footer, remembered across items and dockets", async () => {
    render(<App />);
    await screen.findByText("term:agent");
    fireEvent.click(screen.getByRole("button", { name: "Claude" }));
    expect(chatPanel()).toBeNull();
    await openItem();
    expect(chatPanel()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Claude" }));
    expect(chatPanel()).not.toBeNull();
  });

  it("is told what's shown: the docket, then the item and its docket, then Settings and its section", async () => {
    item.docket = { name: "ops", cwd: "/o", dirs: [] };
    render(<App />);
    await screen.findByText("docket page web");
    const last = () => focus[focus.length - 1];
    await waitFor(() => expect(last()).toEqual({ view: "docket", docket: "web", item: null, section: null }));
    await openItem();
    await waitFor(() => expect(last()).toEqual({ view: "item", docket: "ops", item: "a", section: null }));
    fireEvent.click(screen.getByText("Open docket web"));
    await waitFor(() => expect(last()).toEqual({ view: "docket", docket: "web", item: null, section: null }));
    localStorage.setItem("docket.settings.section", "plugins");
    fireEvent.click(screen.getByRole("button", { name: "⚙ Settings" }));
    await waitFor(() => expect(last()).toEqual({ view: "settings", docket: null, item: null, section: "plugins" }));
  });
});

describe("the item's worker in the panel", () => {
  const openItem = async () => {
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("item tab");
  };
  const crumb = (name: string) => screen.getByRole("button", { name });

  it("shows when the item is selected, as a chat, with the breadcrumb back to Docket", async () => {
    flow = { started: true, doc: "# P", seen: null, authors: [], threads: [] };
    alive = true;
    render(<App />);
    await openItem();
    expect(await screen.findByText("term:chat")).toBeTruthy();
    expect(crumb("Item A").getAttribute("aria-current")).toBe("page");
    fireEvent.click(crumb("Docket chat"));
    expect(screen.queryByText("term:chat")).toBeNull();
    expect(crumb("Docket chat").getAttribute("aria-current")).toBe("page");
    fireEvent.click(crumb("Item A"));
    expect(await screen.findByText("term:chat")).toBeTruthy();
  });

  it("follows the item tab shown: switching between open items switches their sessions", async () => {
    itemB = { ...item, slug: "b", id: "2", title: "Item B" };
    render(<App />);
    await openItem();
    expect(crumb("Item A").getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByText("Item B"));
    await waitFor(() => expect(crumb("Item B").getAttribute("aria-current")).toBe("page"));
    expect(screen.queryByRole("button", { name: "Item A" })).toBeNull();
    fireEvent.click(screen.getByText("tab:Item A"));
    await waitFor(() => expect(crumb("Item A").getAttribute("aria-current")).toBe("page"));
    expect(screen.getAllByText(/^tab:Item/)).toHaveLength(2);
  });

  it("offers nothing for a session until it has finished ending", async () => {
    alive = true;
    let ended!: (problems: string[]) => void;
    closing = new Promise((r) => (ended = r));
    render(<App />);
    await openItem();
    await screen.findByText("claude exits");
    const exits = screen.getByText("claude exits");
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(await screen.findByText("Ending the item's session…")).toBeTruthy();
    fireEvent.click(exits);
    const offers = () => screen.queryAllByRole("button", { name: /open session|end session|start over/i });
    expect(offers()).toEqual([]);
    ended([]);
    expect(await screen.findByRole("button", { name: "Open session" })).toBeTruthy();
    expect(screen.queryByText("Ending the item's session…")).toBeNull();
  });

  it("offers to open the worker when it isn't running", async () => {
    flow = { started: false, doc: null, seen: null, authors: [], threads: [] };
    alive = false;
    render(<App />);
    await openItem();
    expect(await screen.findByRole("button", { name: "Open session" })).toBeTruthy();
    expect(screen.getByText(/isn't|no docket/)).toBeTruthy();
  });

  it("shows a session picked under the worker read-only, until you choose to type", async () => {
    render(<App />);
    await openItem();
    fireEvent.click(screen.getByRole("button", { name: "Claude" }));
    expect(document.querySelector("section.chat")).toBeNull();
    fireEvent.click(screen.getByText("show plan"));
    expect(await screen.findByText("term:agent (watching)")).toBeTruthy();
    expect(crumb("plan").getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Type" }));
    expect(await screen.findAllByText("term:agent")).toHaveLength(2);
    expect(termMounts).toContain("term:agent:dk-a-plan");
    fireEvent.click(crumb("Item A"));
    expect(screen.queryByRole("button", { name: "plan" })).toBeNull();
  });
});
