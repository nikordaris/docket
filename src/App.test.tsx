// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const item = { slug: "a", source: "s", id: "1", title: "Item A", updatedAt: "", tags: {}, userTags: {}, payload: null, status: "triage", sourceState: "open", session: null, docket: null };
let dockets = [{ name: "web", plugins: [] }];
vi.mock("./lib/api", () => ({
  api: new Proxy(
    {},
    {
      get: (_t, k) =>
        k === "listItems"
          ? async () => [item]
          : k === "listDockets"
            ? async () => dockets
            : k === "openDocketSession"
              ? async (name: string) => `dk-docket-${name}`
              : async () => (String(k).startsWith("list") || k === "readDocs" ? [] : null),
    },
  ),
  effectiveTags: () => ({}),
  isActive: () => true,
  STATUSES: [],
  STATUS_LABEL: {},
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./Term", () => ({ Term: ({ spec }: { spec: { kind: string } }) => <div>term:{spec.kind}</div> }));
vi.mock("./Viewer", () => ({
  // Tabs, history buttons and the active fixed tab's view; enough to drive navigation.
  Viewer: ({
    fixed,
    active,
    onActivate,
    nav,
  }: {
    fixed: { id: string; label: string; render: () => React.ReactNode }[];
    active: string;
    onActivate: (id: string) => void;
    nav: { back: () => void; forward: () => void; canBack: boolean; canForward: boolean };
  }) => (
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
  ),
  DocView: () => null,
}));
vi.mock("./Queue", () => ({
  ALL_DOCKETS: "",
  NO_DOCKET: "\u0000none",
  Queue: ({
    items,
    docket,
    onDocket,
    onSelect,
    onHome,
    children,
  }: {
    items: { slug: string; title: string }[];
    docket: string;
    onDocket: (d: string) => void;
    onSelect: (s: string) => void;
    onHome: () => void;
    children?: React.ReactNode;
  }) => (
    <ul>
      {children}
      <li onClick={onHome}>Docket home</li>
      <li onClick={() => onDocket("")}>All dockets</li>
      <li>current:{docket || "all"}</li>
      {items.map((i) => (
        <li key={i.slug} onClick={() => onSelect(i.slug)}>
          {i.title}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./Sidebar", () => ({
  Sidebar: ({ onOpen, onDocket }: { onOpen: (p: { kind: string; docket: string; name: string }) => void; onDocket: (d: string) => void }) => (
    <>
      <button onClick={() => onOpen({ kind: "source", docket: "web", name: "gh" })}>Open source gh</button>
      <button onClick={() => onDocket("web")}>Open docket web</button>
    </>
  ),
  sourceDot: () => "ok",
  docketDot: () => "ok",
}));
vi.mock("./Sources", () => ({ SourcePage: () => <div>source page</div> }));
vi.mock("./Dockets", () => ({ DocketPage: ({ name }: { name: string }) => <div>docket page {name}</div>, NewDocketPage: () => <div>new docket</div> }));
vi.mock("./Home", () => ({ AllDocketsPage: () => <div>all dockets page</div> }));

import App from "./App";

afterEach(() => {
  cleanup();
  localStorage.clear();
  dockets = [{ name: "web", plugins: [] }];
});

const shell = () => screen.getByText("term:shell").closest("section") as HTMLElement;
const grid = (c: HTMLElement) => (c.querySelector("main") as HTMLElement).style.gridTemplateAreas;

describe("terminal toggle", () => {
  it("hides the item's shell without closing it, and shows it again", async () => {
    const { container } = render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(shell().hidden).toBe(false);
    expect(grid(container)).toContain("shell");

    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(shell().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    expect(screen.getByText("term:shell")).toBeTruthy();

    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(shell().hidden).toBe(false));
  });

  it("shows a home shell when no item is open, and keeps it running while hidden", async () => {
    const { container } = render(<App />);
    await screen.findByText("term:home");
    const home = () => screen.getByText("term:home").closest("section") as HTMLElement;
    expect(home().hidden).toBe(false);
    expect(grid(container)).toContain("shell");
    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(home().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    fireEvent.click(screen.getByText("Terminal"));
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(home().hidden).toBe(true);
    expect(shell().hidden).toBe(false);
  });

  it("starts nothing while off, and the selection's shell when switched on", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("Terminal"));
    fireEvent.click(await screen.findByText("Item A"));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("term:shell")).toBeNull();
    fireEvent.click(screen.getByText("Terminal"));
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

describe("dockets", () => {
  it("starts on every docket at a glance, with no Claude session", async () => {
    render(<App />);
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(screen.getByText(/Pick a docket to manage it/)).toBeTruthy();
    expect(screen.queryByText("term:agent")).toBeNull();
    expect((screen.getByText("term:home").closest("section") as HTMLElement).hidden).toBe(false);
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

    fireEvent.click(screen.getByText("Docket home"));
    expect(await screen.findByText("Claude · web")).toBeTruthy();
    await waitFor(() => expect(docketShell().hidden).toBe(false));
    expect(shell().hidden).toBe(true);
  });

  it("keeps the docket's session on its source pages", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    fireEvent.click(screen.getByText("Open source gh"));
    expect(await screen.findByText("Claude · web")).toBeTruthy();
    expect(await screen.findByText("source page")).toBeTruthy();
  });

  it("remembers the current docket, and falls back to all when it's gone", async () => {
    localStorage.setItem("docket.docket", "web");
    const { unmount } = render(<App />);
    expect(await screen.findByText("docket page web")).toBeTruthy();
    unmount();
    dockets = [{ name: "ops", plugins: [] }];
    render(<App />);
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(screen.getByText("current:all")).toBeTruthy();
  });
});

describe("tabs and history", () => {
  it("opens a docket's sources as tabs next to its Overview, and walks back and forward across contexts", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open docket web"));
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
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("all dockets page")).toBeTruthy();
    expect(screen.getByText("current:all")).toBeTruthy();
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    await screen.findByText("term:shell");
    expect(screen.getByTestId("active").textContent).toBe("doc.md");
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps each docket's tabs to itself", async () => {
    dockets = [
      { name: "web", plugins: [] },
      { name: "ops", plugins: [] },
    ];
    render(<App />);
    fireEvent.click(await screen.findByText("Open source gh"));
    expect(await screen.findByText("tab:Source · gh")).toBeTruthy();
    fireEvent.click(screen.getByText("All dockets"));
    await screen.findByText("all dockets page");
    expect(screen.queryByText("tab:Source · gh")).toBeNull();
  });

  it("goes back with ⌘[", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Open source gh"));
    await screen.findByText("source page");
    fireEvent.keyDown(window, { key: "[", metaKey: true });
    await waitFor(() => expect(screen.queryByText("source page")).toBeNull());
    expect(screen.getByText("all dockets page")).toBeTruthy();
  });
});
