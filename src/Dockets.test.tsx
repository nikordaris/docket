// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const docket = {
  name: "web",
  title: "The Web",
  workspace: "code",
  plugin: "github",
  config: { repo: "acme/web" },
  paused: false,
  pluginReady: true,
  intervalSeconds: 300,
  status: { lastSync: null, lastError: null, lastReport: null },
};
const github = { id: "github", name: "GitHub", enabled: true, config: [{ key: "repo", label: "Repo", type: "text", options: [], multiple: false, default: null, required: true }] };
const api = vi.hoisted(() => ({
  listDockets: vi.fn(),
  listPlugins: vi.fn(),
  listWorkspaces: vi.fn(async () => [{ name: "code", title: "Web app" }]),
  listItems: vi.fn(),
  createDocket: vi.fn(async () => "my-reviews"),
  updateDocket: vi.fn(async () => {}),
  setDocketPaused: vi.fn(async () => {}),
  syncNow: vi.fn(async () => {}),
  deleteDocket: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => vi.fn(async (_msg: string, _ok: string) => true));
vi.mock("./lib/api", () => ({ api, isActive: () => true, STATUSES: [], STATUS_LABEL: {} }));
vi.mock("./lib/ask", () => ({ ask }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { DocketPage, DocketsTable, NewDocketPage } from "./Dockets";

beforeEach(() => {
  api.listDockets.mockResolvedValue([docket]);
  api.listPlugins.mockResolvedValue([github]);
  api.listItems.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("NewDocketPage", () => {
  it("takes any name, and opens the docket by the id made from it", async () => {
    const onCreated = vi.fn();
    render(<NewDocketPage workspace="code" onCreated={onCreated} onCancel={() => {}} />);
    expect(await screen.findByRole("heading", { name: "New docket in Web app" })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText("Repo"), { target: { value: "acme/web" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
    const create = screen.getByText("Create") as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My Reviews " } });
    fireEvent.click(create);
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("my-reviews"));
    expect(api.createDocket).toHaveBeenCalledWith("code", "My Reviews", "github", { repo: "acme/web" });
  });

  it("points to Settings when no plugin is enabled", async () => {
    api.listPlugins.mockResolvedValue([{ ...github, enabled: false }]);
    render(<NewDocketPage workspace="code" onCreated={() => {}} onCancel={() => {}} />);
    expect((await screen.findByText(/No plugin is enabled/)).textContent).toContain("Settings");
  });
});

describe("DocketPage", () => {
  const show = async (o: object = {}) => {
    api.listDockets.mockResolvedValue([{ ...docket, ...o }]);
    const onOpen = vi.fn();
    const onGone = vi.fn();
    render(<DocketPage name="web" items={[]} onOpen={onOpen} onGone={onGone} />);
    await screen.findByRole("heading", { name: "The Web" });
    await screen.findByText("GitHub · every 5 min");
    return { onOpen, onGone };
  };

  it("shows its settings and workspace, and opens the workspace", async () => {
    const { onOpen } = await show();
    expect(screen.getByText("acme/web")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Web app" }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "workspace", name: "code" });
  });

  it.each([
    ["Name", "Storefront", ["web", "Storefront", {}]],
    ["Repo", "acme/shop", ["web", null, { repo: "acme/shop" }]],
  ])("changes only the %s", async (label, value, call) => {
    await show();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(api.updateDocket).toHaveBeenCalledWith(...call));
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("syncs and pauses; a paused one only resumes", async () => {
    await show();
    fireEvent.click(screen.getByText("Sync now"));
    await waitFor(() => expect(api.syncNow).toHaveBeenCalledWith("web"));
    fireEvent.click(screen.getByText("Pause"));
    await waitFor(() => expect(api.setDocketPaused).toHaveBeenCalledWith("web", true));
    cleanup();
    await show({ paused: true });
    expect(screen.queryByText("Sync now")).toBeNull();
    fireEvent.click(screen.getByText("Resume"));
    await waitFor(() => expect(api.setDocketPaused).toHaveBeenLastCalledWith("web", false));
  });

  it("says what deleting it takes along, and shows a refusal", async () => {
    api.listItems.mockResolvedValue([{ docket: { name: "web" } }, { docket: { name: "web" } }, { docket: { name: "ops" } }]);
    const { onGone } = await show();
    ask.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() => expect(ask.mock.calls[0][0]).toContain("deletes its 2 items"));
    expect(api.deleteDocket).not.toHaveBeenCalled();
    api.deleteDocket.mockRejectedValueOnce("item A has a session: end it first");
    fireEvent.click(screen.getByText("Delete"));
    expect(await screen.findByText("item A has a session: end it first")).toBeTruthy();
    expect(onGone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() => expect(onGone).toHaveBeenCalled());
  });

  it("says when it's gone", async () => {
    api.listDockets.mockResolvedValue([]);
    render(<DocketPage name="web" items={[]} onOpen={() => {}} onGone={() => {}} />);
    expect(await screen.findByText("This docket no longer exists.")).toBeTruthy();
  });
});

it("DocketsTable shows a failed sync, and a plugin that's off", async () => {
  api.listDockets.mockResolvedValue([
    { ...docket, status: { ...docket.status, lastError: "HTTP 502" } },
    { ...docket, name: "off", title: "Off", pluginReady: false },
  ]);
  render(<DocketsTable workspace="code" onOpen={() => {}} />);
  const row = async (name: string) => within((await screen.findByRole("button", { name })).closest("tr")!);
  expect((await row("The Web")).getByText("HTTP 502")).toBeTruthy();
  expect((await row("Off")).getByText("Plugin off")).toBeTruthy();
  expect((await row("Off")).queryByText("Sync now")).toBeNull();
});
