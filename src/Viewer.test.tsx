// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const loadTab = vi.fn(async (path: string, label: string) => ({
  path,
  label,
  content: "x",
  saved: "x",
  readOnly: false,
  diskChanged: null,
  problem: path.endsWith("gone.ts") ? "missing" : null,
}));
vi.mock("./lib/fsio", () => ({ loadTab: (p: string, l: string) => loadTab(p, l), readText: vi.fn(), saveText: vi.fn() }));
vi.mock("./Explorer", () => ({ Explorer: () => null }));
vi.mock("./FileEditor", () => ({ FileEditor: ({ tab }: { tab: { label: string } }) => <div>editor:{tab.label}</div> }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

import { Viewer } from "./Viewer";

afterEach(() => {
  cleanup();
  localStorage.clear();
  loadTab.mockClear();
});

const nav = { canBack: true, canForward: false, back: vi.fn(), forward: vi.fn() };
const fixed = [
  { id: "overview", label: "Overview", render: () => <p>overview body</p> },
  { id: "source:gh", label: "Source · gh", closable: true, render: () => <p>gh body</p> },
];

function view(active: string, onActivate = vi.fn(), onCloseFixed = vi.fn()) {
  render(
    <Viewer
      ctx="docket"
      fixed={fixed}
      defaultTab="overview"
      active={active}
      onActivate={onActivate}
      onCloseFixed={onCloseFixed}
      loadRoots={async () => [{ label: "Docket", path: "/dk" }]}
      rootsKey="docket"
      guardDataDir={false}
      bound
      showFiles={false}
      nav={nav}
      onSelect={() => {}}
    />,
  );
  return { onActivate, onCloseFixed };
}

describe("Viewer", () => {
  it("shows the active fixed tab, and closes closable ones", () => {
    const { onActivate, onCloseFixed } = view("source:gh");
    expect(screen.getByText("gh body")).toBeTruthy();
    fireEvent.click(screen.getByText("Overview"));
    expect(onActivate).toHaveBeenCalledWith("overview");
    fireEvent.click(screen.getByRole("button", { name: "Close Source · gh" }));
    expect(onCloseFixed).toHaveBeenCalledWith("source:gh");
    expect(screen.queryByRole("button", { name: "Close Overview" })).toBeNull();
  });

  it("opens a file when its path is the active tab (e.g. from history)", async () => {
    view("/dk/sources/gh/source.json");
    expect(await screen.findByText("editor:sources/gh/source.json")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close sources/gh/source.json" })).toBeTruthy();
  });

  it("falls back to the default tab, in place, when the active one is gone", async () => {
    const a = view("source:deleted").onActivate;
    await waitFor(() => expect(a).toHaveBeenCalledWith("overview", true));
    cleanup();
    const b = view("/dk/gone.ts").onActivate;
    await waitFor(() => expect(b).toHaveBeenCalledWith("overview", true));
    cleanup();
    const c = view("/elsewhere/x.ts").onActivate;
    await waitFor(() => expect(c).toHaveBeenCalledWith("overview", true));
  });

  it("has back and forward buttons wired to the history", () => {
    view("overview");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(nav.back).toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
