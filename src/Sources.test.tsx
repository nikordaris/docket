// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  listSources: vi.fn(),
  listPlugins: vi.fn(),
  listDockets: vi.fn(async () => [{ name: "docket", title: "My docket" }]),
  listWorkspaces: vi.fn(async () => []),
  createSource: vi.fn(async () => "my-prs"),
  renameSource: vi.fn(async () => {}),
  setSourceWorkspace: vi.fn(async () => {}),
  updateSourceConfig: vi.fn(async () => {}),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./lib/ask", () => ({ ask: vi.fn() }));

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

  const github = { id: "github", name: "GitHub", enabled: true, config: [] };

  it("takes any name, and opens the source by the id made from it", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([github]);
    const onOpen = vi.fn();
    render(<SourcePage docket="docket" name={null} onOpen={onOpen} onDocket={vi.fn()} onGone={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "New source in My docket", level: 2 })).toBeTruthy();
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "  " } });
    expect((screen.getByText("Create") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(name, { target: { value: "My PRs " } });
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith({ kind: "source", docket: "docket", name: "my-prs" }));
    expect(api.createSource).toHaveBeenCalledWith("docket", "My PRs", "github", {}, null);
  });

  it("shows what you call it and its workspace, and renames it", async () => {
    api.listSources.mockResolvedValue([source("my-prs", { title: "My PRs", workspace: "web", workspaceTitle: "Web app" })]);
    api.listPlugins.mockResolvedValue([github]);
    render(<SourcePage docket="docket" name="my-prs" onOpen={vi.fn()} onDocket={vi.fn()} onGone={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "My PRs" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Web app" })).toBeTruthy();
    await waitFor(() => expect((screen.getByText("Edit") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Reviews" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.renameSource).toHaveBeenCalledWith("docket", "my-prs", "Reviews"));
    expect(api.setSourceWorkspace).not.toHaveBeenCalled();
  });

  it("points to Settings when no source plugin is enabled", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([{ id: "github", name: "GitHub", enabled: false, config: [] }]);
    render(<SourcePage docket="docket" name={null} onOpen={vi.fn()} onDocket={vi.fn()} onGone={vi.fn()} />);
    expect((await screen.findByText(/No source plugin is enabled/)).textContent).toContain("Settings");
  });
});
