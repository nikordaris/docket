// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const source = { docket: "web", name: "prs", plugin: "github", config: {}, workspace: "code", paused: false, pluginReady: true, intervalSeconds: null, status: { lastSync: null, lastError: null, lastReport: null } };
const api = vi.hoisted(() => ({
  listDockets: vi.fn(async () => [{ name: "web" }]),
  listPlugins: vi.fn(async () => []),
  listSources: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api, isActive: () => true, STATUSES: [], STATUS_LABEL: {} }));
vi.mock("./lib/ask", () => ({ ask: vi.fn(async () => true) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { DocketPage } from "./Dockets";

afterEach(cleanup);

it("shows the workspace each source uses, and opens it", async () => {
  api.listSources.mockResolvedValue([source, { ...source, docket: "ops", name: "elsewhere", workspace: "other" }]);
  const onOpen = vi.fn();
  render(<DocketPage name="web" items={[]} onOpen={onOpen} onGone={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "code" }));
  expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: "code" });
  expect(screen.queryByText("elsewhere")).toBeNull();
});
