// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({
  listSources: vi.fn(),
  listDockets: vi.fn(),
  listPlugins: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./lib/ask", () => ({ ask: vi.fn() }));

import { Sidebar } from "./Sidebar";
import { SourcePage } from "./Sources";

const status = (lastError: string | null = null) => ({ lastSync: null, lastError, lastReport: null });
const source = (name: string, extra = {}) => ({
  docket: "docket",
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
    api.listSources.mockResolvedValue([source("gh"), source("broken", { status: status("boom") }), source("ops-gh", { docket: "ops" })]);
    api.listDockets.mockResolvedValue([
      { name: "docket", plugins: [{ name: "code", plugin: "git", config: {}, status: "creating", error: null }] },
      { name: "ops", plugins: [] },
    ]);
    const onOpen = vi.fn();
    const onDocket = vi.fn();
    render(<Sidebar current={{ kind: "item" }} docket={null} onDocket={onDocket} onOpen={onOpen} />);
    return Object.assign(onOpen, { onDocket });
  };

  it("lists dockets with their sources under them, with status", async () => {
    setup();
    expect((await screen.findByTestId("dot-docket/gh")).className).toContain("ok");
    expect(screen.getByTestId("dot-docket/broken").className).toContain("err");
    expect(screen.getByTestId("dot-docket").className).toContain("busy");
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent?.replace("+", ""));
    expect(rows).toEqual(["docket", "gh", "broken", "ops", "ops-gh"]);
  });

  it("+ opens the new pages; a new source goes in its docket", async () => {
    const onOpen = setup();
    fireEvent.click(await screen.findByLabelText("New source in ops"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "source", docket: "ops", name: null });
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("New docket"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "new-docket" });
  });

  it("clicking a docket makes it current; a source opens its page", async () => {
    const onOpen = setup();
    fireEvent.click(await screen.findByText("docket"));
    expect(onOpen.onDocket).toHaveBeenCalledWith("docket");
    fireEvent.click(screen.getByText("ops-gh"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "source", docket: "ops", name: "ops-gh" });
  });
});

describe("SourcePage", () => {
  it("says so when the source was deleted", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([]);
    const onGone = vi.fn();
    render(<SourcePage docket="docket" name="gone" onOpen={vi.fn()} onDocket={vi.fn()} onGone={onGone} />);
    await screen.findByText("This source no longer exists.");
    fireEvent.click(screen.getByText("Back to queue"));
    expect(onGone).toHaveBeenCalled();
  });

  it("only shows the source of its own docket", async () => {
    api.listSources.mockResolvedValue([source("gh", { docket: "ops" })]);
    api.listPlugins.mockResolvedValue([]);
    render(<SourcePage docket="docket" name="gh" onOpen={vi.fn()} onDocket={vi.fn()} onGone={vi.fn()} />);
    await screen.findByText("This source no longer exists.");
  });

  it("points to Settings when no source plugin is enabled", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([{ id: "github", name: "GitHub", enabled: false, config: [] }]);
    render(<SourcePage docket="docket" name={null} onOpen={vi.fn()} onDocket={vi.fn()} onGone={vi.fn()} />);
    expect((await screen.findByText(/No source plugin is enabled/)).textContent).toContain("Settings");
  });
});
