// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  openOrchestrator: vi.fn(),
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
vi.mock("./Workspaces", () => ({ WorkspacesSection: () => null }));
vi.mock("./Setup", () => ({ ToolsSection: () => null }));

import { AgentChat, SettingsPage, useAgentSession } from "./Settings";

/** A Docket-owned session in the panel, as App shows the orchestrator. */
function Panel({ active }: { active: boolean }) {
  const s = useAgentSession(active, api.openOrchestrator);
  return active ? <AgentChat session={s.session} onRetry={s.open} onExit={s.ended} /> : null;
}

describe("a Docket-owned session", () => {
  beforeEach(() => {
    api.openOrchestrator.mockReset();
    api.listPlugins.mockClear();
  });
  afterEach(cleanup);

  it("starts the session once per mount", async () => {
    api.openOrchestrator.mockResolvedValue("dk-orchestrator");
    render(
      <StrictMode>
        <Panel active />
      </StrictMode>,
    );
    await screen.findByText("term:dk-orchestrator (typing)");
    expect(api.openOrchestrator).toHaveBeenCalledTimes(1);
  });

  it("starts again on request after the session ends", async () => {
    api.openOrchestrator.mockResolvedValue("dk-orchestrator");
    render(<Panel active />);
    fireEvent.click(await screen.findByText("exit"));
    fireEvent.click(await screen.findByText("Start again"));
    await screen.findByText(/term:dk-orchestrator/);
    expect(api.openOrchestrator).toHaveBeenCalledTimes(2);
  });

  it("does not start while hidden", async () => {
    render(<Panel active={false} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(api.openOrchestrator).not.toHaveBeenCalled();
  });

  it("shows the error and retries", async () => {
    api.openOrchestrator.mockRejectedValueOnce("herdr not found").mockResolvedValue("dk-orchestrator");
    render(<Panel active />);
    await screen.findByText("herdr not found");
    fireEvent.click(screen.getByText("Try again"));
    await screen.findByText(/term:dk-orchestrator/);
    expect(api.openOrchestrator).toHaveBeenCalledTimes(2);
  });

  it("starts a new session the next time it is shown after the session ends", async () => {
    api.openOrchestrator.mockResolvedValue("dk-orchestrator");
    const { rerender } = render(<Panel active />);
    fireEvent.click(await screen.findByText("exit"));
    await screen.findByText(/The session ended/);
    expect(api.openOrchestrator).toHaveBeenCalledTimes(1);
    rerender(<Panel active={false} />);
    rerender(<Panel active />);
    await screen.findByText(/term:dk-orchestrator/);
    expect(api.openOrchestrator).toHaveBeenCalledTimes(2);
  });
});

describe("Settings", () => {
  afterEach(cleanup);

  it("lists both plugin kinds", async () => {
    render(<SettingsPage onOpen={() => {}} />);
    expect(screen.getByText("Source plugins")).toBeTruthy();
    expect(screen.getByText("Workspace plugins")).toBeTruthy();
    await waitFor(() => {
      expect(api.listPlugins).toHaveBeenCalledWith("source");
      expect(api.listPlugins).toHaveBeenCalledWith("workspace");
    });
  });
});
