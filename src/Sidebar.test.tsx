// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({
  listSources: vi.fn(),
  listWorkspaces: vi.fn(),
  listPlugins: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./lib/ask", () => ({ ask: vi.fn() }));

import { Sidebar } from "./Sidebar";
import { SourcePage } from "./Sources";

const status = (lastError: string | null = null) => ({ lastSync: null, lastError, lastReport: null });
const source = (name: string, extra = {}) => ({
  name,
  plugin: "github",
  config: {},
  paused: false,
  pluginReady: true,
  intervalSeconds: 300,
  status: status(),
  ...extra,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Sidebar", () => {
  const setup = () => {
    api.listSources.mockResolvedValue([source("gh"), source("broken", { status: status("boom") })]);
    api.listWorkspaces.mockResolvedValue([{ name: "docket", plugins: [{ name: "code", plugin: "git", config: {}, status: "creating", error: null }] }]);
    const onOpen = vi.fn();
    render(<Sidebar current={{ kind: "item" }} onOpen={onOpen} />);
    return onOpen;
  };

  it("lists sources and workspaces with status", async () => {
    setup();
    expect((await screen.findByTestId("dot-gh")).className).toContain("ok");
    expect(screen.getByTestId("dot-broken").className).toContain("err");
    expect((await screen.findByTestId("dot-docket")).className).toContain("busy");
  });

  it("+ opens the new pages", async () => {
    const onOpen = setup();
    fireEvent.click(screen.getByLabelText("New source"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "source", name: null });
    fireEvent.click(screen.getByLabelText("New workspace"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: null });
  });

  it("clicking an entry opens its page", async () => {
    const onOpen = setup();
    fireEvent.click(await screen.findByText("docket"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: "docket" });
  });
});

describe("SourcePage", () => {
  it("says so when the source was deleted", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([]);
    const onGone = vi.fn();
    render(<SourcePage name="gone" onOpen={vi.fn()} onGone={onGone} />);
    await screen.findByText("This source no longer exists.");
    fireEvent.click(screen.getByText("Back to queue"));
    expect(onGone).toHaveBeenCalled();
  });

  it("points to Settings when no source plugin is enabled", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([{ id: "github", name: "GitHub", enabled: false, config: [] }]);
    render(<SourcePage name={null} onOpen={vi.fn()} onGone={vi.fn()} />);
    expect((await screen.findByText(/No source plugin is enabled/)).textContent).toContain("Settings");
  });
});
