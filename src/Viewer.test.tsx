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
const tabs = [
  { id: "docket:web", label: "web", render: () => <p>overview body</p> },
  { id: "workspace:app", label: "Workspace · app", render: () => <p>workspace body</p> },
];
const files = { loadRoots: async () => [{ label: "Docket", path: "/dk" }], rootsKey: "web", guardDataDir: false, bound: true };

function view(active: string, ctx = "docket:web", onActivate = vi.fn(), onClose = vi.fn(), onFileGone = vi.fn()) {
  render(
    <Viewer tabs={tabs} ctx={ctx} files={files} active={active} onActivate={onActivate} onClose={onClose} onFileGone={onFileGone} showFiles={false} nav={nav} onSelect={() => {}} />,
  );
  return { onActivate, onClose, onFileGone };
}

describe("Viewer", () => {
  it("shows the active tab in one strip where every tab closes", () => {
    const { onActivate, onClose } = view("workspace:app", "workspace:app");
    expect(screen.getByText("workspace body")).toBeTruthy();
    fireEvent.click(screen.getByText("web"));
    expect(onActivate).toHaveBeenCalledWith("docket:web", "docket:web");
    fireEvent.click(screen.getByRole("button", { name: "Close Workspace · app" }));
    expect(onClose).toHaveBeenCalledWith("workspace:app");
    expect(screen.getByRole("button", { name: "Close web" })).toBeTruthy();
  });

  it("opens a file in the active context when its path is the active tab (e.g. from history)", async () => {
    view("/dk/dockets/web/docket.json");
    expect(await screen.findByText("editor:dockets/web/docket.json")).toBeTruthy();
    fireEvent.click(screen.getByText("dockets/web/docket.json"));
    expect(screen.getByRole("button", { name: "Close dockets/web/docket.json" })).toBeTruthy();
  });

  it("gives up on a file that's gone or outside the context's folders", async () => {
    const b = view("/dk/gone.ts").onFileGone;
    await waitFor(() => expect(b).toHaveBeenCalledWith("docket:web"));
    cleanup();
    const c = view("/elsewhere/x.ts").onFileGone;
    await waitFor(() => expect(c).toHaveBeenCalledWith("docket:web"));
  });

  it("says so when nothing is open", () => {
    render(<Viewer tabs={[]} ctx={null} files={null} active="" onActivate={vi.fn()} onClose={vi.fn()} onFileGone={vi.fn()} showFiles={false} nav={nav} onSelect={() => {}} />);
    expect(screen.getByText(/Nothing open/)).toBeTruthy();
  });

  it("has back and forward buttons wired to the history", () => {
    view("docket:web");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(nav.back).toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
