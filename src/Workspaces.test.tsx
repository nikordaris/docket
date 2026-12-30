// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const code = {
  name: "code",
  plugin: "git",
  config: { repo: "o/n" },
  status: "ready",
  error: null,
  agents: { plan: "build", build: "build" },
  dir: "/dk/workspaces/code",
  usedBy: [] as string[],
};
const git = {
  id: "git",
  name: "Git repository",
  enabled: true,
  config: [{ key: "repo", label: "Repository", type: "text", placeholder: "", options: [], multiple: false, default: null, required: true }],
};
const api = vi.hoisted(() => ({
  listWorkspaces: vi.fn(),
  listPlugins: vi.fn(),
  listAgents: vi.fn(),
  setWorkspaceAgents: vi.fn(async () => {}),
  configFile: vi.fn(async (_o: string, n: string, p: string) => `/dk/workspaces/${n}/${p}`),
  createWorkspace: vi.fn(async () => "web"),
  renameWorkspace: vi.fn(async () => {}),
  updateWorkspaceConfig: vi.fn(async () => {}),
  retryWorkspace: vi.fn(),
  removeWorkspace: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./lib/ask", () => ({ ask }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { WorkspacePage, WorkspacePicker, WorkspacesSection } from "./Workspaces";

const onFile = vi.fn();
const agent = (name: string) => ({ name, description: "", model: null, dir: "", builtin: true, usedBy: [], error: null });
beforeEach(() => {
  api.listAgents.mockResolvedValue([agent("build"), agent("plan")]);
  Element.prototype.scrollIntoView = vi.fn();
  api.listWorkspaces.mockResolvedValue([code]);
  api.listPlugins.mockResolvedValue([git]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("WorkspacePage", () => {
  it("edits a workspace's settings", async () => {
    render(<WorkspacePage name="code" onFile={onFile} onGone={() => {}} />);
    expect(await screen.findByText("Git repository")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByDisplayValue("o/n"), { target: { value: "o/other" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.updateWorkspaceConfig).toHaveBeenCalledWith("code", { repo: "o/other" }));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("renames one without setting its checkout up again", async () => {
    api.listWorkspaces.mockResolvedValue([{ ...code, title: "The code" }]);
    render(<WorkspacePage name="code" onFile={onFile} onGone={() => {}} />);
    expect(await screen.findByRole("heading", { name: "The code" })).toBeTruthy();
    await waitFor(() => expect((screen.getByText("Edit") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Web app" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.renameWorkspace).toHaveBeenCalledWith("code", "Web app"));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
    expect(api.updateWorkspaceConfig).not.toHaveBeenCalled();
  });

  it("gives a stage to another agent, one Docket doesn't run yet included", async () => {
    api.listWorkspaces.mockResolvedValue([{ ...code, agents: { plan: "build", build: "build", review: "build" } }]);
    render(<WorkspacePage name="code" onFile={onFile} onGone={() => {}} />);
    await screen.findAllByRole("option", { name: "plan" });
    fireEvent.change(screen.getByLabelText("Review"), { target: { value: "plan" } });
    await waitFor(() => expect(api.setWorkspaceAgents).toHaveBeenCalledWith("code", { review: "plan" }));
  });

  it("opens the skill an event sends", async () => {
    render(<WorkspacePage name="code" onFile={onFile} onGone={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "You accept the work" }));
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/workspaces/code/skills/on-work-accepted/SKILL.md"));
  });

  it("says when the workspace is gone", async () => {
    api.listWorkspaces.mockResolvedValue([]);
    render(<WorkspacePage name="code" onFile={onFile} onGone={() => {}} />);
    expect(await screen.findByText("This workspace no longer exists.")).toBeTruthy();
  });
});

describe("WorkspacesSection", () => {
  it("adds a workspace", async () => {
    render(<WorkspacesSection onOpen={() => {}} />);
    await screen.findByText("code");
    fireEvent.click(screen.getByRole("button", { name: "Add workspace" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Web app"), { target: { value: "Web app" } });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "o/r" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.createWorkspace).toHaveBeenCalledWith("Web app", "git", { repo: "o/r" }));
  });

  it("shows a failed add, and keeps the form", async () => {
    api.createWorkspace.mockRejectedValueOnce("a workspace named web already exists");
    render(<WorkspacesSection onOpen={() => {}} />);
    await screen.findByText("code");
    fireEvent.click(screen.getByRole("button", { name: "Add workspace" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Web app"), { target: { value: "Web app" } });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "o/r" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("a workspace named web already exists")).toBeTruthy();
    expect(screen.getByText("New workspace")).toBeTruthy();
  });

  it("removes one after asking, but not one in use", async () => {
    render(<WorkspacesSection onOpen={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removeWorkspace).toHaveBeenCalledWith("code"));
    cleanup();
    vi.clearAllMocks();
    api.listWorkspaces.mockResolvedValue([{ ...code, usedBy: ["source web/prs"] }]);
    render(<WorkspacesSection onOpen={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/code is in use by source web\/prs/)).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
    expect(api.removeWorkspace).not.toHaveBeenCalled();
  });
});

it("WorkspacePicker offers every workspace, and none", async () => {
  const onChange = vi.fn();
  render(<WorkspacePicker value="code" onChange={onChange} />);
  await screen.findByRole("option", { name: "code" });
  fireEvent.change(screen.getByLabelText("Workspace"), { target: { value: "" } });
  expect(onChange).toHaveBeenCalledWith(null);
});
