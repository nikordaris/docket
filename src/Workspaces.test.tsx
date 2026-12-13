// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const docket = {
  name: "web",
  plugins: [{ name: "code", plugin: "git", config: { repo: "o/n" }, status: "ready", error: null }],
};
const git = {
  id: "git",
  name: "Git repository",
  enabled: true,
  config: [{ key: "repo", label: "Repository", type: "text", placeholder: "", options: [], multiple: false, default: null, required: true }],
};
const api = vi.hoisted(() => ({
  listDockets: vi.fn(),
  listPlugins: vi.fn(),
  updateWorkspaceConfig: vi.fn(async () => {}),
  retryWorkspacePlugin: vi.fn(),
  removeWorkspacePlugin: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./lib/ask", () => ({ ask: vi.fn(async () => true) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { WorkspacePage } from "./Workspaces";

describe("WorkspacePage", () => {
  afterEach(cleanup);

  it("edits a workspace's settings", async () => {
    api.listDockets.mockResolvedValue([docket]);
    api.listPlugins.mockResolvedValue([git]);
    render(<WorkspacePage docket="web" name="code" onDocket={() => {}} onGone={() => {}} />);
    expect(await screen.findByText("Git repository")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    const input = screen.getByDisplayValue("o/n");
    fireEvent.change(input, { target: { value: "o/other" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.updateWorkspaceConfig).toHaveBeenCalledWith("web", "code", { repo: "o/other" }));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("says when the workspace is gone", async () => {
    api.listDockets.mockResolvedValue([{ ...docket, plugins: [] }]);
    api.listPlugins.mockResolvedValue([git]);
    render(<WorkspacePage docket="web" name="code" onDocket={() => {}} onGone={() => {}} />);
    expect(await screen.findByText("This workspace no longer exists.")).toBeTruthy();
  });
});
