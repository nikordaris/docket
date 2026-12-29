// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  openSettingsSession: vi.fn(),
  listPlugins: vi.fn(async () => []),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./Term", () => ({
  Term: ({ spec, onExit, watch }: { spec: { agent: string }; onExit?: () => void; watch?: boolean }) => (
    <div>
      term:{spec.agent}
      {watch ? " (watching)" : " (typing)"}
      <button onClick={onExit}>exit</button>
    </div>
  ),
}));
vi.mock("./Plugins", () => ({ PluginsTable: () => <table /> }));
vi.mock("./Setup", () => ({ ToolsSection: () => null }));

import { AgentChat, SettingsPage, useSettingsSession } from "./Settings";

/** What App does: the session hook, kept while Settings is hidden; the page, and the session in
 * the Claude panel. */
function Settings({ active }: { active: boolean }) {
  const s = useSettingsSession(active);
  return active ? (
    <>
      <SettingsPage />
      <AgentChat session={s.session} onRetry={s.open} onExit={s.ended} />
    </>
  ) : null;
}

describe("Settings", () => {
  beforeEach(() => {
    api.openSettingsSession.mockReset();
    api.listPlugins.mockClear();
  });
  afterEach(cleanup);

  it("starts the session once per mount", async () => {
    api.openSettingsSession.mockResolvedValue("dk-settings");
    render(
      <StrictMode>
        <Settings active />
      </StrictMode>,
    );
    await screen.findByText("term:dk-settings (typing)");
    expect(api.openSettingsSession).toHaveBeenCalledTimes(1);
  });

  it("starts again on request after the session ends", async () => {
    api.openSettingsSession.mockResolvedValue("dk-settings");
    render(<Settings active />);
    fireEvent.click(await screen.findByText("exit"));
    fireEvent.click(await screen.findByText("Start again"));
    await screen.findByText(/term:dk-settings/);
    expect(api.openSettingsSession).toHaveBeenCalledTimes(2);
  });

  it("does not start while hidden", async () => {
    render(<Settings active={false} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(api.openSettingsSession).not.toHaveBeenCalled();
  });

  it("shows the error and retries", async () => {
    api.openSettingsSession.mockRejectedValueOnce("herdr not found").mockResolvedValue("dk-settings");
    render(<Settings active />);
    await screen.findByText("herdr not found");
    fireEvent.click(screen.getByText("Try again"));
    await screen.findByText(/term:dk-settings/);
    expect(api.openSettingsSession).toHaveBeenCalledTimes(2);
  });

  it("starts a new session the next time it is shown after the session ends", async () => {
    api.openSettingsSession.mockResolvedValue("dk-settings");
    const { rerender } = render(<Settings active />);
    fireEvent.click(await screen.findByText("exit"));
    await screen.findByText(/The session ended/);
    expect(api.openSettingsSession).toHaveBeenCalledTimes(1);
    rerender(<Settings active={false} />);
    rerender(<Settings active />);
    await screen.findByText(/term:dk-settings/);
    expect(api.openSettingsSession).toHaveBeenCalledTimes(2);
  });

  it("lists both plugin kinds", async () => {
    api.openSettingsSession.mockResolvedValue("dk-settings");
    render(<Settings active />);
    expect(screen.getByText("Source plugins")).toBeTruthy();
    expect(screen.getByText("Workspace plugins")).toBeTruthy();
    await waitFor(() => {
      expect(api.listPlugins).toHaveBeenCalledWith("source");
      expect(api.listPlugins).toHaveBeenCalledWith("workspace");
    });
  });
});
