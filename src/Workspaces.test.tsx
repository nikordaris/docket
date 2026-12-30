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
  createWorkspace: vi.fn(async () => {}),
  updateWorkspaceConfig: vi.fn(async () => {}),
  retryWorkspace: vi.fn(),
  removeWorkspace: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./lib/ask", () => ({ ask }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { WorkspacePage, WorkspacePicker, WorkspacesSection } from "./Workspaces";

beforeEach(() => {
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
    render(<WorkspacePage name="code" onGone={() => {}} />);
    expect(await screen.findByText("Git repository")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByDisplayValue("o/n"), { target: { value: "o/other" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.updateWorkspaceConfig).toHaveBeenCalledWith("code", { repo: "o/other" }));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("says when the workspace is gone", async () => {
    api.listWorkspaces.mockResolvedValue([]);
    render(<WorkspacePage name="code" onGone={() => {}} />);
    expect(await screen.findByText("This workspace no longer exists.")).toBeTruthy();
  });
});

describe("WorkspacesSection", () => {
  it("adds a workspace", async () => {
    render(<WorkspacesSection onOpen={() => {}} />);
    await screen.findByText("code");
    fireEvent.click(screen.getByRole("button", { name: "Add workspace" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. web, api"), { target: { value: "web" } });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "o/r" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.createWorkspace).toHaveBeenCalledWith("web", "git", { repo: "o/r" }));
  });

  it("shows a failed add, and keeps the form", async () => {
    api.createWorkspace.mockRejectedValueOnce("a workspace named web already exists");
    render(<WorkspacesSection onOpen={() => {}} />);
    await screen.findByText("code");
    fireEvent.click(screen.getByRole("button", { name: "Add workspace" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. web, api"), { target: { value: "web" } });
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
