// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ToolCheck } from "./lib/api";

const api = vi.hoisted(() => ({
  locateTools: vi.fn(),
  checkSetup: vi.fn(),
  getToolSettings: vi.fn(),
  saveToolSettings: vi.fn(),
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./Trust", () => ({ TrustLine: () => <p>trust line</p> }));

import { SetupBanner, ToolsSection, checkedAgo, resetChecks } from "./Setup";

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
  checked: true,
  checkedAt: Math.floor(Date.now() / 1000) - 4 * 60,
  ...o,
});
/** As `locate_tools` returns it: found on disk, not run yet. */
const located = (c: ToolCheck): ToolCheck => (c.path ? { ...c, version: null, checked: false, checkedAt: null } : c);

/** `checkSetup` that hands results over only when the test says so. */
function controlledCheck() {
  let send: (c: ToolCheck) => void = () => {};
  let done: () => void = () => {};
  api.checkSetup.mockImplementation(
    (onResult: (c: ToolCheck) => void) =>
      new Promise<void>((resolve) => {
        send = onResult;
        done = resolve;
      }),
  );
  return {
    send: (c: ToolCheck) => act(() => send(c)),
    done: () => act(async () => done()),
  };
}

/** Locate and check that answer at once with `final`. */
function answers(final: ToolCheck[]) {
  api.locateTools.mockResolvedValue(final.map(located));
  api.checkSetup.mockImplementation(async (onResult: (c: ToolCheck) => void) => final.forEach(onResult));
}

const row = (name: string) => screen.getByText(name, { selector: "strong" }).closest("tr") as HTMLElement;

beforeEach(() => {
  resetChecks();
  Object.values(api).forEach((f) => f.mockReset());
  api.getToolSettings.mockResolvedValue({ tools: {}, extraPath: [] });
});
afterEach(cleanup);

describe("SetupBanner", () => {
  it("names the missing required tools as soon as they're located, and opens Settings", async () => {
    api.locateTools.mockResolvedValue([
      check("hc", { path: null, version: null, problem: "Not found on PATH" }),
      located(check("git")),
      check("gh", { required: false, problem: "Not logged in to GitHub" }),
    ]);
    controlledCheck(); // never finishes: the banner mustn't wait for it
    const onOpen = vi.fn();
    render(<SetupBanner onOpen={onOpen} />);
    const banner = await screen.findByRole("alert");
    expect(banner.textContent).toContain("hc (Not found on PATH)");
    expect(banner.textContent).not.toContain("gh");
    fireEvent.click(screen.getByText("Set up"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("stays hidden when only optional tools have problems", async () => {
    answers([check("hc"), check("gh", { required: false, problem: "Not logged in" })]);
    render(<SetupBanner onOpen={() => {}} />);
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ToolsSection", () => {
  it("lists tools at once and fills each row in as its check finishes", async () => {
    api.locateTools.mockResolvedValue([located(check("git")), located(check("gh", { required: false }))]);
    const ctl = controlledCheck();
    render(<ToolsSection />);
    await waitFor(() => expect(within(row("git")).getByText("/usr/bin/git")).toBeTruthy());
    expect(within(row("git")).getByRole("status").textContent).toContain("Checking");
    expect(within(row("gh")).getByRole("status")).toBeTruthy();

    await ctl.send(check("git"));
    expect(within(row("git")).getByText("Ready")).toBeTruthy();
    expect(within(row("git")).getByText("git 1.0")).toBeTruthy();
    expect(within(row("gh")).getByRole("status").textContent).toContain("Checking");

    await ctl.send(check("gh", { required: false, problem: "Not logged in to GitHub: run `gh auth login` in a terminal" }));
    expect(within(row("gh")).getByText(/gh auth login/)).toBeTruthy();
    await ctl.done();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the last results right away when opened again, while it rechecks", async () => {
    answers([check("git")]);
    const first = render(<ToolsSection />);
    await waitFor(() => expect(within(row("git")).getByText("Ready")).toBeTruthy());
    first.unmount();

    api.locateTools.mockReturnValue(new Promise(() => {})); // the recheck hasn't even located yet
    render(<ToolsSection />);
    expect(within(row("git")).getByText("git 1.0")).toBeTruthy();
    expect(within(row("git")).getByText("Ready")).toBeTruthy();
  });

  it("runs nothing when every result is still good, and says how old they are", async () => {
    api.locateTools.mockResolvedValue([check("git"), check("gh", { required: false })]);
    render(<ToolsSection />);
    await waitFor(() => expect(within(row("git")).getByText("Ready")).toBeTruthy());
    expect(within(row("git")).getByText("checked 4 min ago")).toBeTruthy();
    await waitFor(() => expect((screen.getByText("Check again") as HTMLButtonElement).disabled).toBe(false));
    expect(api.checkSetup).not.toHaveBeenCalled();
  });

  it("Check again runs everything, even what's still good", async () => {
    api.locateTools.mockResolvedValue([check("git")]);
    render(<ToolsSection />);
    const again = (await screen.findByText("Check again")) as HTMLButtonElement;
    await waitFor(() => expect(again.disabled).toBe(false));
    const ctl = controlledCheck();
    fireEvent.click(again);
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalledWith(expect.any(Function), true));
    expect(within(row("git")).getByRole("status").textContent).toContain("Checking");
    await ctl.send(check("git", { checkedAt: Math.floor(Date.now() / 1000) }));
    expect(within(row("git")).getByText("checked just now")).toBeTruthy();
    await ctl.done();
  });

  it("shows what was found and how to install what wasn't", async () => {
    answers([check("hc", { path: null, version: null, problem: "Not found on PATH" }), check("claude", { configurable: false })]);
    render(<ToolsSection />);
    await screen.findByText("Not found on PATH");
    expect(screen.getByText("brew install hc")).toBeTruthy();
    await screen.findByText("claude 1.0");
    expect(screen.getByLabelText("hc path")).toBeTruthy();
    expect(screen.queryByLabelText("claude path")).toBeNull();
    expect(screen.getByText(/start the one on your PATH/)).toBeTruthy();
  });

  it("saves trimmed paths and folders, dropping empty ones, then rechecks", async () => {
    api.getToolSettings.mockResolvedValue({ tools: { git: "/opt/git" }, extraPath: [] });
    answers([check("gh"), check("git", { configured: "/opt/git" })]);
    api.saveToolSettings.mockResolvedValue([located(check("gh", { configured: "~/bin/gh" })), located(check("git"))]);
    render(<ToolsSection />);
    const save = await screen.findByText("Save");
    await waitFor(() => expect((screen.getByLabelText("git path") as HTMLInputElement).value).toBe("/opt/git"));
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText("gh path"), { target: { value: "  ~/bin/gh " } });
    fireEvent.change(screen.getByLabelText("git path"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Extra PATH folders"), { target: { value: "~/.local/bin\n\n /opt/tools \n" } });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      expect(api.saveToolSettings).toHaveBeenCalledWith({ tools: { gh: "~/bin/gh" }, extraPath: ["~/.local/bin", "/opt/tools"] }),
    );
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(true));
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalledTimes(2));
  });

  it("works when the settings come back without their keys", async () => {
    api.getToolSettings.mockResolvedValue({});
    answers([check("gh"), check("claude", { configurable: false })]);
    render(<ToolsSection />);
    expect(((await screen.findByLabelText("gh path")) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Extra PATH folders") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByText("Save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows why a save was refused", async () => {
    answers([check("gh")]);
    api.saveToolSettings.mockRejectedValue("gh: use a full path (starting with / or ~/), not `gh`");
    render(<ToolsSection />);
    fireEvent.change(await screen.findByLabelText("gh path"), { target: { value: "gh" } });
    fireEvent.click(screen.getByText("Save"));
    await screen.findByText(/use a full path/);
  });

  it("a row whose result never came back says so instead of spinning", async () => {
    api.locateTools.mockResolvedValue([located(check("git")), located(check("gh", { required: false }))]);
    const ctl = controlledCheck();
    render(<ToolsSection />);
    await waitFor(() => expect(within(row("gh")).getByRole("status")).toBeTruthy());
    await ctl.send(check("git"));
    await ctl.done(); // gh's result never arrived
    expect(within(row("gh")).getByText(/No result came back/)).toBeTruthy();
    expect(within(row("git")).getByText("Ready")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a check that failed outright", async () => {
    api.locateTools.mockRejectedValue("the app isn't answering");
    render(<ToolsSection />);
    await screen.findByText("the app isn't answering");
  });
});

describe("checkedAgo", () => {
  it("says how old a result is", () => {
    const now = 1_000_000;
    expect(checkedAgo(now - 20, now)).toBe("checked just now");
    expect(checkedAgo(now - 4 * 60, now)).toBe("checked 4 min ago");
    expect(checkedAgo(now - 3 * 3600, now)).toBe("checked 3 h ago");
    expect(checkedAgo(now - 2 * 86400, now)).toBe("checked 2 d ago");
  });
});
