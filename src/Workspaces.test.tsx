// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const code = {
  name: "code",
  folder: "/work/code",
  agents: { build: "build" },
  worktrees: true,
  problem: null,
  dir: "/dk/workspaces/code",
  openItems: [] as string[],
};
const docket = { name: "prs", title: "My PRs", workspace: "code", plugin: "github", config: {}, paused: false, pluginReady: true, intervalSeconds: null, status: { lastSync: null, lastError: null, lastReport: null } };
const api = vi.hoisted(() => ({
  listWorkspaces: vi.fn(),
  listDockets: vi.fn(),
  listPlugins: vi.fn(async () => []),
  listAgents: vi.fn(),
  setWorkspaceAgent: vi.fn(async () => {}),
  configFile: vi.fn(async (_o: string, n: string, p: string) => `/dk/workspaces/${n}/${p}`),
  createWorkspace: vi.fn(async () => "web"),
  renameWorkspace: vi.fn(async () => {}),
  setWorkspaceFolder: vi.fn(async () => {}),
  removeWorkspace: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => vi.fn(async () => true));
const pickFolder = vi.hoisted(() => vi.fn(async (): Promise<string | null> => "/work/web-app"));
vi.mock("./lib/api", () => ({ api, STATUSES: [], STATUS_LABEL: {} }));
vi.mock("./lib/ask", () => ({ ask, pickFolder }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { NewWorkspacePage, WorkspacePage, WorkspacesSection } from "./Workspaces";

const onFile = vi.fn();
const agent = (name: string) => ({ name, description: "", model: null, dir: "", builtin: true, usedBy: [], error: null });
beforeEach(() => {
  api.listAgents.mockResolvedValue([agent("build"), agent("careful")]);
  api.listDockets.mockResolvedValue([]);
  api.listWorkspaces.mockResolvedValue([code]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("WorkspacePage", () => {
  const edit = async (label: string, value: string) => {
    render(<WorkspacePage name="code" onOpen={() => {}} onFile={onFile} onGone={() => {}} />);
    fireEvent.click(await screen.findByText("Edit"));
    await screen.findByRole("option", { name: "careful" });
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByText("Save"));
  };

  it.each([
    ["Folder", "/work/other", api.setWorkspaceFolder],
    ["Name", "Web app", api.renameWorkspace],
    ["Agent", "careful", api.setWorkspaceAgent],
  ])("changes only the %s", async (label, value, call) => {
    await edit(label, value);
    await waitFor(() => expect(call).toHaveBeenCalledWith("code", value));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
    for (const other of [api.setWorkspaceFolder, api.renameWorkspace, api.setWorkspaceAgent]) if (other !== call) expect(other).not.toHaveBeenCalled();
  });

  it("shows why a new folder was refused, and keeps the form", async () => {
    api.setWorkspaceFolder.mockRejectedValueOnce("code is in use by item A fix");
    await edit("Folder", "/work/other");
    expect(await screen.findByText("code is in use by item A fix")).toBeTruthy();
    expect(screen.getByText("Save")).toBeTruthy();
  });

  it("says how items share its folder, or what's wrong with it", async () => {
    const show = async (o: object) => {
      cleanup();
      api.listWorkspaces.mockResolvedValue([{ ...code, ...o }]);
      render(<WorkspacePage name="code" onOpen={() => {}} onFile={onFile} onGone={() => {}} />);
      await screen.findByText("/work/code");
    };
    await show({});
    expect(screen.getByText(/each item gets its own worktree/)).toBeTruthy();
    await show({ worktrees: false });
    expect(screen.getByText(/two open at once share its files/)).toBeTruthy();
    expect(screen.queryByText(/share it now/)).toBeNull();
    await show({ worktrees: false, openItems: ["Item A", "Item B"] });
    expect(screen.getByText("2 open items share it now: Item A, Item B.")).toBeTruthy();
    await show({ openItems: ["Item A", "Item B"] });
    expect(screen.queryByText(/share it now/), "each has a worktree").toBeNull();
    await show({ worktrees: false, problem: "there is no folder /work/code" });
    expect(screen.getByText("there is no folder /work/code")).toBeTruthy();
    expect(screen.queryByText(/share its files/)).toBeNull();
  });

  it("opens the skill an event sends", async () => {
    render(<WorkspacePage name="code" onOpen={() => {}} onFile={onFile} onGone={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "You accept the work" }));
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/workspaces/code/skills/on-work-accepted/SKILL.md"));
  });

  it("lists its own dockets, and adds one to it", async () => {
    api.listDockets.mockResolvedValue([docket, { ...docket, name: "other", title: "Elsewhere", workspace: "ops" }]);
    const onOpen = vi.fn();
    render(<WorkspacePage name="code" onOpen={onOpen} onFile={onFile} onGone={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "My PRs" }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "docket", name: "prs" });
    expect(screen.queryByText("Elsewhere")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add docket" }));
    expect(onOpen).toHaveBeenLastCalledWith({ kind: "new-docket", workspace: "code" });
  });

  it("says when the workspace is gone", async () => {
    api.listWorkspaces.mockResolvedValue([]);
    render(<WorkspacePage name="code" onOpen={() => {}} onFile={onFile} onGone={() => {}} />);
    expect(await screen.findByText("This workspace no longer exists.")).toBeTruthy();
  });
});

describe("NewWorkspacePage", () => {
  const onCreated = vi.fn();
  const show = () => render(<NewWorkspacePage onCreated={onCreated} onCancel={() => {}} />);

  it("adds a workspace", async () => {
    show();
    fireEvent.change(screen.getByPlaceholderText("e.g. Web app"), { target: { value: "Web app" } });
    fireEvent.change(screen.getByLabelText("Folder"), { target: { value: "/work/web" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.createWorkspace).toHaveBeenCalledWith("Web app", "/work/web"));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("web"));
    expect(api.setWorkspaceAgent, "a new one has Docket's agent").not.toHaveBeenCalled();
  });

  it("calls one what its picked folder is, unless you named it", async () => {
    show();
    const name = () => (screen.getByLabelText("Name") as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: "Choose…" }));
    await waitFor(() => expect(name()).toBe("web-app"));
    pickFolder.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Choose…" }));
    await waitFor(() => expect(pickFolder).toHaveBeenLastCalledWith("/work/web-app"));
    expect((screen.getByLabelText("Folder") as HTMLInputElement).value, "cancelled").toBe("/work/web-app");
    pickFolder.mockResolvedValueOnce("/work/other");
    fireEvent.click(screen.getByRole("button", { name: "Choose…" }));
    await waitFor(() => expect((screen.getByLabelText("Folder") as HTMLInputElement).value).toBe("/work/other"));
    expect(name()).toBe("web-app");
    await screen.findByRole("option", { name: "careful" });
    fireEvent.change(screen.getByLabelText("Agent"), { target: { value: "careful" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.setWorkspaceAgent).toHaveBeenCalledWith("web", "careful"));
  });

  it("shows a failed add, and keeps the form", async () => {
    api.createWorkspace.mockRejectedValueOnce("a workspace named web already exists");
    show();
    fireEvent.change(screen.getByPlaceholderText("e.g. Web app"), { target: { value: "Web app" } });
    fireEvent.change(screen.getByLabelText("Folder"), { target: { value: "/work/web" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("a workspace named web already exists")).toBeTruthy();
    expect((screen.getByLabelText("Folder") as HTMLInputElement).value).toBe("/work/web");
    expect(onCreated).not.toHaveBeenCalled();
  });
});

describe("WorkspacesSection", () => {
  it("shows each one's dockets, and opens the form to add one", async () => {
    api.listDockets.mockResolvedValue([docket]);
    const onOpen = vi.fn();
    render(<WorkspacesSection onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole("button", { name: "My PRs" }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "docket", name: "prs" });
    fireEvent.click(screen.getByRole("button", { name: "Add workspace" }));
    expect(onOpen).toHaveBeenLastCalledWith({ kind: "new-workspace" });
  });

  it("removes one after asking, but not one with dockets", async () => {
    render(<WorkspacesSection onOpen={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removeWorkspace).toHaveBeenCalledWith("code"));
    cleanup();
    vi.clearAllMocks();
    api.listDockets.mockResolvedValue([docket]);
    render(<WorkspacesSection onOpen={() => {}} />);
    await screen.findByText("My PRs");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/code is in use by docket My PRs/)).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
    expect(api.removeWorkspace).not.toHaveBeenCalled();
  });
});
