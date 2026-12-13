// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ToolCheck } from "./lib/api";

const api = vi.hoisted(() => ({
  checkSetup: vi.fn(),
  getToolSettings: vi.fn(),
  saveToolSettings: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { SetupBanner, ToolsSection } from "./Setup";

const check = (name: string, o: Partial<ToolCheck> = {}): ToolCheck => ({
  name,
  purpose: `${name} purpose`,
  required: true,
  configurable: true,
  configured: null,
  path: `/usr/bin/${name}`,
  version: `${name} 1.0`,
  problem: null,
  install: `brew install ${name}`,
  ...o,
});

describe("SetupBanner", () => {
  beforeEach(() => api.checkSetup.mockReset());
  afterEach(cleanup);

  it("names the required tools that are missing and opens Settings", async () => {
    api.checkSetup.mockResolvedValue([
      check("herdr", { path: null, version: null, problem: "Not found on PATH" }),
      check("git"),
      check("gh", { required: false, problem: "Not logged in to GitHub" }),
    ]);
    const onOpen = vi.fn();
    render(<SetupBanner onOpen={onOpen} />);
    const banner = await screen.findByRole("alert");
    expect(banner.textContent).toContain("herdr (Not found on PATH)");
    expect(banner.textContent).not.toContain("gh");
    fireEvent.click(screen.getByText("Set up"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("stays hidden when only optional tools have problems", async () => {
    api.checkSetup.mockResolvedValue([check("herdr"), check("gh", { required: false, problem: "Not logged in" })]);
    render(<SetupBanner onOpen={() => {}} />);
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ToolsSection", () => {
  beforeEach(() => {
    api.checkSetup.mockReset();
    api.getToolSettings.mockReset();
    api.saveToolSettings.mockReset();
  });
  afterEach(cleanup);

  it("shows what was found and how to install what wasn't", async () => {
    api.getToolSettings.mockResolvedValue({ tools: {}, extraPath: [] });
    api.checkSetup.mockResolvedValue([
      check("herdr", { path: null, version: null, problem: "Not found on PATH" }),
      check("claude", { configurable: false }),
    ]);
    render(<ToolsSection />);
    await screen.findByText("Not found on PATH");
    expect(screen.getByText("brew install herdr")).toBeTruthy();
    expect(screen.getByText("claude 1.0")).toBeTruthy();
    expect(screen.getByLabelText("herdr path")).toBeTruthy();
    expect(screen.queryByLabelText("claude path")).toBeNull();
    expect(screen.getByText(/starts it from your shell's PATH/)).toBeTruthy();
  });

  it("saves trimmed paths and folders, dropping empty ones", async () => {
    api.getToolSettings.mockResolvedValue({ tools: { git: "/opt/git" }, extraPath: [] });
    api.checkSetup.mockResolvedValue([check("gh"), check("git", { configured: "/opt/git" })]);
    api.saveToolSettings.mockResolvedValue([check("gh", { configured: "~/bin/gh" }), check("git")]);
    render(<ToolsSection />);
    const save = await screen.findByText("Save");
    await waitFor(() => expect((screen.getByLabelText("git path") as HTMLInputElement).value).toBe("/opt/git"));
    expect((save as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("gh path"), { target: { value: "  ~/bin/gh " } });
    fireEvent.change(screen.getByLabelText("git path"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Extra PATH folders"), { target: { value: "~/.local/bin\n\n /opt/tools \n" } });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      expect(api.saveToolSettings).toHaveBeenCalledWith({ tools: { gh: "~/bin/gh" }, extraPath: ["~/.local/bin", "/opt/tools"] }),
    );
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(true));
  });

  it("works when the settings come back without their keys", async () => {
    api.getToolSettings.mockResolvedValue({});
    api.checkSetup.mockResolvedValue([check("gh"), check("claude", { configurable: false })]);
    render(<ToolsSection />);
    expect(((await screen.findByLabelText("gh path")) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Extra PATH folders") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByText("Save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows why a save was refused", async () => {
    api.getToolSettings.mockResolvedValue({ tools: {}, extraPath: [] });
    api.checkSetup.mockResolvedValue([check("gh")]);
    api.saveToolSettings.mockRejectedValue("gh: use a full path (starting with / or ~/), not `gh`");
    render(<ToolsSection />);
    fireEvent.change(await screen.findByLabelText("gh path"), { target: { value: "gh" } });
    fireEvent.click(screen.getByText("Save"));
    await screen.findByText(/use a full path/);
  });
});
