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
  workspace: "docket",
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
    api.listSources.mockResolvedValue([source("gh"), source("broken", { status: status("boom") }), source("ops-gh", { workspace: "ops" })]);
    api.listWorkspaces.mockResolvedValue([
      { name: "docket", plugins: [{ name: "code", plugin: "git", config: {}, status: "creating", error: null }] },
      { name: "ops", plugins: [] },
    ]);
    const onOpen = vi.fn();
    render(<Sidebar current={{ kind: "item" }} onOpen={onOpen} />);
    return onOpen;
  };

  it("lists workspaces with their sources under them, with status", async () => {
    setup();
    expect((await screen.findByTestId("dot-docket/gh")).className).toContain("ok");
    expect(screen.getByTestId("dot-docket/broken").className).toContain("err");
    expect(screen.getByTestId("dot-docket").className).toContain("busy");
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent?.replace("+", ""));
    expect(rows).toEqual(["docket", "gh", "broken", "ops", "ops-gh"]);
  });

  it("+ opens the new pages; a new source goes in its workspace", async () => {
    const onOpen = setup();
    fireEvent.click(await screen.findByLabelText("New source in ops"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "source", workspace: "ops", name: null });
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("New workspace"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: null });
  });

  it("clicking an entry opens its page", async () => {
    const onOpen = setup();
    fireEvent.click(await screen.findByText("docket"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: "docket" });
    fireEvent.click(screen.getByText("ops-gh"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "source", workspace: "ops", name: "ops-gh" });
  });
});

describe("SourcePage", () => {
  it("says so when the source was deleted", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([]);
    const onGone = vi.fn();
    render(<SourcePage workspace="docket" name="gone" onOpen={vi.fn()} onGone={onGone} />);
    await screen.findByText("This source no longer exists.");
    fireEvent.click(screen.getByText("Back to queue"));
    expect(onGone).toHaveBeenCalled();
  });

  it("only shows the source of its own workspace", async () => {
    api.listSources.mockResolvedValue([source("gh", { workspace: "ops" })]);
    api.listPlugins.mockResolvedValue([]);
    render(<SourcePage workspace="docket" name="gh" onOpen={vi.fn()} onGone={vi.fn()} />);
    await screen.findByText("This source no longer exists.");
  });

  it("points to Settings when no source plugin is enabled", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([{ id: "github", name: "GitHub", enabled: false, config: [] }]);
    render(<SourcePage workspace="docket" name={null} onOpen={vi.fn()} onGone={vi.fn()} />);
    expect((await screen.findByText(/No source plugin is enabled/)).textContent).toContain("Settings");
  });
});
