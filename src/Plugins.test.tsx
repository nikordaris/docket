// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PluginInfo } from "./lib/api";

const api = vi.hoisted(() => ({
  pluginFiles: vi.fn(async () => [{ name: "plugin.json", content: '{"id": "git"}' }]),
  enablePlugin: vi.fn(async () => {}),
  disablePlugin: vi.fn(async () => {}),
  listPlugins: vi.fn(),
  createPlugin: vi.fn(async () => {}),
  removePlugin: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./lib/ask", () => ({ ask }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { PluginsSection, PluginsTable } from "./Plugins";

const git: PluginInfo = { id: "git", name: "Git repository", enabled: false, changed: false, env: [], config: [], intervalSeconds: null, manifestError: null, dir: "/dk/workspace-plugins/git", bundled: true, usedBy: [] };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PluginsTable: Review & enable", () => {
  it("brings the review into view, marks the row, and enables", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const onChange = vi.fn();
    render(<PluginsTable kind="workspace" plugins={[git]} enabling="It prepares worktrees." onChange={onChange} onFile={() => {}} onError={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Review & enable" }));
    expect(await screen.findByText("Review Git repository")).toBeTruthy();
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "start" }));
    expect(screen.getByText("Reviewing below")).toBeTruthy();
    expect(screen.getByText("Git repository").closest("tr")?.className).toBe("reviewing");
    fireEvent.click(screen.getByRole("button", { name: "Enable" }));
    await waitFor(() => expect(api.enablePlugin).toHaveBeenCalledWith("workspace", "git"));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.queryByText("Review Git repository")).toBeNull();
  });

  it("reports a plugin whose files can't be read", async () => {
    api.pluginFiles.mockRejectedValueOnce("plugin.json is missing");
    const onError = vi.fn();
    render(<PluginsTable kind="workspace" plugins={[git]} enabling="" onChange={() => {}} onFile={() => {}} onError={onError} />);
    fireEvent.click(screen.getByRole("button", { name: "Review & enable" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("plugin.json is missing"));
  });
});

describe("PluginsSection", () => {
  const linear: PluginInfo = { ...git, id: "linear", name: "Linear", dir: "/dk/source-plugins/linear", bundled: false };
  const show = (source: PluginInfo[]) => {
    Element.prototype.scrollIntoView = vi.fn();
    api.listPlugins.mockImplementation(async (kind: string) => (kind === "source" ? source : [git]));
    const onFile = vi.fn();
    render(<PluginsSection onFile={onFile} />);
    return onFile;
  };

  it("starts a plugin and opens its program", async () => {
    const onFile = show([]);
    await screen.findByText("Git repository");
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. linear"), { target: { value: "linear" } });
    api.listPlugins.mockImplementation(async (kind: string) => (kind === "source" ? [linear] : [git]));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.createPlugin).toHaveBeenCalledWith("source", "linear"));
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/source-plugins/linear/plugin.py"));
  });

  it("removes yours, but not one in use, and Docket's own has no Remove", async () => {
    show([linear]);
    await screen.findByText("Linear");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removePlugin).toHaveBeenCalledWith("source", "linear"));
    cleanup();
    vi.clearAllMocks();
    show([{ ...linear, usedBy: ["source web/issues"] }]);
    await screen.findByText("Linear");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/linear is in use by source web\/issues/)).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
    expect(api.removePlugin).not.toHaveBeenCalled();
  });
});
