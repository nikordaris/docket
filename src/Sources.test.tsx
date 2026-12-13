// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({
  listSources: vi.fn(),
  listPlugins: vi.fn(),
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

  it("points to Settings when no source plugin is enabled", async () => {
    api.listSources.mockResolvedValue([]);
    api.listPlugins.mockResolvedValue([{ id: "github", name: "GitHub", enabled: false, config: [] }]);
    render(<SourcePage docket="docket" name={null} onOpen={vi.fn()} onDocket={vi.fn()} onGone={vi.fn()} />);
    expect((await screen.findByText(/No source plugin is enabled/)).textContent).toContain("Settings");
  });
});
