// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";

// These tests click through the whole app. On a busy CI runner a screen can take longer than the
// default 1 s to appear (one took 1.13 s), so wait longer before calling it missing.
configure({ asyncUtilTimeout: 5000 });

const item: Record<string, unknown> = { slug: "a", source: "s", id: "1", title: "Item A", updatedAt: "", tags: {}, userTags: {}, payload: null, status: "triage", sourceState: "open", session: null, docket: null };
let dockets = [{ name: "web", plugins: [] }];
/** When set, listDockets waits for it (to order the load against clicks). */
let docketsGate: Promise<void> | null = null;
/** The dockets whose file roots were asked for. */
const rootsAsked = vi.hoisted(() => [] as (string | null)[]);
/** The open item's flow (null: none yet), and which of its sessions are running. */
let flow: unknown = null;
let alive: string[] = [];
const termMounts = vi.hoisted(() => [] as string[]);
vi.mock("./lib/api", () => ({
  api: new Proxy(
    {},
    {
      get: (_t, k) =>
        k === "listItems"
          ? async () => [item]
          : k === "listDockets"
            ? async () => (await docketsGate, dockets)
            : k === "docketRoots"
              ? async (name: string | null) => (rootsAsked.push(name), [])
            : k === "openDocketSession"
              ? async (name: string) => `dk-docket-${name}`
              : k === "readFlow"
                ? async () => flow
                : k === "sessionAlive"
                  ? async (_slug: string, mode: string) => alive.includes(mode)
                  : async () => (String(k).startsWith("list") || k === "readDocs" ? [] : null),
    },
  ),
  effectiveTags: () => ({}),
  isActive: () => true,
  STATUSES: [],
  STATUS_LABEL: {},
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./ItemTab", () => ({
  ItemTab: ({ onStep }: { onStep: (s: string) => void }) => (
    <div>
      item tab
      {["item", "plan", "artifact"].map((s) => (
        <button key={s} onClick={() => onStep(s)}>
          step {s}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("./Term", async () => {
  const { useEffect } = await import("react");
  return {
    Term: ({ spec }: { spec: { kind: string; mode?: string } }) => {
      const name = `term:${spec.kind}${spec.mode ? `:${spec.mode}` : ""}`;
      useEffect(() => void termMounts.push(name), [name]);
      return <div>{name}</div>;
    },
  };
});
vi.mock("./Viewer", async () => ({
  // Tabs, history buttons and the active fixed tab's view; enough to drive navigation. Loads its file
  // roots when they change, as the real one does.
  Viewer: function Viewer({
    fixed,
    active,
    onActivate,
    nav,
    loadRoots,
    rootsKey,
  }: {
    fixed: { id: string; label: string; render: () => React.ReactNode }[];
    active: string;
    onActivate: (id: string) => void;
    nav: { back: () => void; forward: () => void; canBack: boolean; canForward: boolean };
    loadRoots: () => Promise<unknown>;
    rootsKey: string;
  }) {
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => void loadRoots(), [rootsKey]);
    return (
    <div className="viewer">
      <button aria-label="Back" disabled={!nav.canBack} onClick={nav.back} />
      <button aria-label="Forward" disabled={!nav.canForward} onClick={nav.forward} />
      {fixed.map((t) => (
        <button key={t.id} onClick={() => onActivate(t.id)}>
          tab:{t.label}
        </button>
      ))}
      <div data-testid="active">{active}</div>
      {fixed.find((t) => t.id === active)?.render()}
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
    onSelect,
    showFilters,
  }: {
    items: { slug: string; title: string }[];
    dockets: { name: string }[];
    docket: string;
    onDocket: (d: string) => void;
    onSelect: (s: string) => void;
    showFilters?: boolean;
  }) => (
    <ul>
      <li>filters:{showFilters ? "shown" : "hidden"}</li>
      {dockets.map((d) => (
        <li key={d.name} onClick={() => onDocket(d.name)}>
          Open docket {d.name}
        </li>
      ))}
      <li>current:{docket || "none"}</li>
      {items.map((i) => (
        <li key={i.slug} onClick={() => onSelect(i.slug)}>
          {i.title}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./Sources", () => ({ SourcePage: () => <div>source page</div> }));
vi.mock("./Dockets", () => ({
  DocketPage: ({ name, onOpen }: { name: string; onOpen: (p: { kind: string; docket: string; name: string }) => void }) => (
    <div>
      docket page {name}
      <button onClick={() => onOpen({ kind: "source", docket: name, name: "gh" })}>Open source gh</button>
    </div>
  ),
  // Creating "fresh" adds it to the list the backend returns, as create_docket does.
  NewDocketPage: ({ onCreated }: { onCreated: (name: string) => void }) => (
    <div>
      new docket
      <button
        onClick={() => {
          dockets = [...dockets, { name: "fresh", plugins: [] }];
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

afterEach(() => {
  cleanup();
  localStorage.clear();
  dockets = [{ name: "web", plugins: [] }];
  rootsAsked.length = 0;
  flow = null;
  alive = [];
  item.docket = null;
  termMounts.length = 0;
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

  it("folds the docket filters from the funnel next to + and remembers it", async () => {
    const { unmount } = render(<App />);
    await screen.findByText("Item A");
    const toggle = () => screen.getByRole("button", { name: "Filters" });
    expect(screen.getByText("filters:shown")).toBeTruthy();
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle());
    expect(screen.getByText("filters:hidden")).toBeTruthy();
    expect(localStorage.getItem("docket.filters")).toBe("0");
    unmount();
    render(<App />);
    await screen.findByText("Item A");
    expect(screen.getByText("filters:hidden")).toBeTruthy();
  });
});

describe("dockets", () => {
  it("starts on every docket at a glance when there are none, with no Claude session", async () => {
    dockets = [];
    render(<App />);
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(screen.getByText(/Pick a docket to manage it/)).toBeTruthy();
    expect(screen.queryByText("term:agent")).toBeNull();
    expect((screen.getByText("term:home").closest("section") as HTMLElement).hidden).toBe(false);
  });

  it("opens a new docket once it's created", async () => {
    render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New docket" }));
    fireEvent.click(await screen.findByText("Create fresh"));
    expect(await screen.findByText("docket page fresh")).toBeTruthy();
    expect(screen.getByText("current:fresh")).toBeTruthy();
    expect(screen.queryByText("new docket")).toBeNull();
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
      { name: "web", plugins: [] },
      { name: "ops", plugins: [] },
    ];
    render(<App />);
    expect(await screen.findByText("docket page ops")).toBeTruthy();
    expect(screen.getByText("current:ops")).toBeTruthy();
  });

  it("a docket has its own page, Claude session and shell, and can be reached again from an item", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open docket web"));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    expect(screen.getByText("Claude · web")).toBeTruthy();
    expect(await screen.findByText("term:agent")).toBeTruthy();
    expect(screen.getByText("current:web")).toBeTruthy();
    const docketShell = () => screen.getByText("term:docket-shell").closest("section") as HTMLElement;
    await waitFor(() => expect(docketShell().hidden).toBe(false));

    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(screen.queryByText("Claude · web")).toBeNull();
    expect(docketShell().hidden).toBe(true);

    fireEvent.click(screen.getByText("Open docket web"));
    expect(await screen.findByText("Claude · web")).toBeTruthy();
    await waitFor(() => expect(docketShell().hidden).toBe(false));
    expect(shell().hidden).toBe(true);
  });

  it("keeps the docket's session on its source pages", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open source gh"));
    expect(await screen.findByText("Claude · web")).toBeTruthy();
    expect(await screen.findByText("source page")).toBeTruthy();
  });

  it("remembers the current docket, and falls back to the first when it's gone", async () => {
    localStorage.setItem("docket.docket", "web");
    const { unmount } = render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    unmount();
    dockets = [{ name: "ops", plugins: [] }];
    render(<App />);
    expect(await screen.findByText("docket page ops")).toBeTruthy();
    expect(screen.getByText("current:ops")).toBeTruthy();
  });
});

describe("tabs and history", () => {
  it("opens a docket's sources as tabs next to its Overview, and walks back and forward across contexts", async () => {
    render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByText("Open source gh"));
    expect(await screen.findByText("tab:Source · gh")).toBeTruthy();
    expect(screen.getByText("source page")).toBeTruthy();

    fireEvent.click(screen.getByText("tab:Overview"));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("source page")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("docket page web")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    await screen.findByText("term:shell");
    expect(screen.getByTestId("active").textContent).toBe("item");
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps each docket's tabs to itself", async () => {
    dockets = [
      { name: "web", plugins: [] },
      { name: "ops", plugins: [] },
    ];
    render(<App />);
    fireEvent.click(await screen.findByText("Open docket web"));
    fireEvent.click(await screen.findByText("Open source gh"));
    expect(await screen.findByText("tab:Source · gh")).toBeTruthy();
    fireEvent.click(screen.getByText("Open docket ops"));
    await screen.findByText("docket page ops");
    expect(screen.queryByText("tab:Source · gh")).toBeNull();
    fireEvent.click(screen.getByText("Open docket web"));
    expect(await screen.findByText("tab:Source · gh")).toBeTruthy();
  });

  it("goes back with ⌘[", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open source gh"));
    await screen.findByText("source page");
    fireEvent.keyDown(window, { key: "[", metaKey: true });
    await waitFor(() => expect(screen.queryByText("source page")).toBeNull());
    expect(screen.getByText("docket page web")).toBeTruthy();
  });
});

describe("item chat panel", () => {
  const building = { stage: "build", planLockedAt: 1, plan: "# P", artifact: "# A", docs: {}, threads: [] };
  const openItem = async () => {
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("item tab");
  };
  const chatPanel = () => document.querySelector("section.chat") as HTMLElement | null;

  it("starts collapsed on an item, though the docket's panel stays open", async () => {
    dockets = [];
    render(<App />);
    await screen.findByText(/Pick a docket to manage it/);
    await openItem();
    expect(chatPanel()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Claude" }));
    expect(chatPanel()).not.toBeNull();
  });

  it("follows the step: docket, planning, then build session, keeping each chat running", async () => {
    flow = building;
    alive = ["plan", "build"];
    localStorage.setItem("docket.itemChat", "1");
    render(<App />);
    await openItem();
    expect(await screen.findByText(/isn't in a docket/)).toBeTruthy();

    fireEvent.click(screen.getByText("step plan"));
    expect(await screen.findByText("Planning · Item A")).toBeTruthy();
    expect(await screen.findByText("term:chat:plan")).toBeTruthy();

    fireEvent.click(screen.getByText("step artifact"));
    expect(await screen.findByText("Build · Item A")).toBeTruthy();
    expect(await screen.findByText("term:chat:build")).toBeTruthy();
    // The planning chat is hidden, not closed.
    expect((screen.getByText("term:chat:plan").closest(".chat-pane") as HTMLElement).hidden).toBe(true);

    fireEvent.click(screen.getByText("step plan"));
    await waitFor(() => expect((screen.getByText("term:chat:plan").closest(".chat-pane") as HTMLElement).hidden).toBe(false));
    expect(termMounts.filter((t) => t === "term:chat:plan")).toHaveLength(1);
  });

  it("offers to start a step's session that isn't running", async () => {
    flow = { ...building, stage: "plan", artifact: null };
    localStorage.setItem("docket.itemChat", "1");
    render(<App />);
    await openItem();
    fireEvent.click(screen.getByText("step plan"));
    expect(await screen.findByRole("button", { name: "Start planning session" })).toBeTruthy();
    // The Artifact isn't reached yet: that step falls back to the item.
    fireEvent.click(screen.getByText("step artifact"));
    expect(await screen.findByText(/isn't in a docket/)).toBeTruthy();
  });

  it("shows the docket's session on the item step", async () => {
    item.docket = { name: "web", cwd: "/d", dirs: [] };
    localStorage.setItem("docket.itemChat", "1");
    render(<App />);
    await openItem();
    expect(await screen.findByText("Docket · web")).toBeTruthy();
  });
});
