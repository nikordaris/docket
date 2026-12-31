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
const github = { id: "github", name: "GitHub", enabled: true, config: [{ key: "repo", label: "Repo", type: "text", presets: [], options: [], multiple: false, default: null, required: true }] };
const api = vi.hoisted(() => ({
  listDockets: vi.fn(),
  listPlugins: vi.fn(),
  listWorkspaces: vi.fn(async () => [{ name: "code", title: "Web app" }]),
  listItems: vi.fn(),
  createDocket: vi.fn(async () => "my-reviews"),
  updateDocket: vi.fn(async () => {}),
  setDocketPaused: vi.fn(async () => {}),
  syncNow: vi.fn(async () => {}),
  previewSource: vi.fn(),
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

  it("tests the settings before creating, and drops the result when they change", async () => {
    const query = { key: "issueQuery", label: "Issue query", type: "text", placeholder: "", help: "Any GitHub search query.", presets: [], options: [], multiple: false, default: null, required: false };
    api.listPlugins.mockResolvedValue([{ ...github, config: [...github.config, query] }]);
    api.previewSource.mockResolvedValueOnce({ items: [{ id: "acme/web#7", title: "Crash on start", url: "https://x/7" }], total: 12 });
    render(<NewDocketPage workspace="code" onCreated={() => {}} onCancel={() => {}} />);
    const q = await screen.findByLabelText("Issue query (optional)");
    expect(document.getElementById(q.getAttribute("aria-describedby")!)?.textContent).toBe("Any GitHub search query.");
    const testButton = screen.getByRole("button", { name: "Test" }) as HTMLButtonElement;
    expect(testButton.disabled).toBe(true); // Repo is required
    fireEvent.change(screen.getByLabelText("Repo"), { target: { value: "acme/web" } });
    fireEvent.change(q, { target: { value: "label:bug" } });
    fireEvent.click(testButton);
    expect(await screen.findByRole("link", { name: "Crash on start" })).toBeTruthy();
    expect(screen.getByText("First 1 of 12 items")).toBeTruthy();
    expect(api.previewSource).toHaveBeenCalledWith("github", { repo: "acme/web", issueQuery: "label:bug" });
    expect(api.createDocket).not.toHaveBeenCalled();

    fireEvent.change(q, { target: { value: "label:crash" } });
    expect(screen.queryByText("Crash on start")).toBeNull();
    api.previewSource.mockRejectedValueOnce("query: The search query contains invalid syntax.");
    fireEvent.click(testButton);
    expect(await screen.findByText("query: The search query contains invalid syntax.")).toBeTruthy();
    api.previewSource.mockResolvedValueOnce({ items: [], total: 0 });
    fireEvent.click(testButton);
    expect(await screen.findByText("No items match.")).toBeTruthy();
  });

  it("picks a preset, and shows the query field only for Custom, which starts from its default", async () => {
    const presets = [
      { value: "is:issue assignee:@me", label: "My issues" },
      { value: "is:pr review-requested:@me", label: "Waiting for my review" },
    ];
    const customDefault = "(is:issue assignee:@me) OR (is:pr review-requested:@me)";
    const query = { key: "query", label: "Query", type: "text", placeholder: "", help: "Any query.", presets, customDefault, options: [], multiple: false, default: presets[0].value, required: true };
    api.listPlugins.mockResolvedValue([{ ...github, config: [...github.config, query] }]);
    api.previewSource.mockResolvedValue({ items: [], total: 0 });
    render(<NewDocketPage workspace="code" onCreated={() => {}} onCancel={() => {}} />);
    const select = (await screen.findByLabelText("Query")) as HTMLSelectElement;
    expect(select.selectedOptions[0].textContent).toBe("My issues");
    expect(screen.queryByLabelText("Custom query")).toBeNull();
    expect(screen.queryByText("Any query.")).toBeNull();
    fireEvent.change(screen.getByLabelText("Repo"), { target: { value: "acme/web" } });

    fireEvent.change(select, { target: { value: "is:pr review-requested:@me" } });
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    await waitFor(() => expect(api.previewSource).toHaveBeenLastCalledWith("github", { repo: "acme/web", query: "is:pr review-requested:@me" }));

    fireEvent.change(select, { target: { value: select.options[select.options.length - 1].value } });
    expect(select.selectedOptions[0].textContent).toBe("Custom");
    const field = screen.getByLabelText("Custom query") as HTMLInputElement;
    expect(field.value).toBe(customDefault);
    expect(screen.getByText("Any query.")).toBeTruthy();
    // A custom query stays Custom, even one that equals a preset.
    fireEvent.change(field, { target: { value: "is:issue assignee:@me" } });
    expect(select.selectedOptions[0].textContent).toBe("Custom");
    expect(screen.getByLabelText("Custom query")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    await waitFor(() => expect(api.previewSource).toHaveBeenLastCalledWith("github", { repo: "acme/web", query: "is:issue assignee:@me" }));
  });

  it("opens a saved query that's no preset as Custom", async () => {
    const presets = [{ value: "is:issue assignee:@me", label: "My issues" }];
    const query = { key: "query", label: "Query", type: "text", placeholder: "", help: "", presets, customDefault: null, options: [], multiple: false, default: presets[0].value, required: true };
    api.listPlugins.mockResolvedValue([{ ...github, config: [...github.config, query] }]);
    api.listDockets.mockResolvedValue([{ ...docket, config: { repo: "acme/web", query: "label:bug" } }]);
    render(<DocketPage name="web" items={[]} onOpen={() => {}} onGone={() => {}} />);
    fireEvent.click(await screen.findByText("Edit"));
    expect(((await screen.findByLabelText("Query")) as HTMLSelectElement).selectedOptions[0].textContent).toBe("Custom");
    expect((screen.getByLabelText("Custom query") as HTMLInputElement).value).toBe("label:bug");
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

  it("tests edited settings with its plugin", async () => {
    api.previewSource.mockResolvedValueOnce({ items: [{ id: "acme/shop#1", title: "One", url: null }], total: 1 });
    await show();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Repo"), { target: { value: "acme/shop" } });
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    expect(await screen.findByText("1 item")).toBeTruthy();
    expect(api.previewSource).toHaveBeenCalledWith("github", { repo: "acme/shop" });
    expect(api.updateDocket).not.toHaveBeenCalled();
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
