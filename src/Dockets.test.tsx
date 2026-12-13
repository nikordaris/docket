// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const docket = { name: "web", plugins: [] };
const git = (enabled: boolean) => ({
  id: "git",
  name: "Git repository",
  enabled,
  config: [{ key: "repo", label: "Repository", type: "text", placeholder: "", options: [], multiple: false, default: null, required: true }],
});
const api = vi.hoisted(() => ({
  listDockets: vi.fn(),
  listPlugins: vi.fn(),
  listSources: vi.fn(async () => []),
  addWorkspacePlugin: vi.fn(async () => {}),
}));
vi.mock("./lib/api", () => ({ api, isActive: () => true, STATUSES: [], STATUS_LABEL: {} }));
vi.mock("./lib/ask", () => ({ ask: vi.fn(async () => true) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { DocketPage } from "./Dockets";

function page(enabled: boolean) {
  api.listDockets.mockResolvedValue([docket]);
  api.listPlugins.mockImplementation(async (kind: string) => (kind === "workspace" ? [git(enabled)] : []));
  const onOpen = vi.fn();
  render(<DocketPage name="web" items={[]} onOpen={onOpen} onGone={() => {}} />);
  return { onOpen };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DocketPage: Add workspace", () => {
  it("opens the form, brought into view, and adds the workspace", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    page(true);
    fireEvent.click(await screen.findByRole("button", { name: "Add workspace" }));
    expect(await screen.findByText("Add a workspace to web")).toBeTruthy();
    expect(scroll).toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText("e.g. web, api"), { target: { value: "code" } });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "o/r" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.addWorkspacePlugin).toHaveBeenCalledWith("web", "code", "git", { repo: "o/r" }));
  });

  it("with no workspace plugin enabled, says so and leads to Settings", async () => {
    const { onOpen } = page(false);
    const button = await screen.findByRole("button", { name: "Add workspace" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    expect(await screen.findByText(/No workspace plugin is enabled yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "settings" });
  });

  it("shows a failed add in the form", async () => {
    api.addWorkspacePlugin.mockRejectedValueOnce("a workspace named code already exists");
    page(true);
    fireEvent.click(await screen.findByRole("button", { name: "Add workspace" }));
    fireEvent.change(await screen.findByPlaceholderText("e.g. web, api"), { target: { value: "code" } });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "o/r" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const err = await screen.findByText("a workspace named code already exists");
    expect(err.nextElementSibling?.textContent).toContain("Add a workspace to web");
  });
});
