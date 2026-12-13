// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PluginInfo } from "./lib/api";

const api = vi.hoisted(() => ({
  pluginFiles: vi.fn(async () => [{ name: "plugin.json", content: '{"id": "git"}' }]),
  enablePlugin: vi.fn(async () => {}),
  disablePlugin: vi.fn(async () => {}),
}));
vi.mock("./lib/api", () => ({ api }));

import { PluginsTable } from "./Plugins";

const git: PluginInfo = { id: "git", name: "Git repository", enabled: false, changed: false, env: [], config: [], intervalSeconds: null, manifestError: null };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PluginsTable: Review & enable", () => {
  it("brings the review into view, marks the row, and enables", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const onChange = vi.fn();
    render(<PluginsTable kind="workspace" plugins={[git]} enabling="It prepares worktrees." onChange={onChange} onError={() => {}} />);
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
    render(<PluginsTable kind="workspace" plugins={[git]} enabling="" onChange={() => {}} onError={onError} />);
    fireEvent.click(screen.getByRole("button", { name: "Review & enable" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("plugin.json is missing"));
  });
});
