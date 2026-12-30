// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const source = { docket: "web", name: "prs", plugin: "github", config: {}, workspace: "code", paused: false, pluginReady: true, intervalSeconds: null, status: { lastSync: null, lastError: null, lastReport: null } };
const api = vi.hoisted(() => ({
  listDockets: vi.fn(async (): Promise<{ name: string; title?: string }[]> => [{ name: "web" }]),
  listPlugins: vi.fn(async () => []),
  listSources: vi.fn(),
  createDocket: vi.fn(async () => "my-reviews"),
  renameDocket: vi.fn(async () => {}),
}));
vi.mock("./lib/api", () => ({ api, isActive: () => true, STATUSES: [], STATUS_LABEL: {} }));
vi.mock("./lib/ask", () => ({ ask: vi.fn(async () => true) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { DocketPage, NewDocketPage } from "./Dockets";

afterEach(cleanup);

it("shows the workspace each source uses, and opens it", async () => {
  api.listSources.mockResolvedValue([source, { ...source, docket: "ops", name: "elsewhere", workspace: "other" }]);
  const onOpen = vi.fn();
  render(<DocketPage name="web" items={[]} onOpen={onOpen} onGone={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "code" }));
  expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: "code" });
  expect(screen.queryByText("elsewhere")).toBeNull();
});

it("takes any name for a new docket, and opens it by the id made from it", async () => {
  const onCreated = vi.fn();
  render(<NewDocketPage onCreated={onCreated} onCancel={() => {}} />);
  const create = screen.getByText("Create") as HTMLButtonElement;
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
  expect(create.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My Reviews " } });
  fireEvent.click(create);
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith("my-reviews"));
  expect(api.createDocket).toHaveBeenCalledWith("My Reviews");
});

it("shows what you call a docket, and renames it", async () => {
  api.listDockets.mockResolvedValue([{ name: "web", title: "The Web" }]);
  api.listSources.mockResolvedValue([]);
  render(<DocketPage name="web" items={[]} onOpen={() => {}} onGone={() => {}} />);
  expect(await screen.findByRole("heading", { name: "The Web" })).toBeTruthy();
  fireEvent.click(screen.getByText("Rename"));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Storefront" } });
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(api.renameDocket).toHaveBeenCalledWith("web", "Storefront"));
  await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
});
