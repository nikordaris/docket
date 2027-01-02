// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({ codeSeen: vi.fn(async () => {}) }));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));
const openUrl = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl }));

import { CodePanel } from "./CodePanel";
import { codeState, pullRequest } from "./mocks/fixtures";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CodePanel", () => {
  it("shows nothing for an item that isn't watched", () => {
    const { container } = render(<CodePanel slug="s" code={null} />);
    expect(container.textContent).toBe("");
  });

  it("shows the branch, its push state and drift, and each pull request linking to GitHub", () => {
    const pr = pullRequest("o/n", 9, "Fix", { newComments: 2, ci: { state: "failing", failing: [{ name: "lint", url: "https://ci/lint" }] } });
    render(<CodePanel slug="s" code={codeState("fix", { ahead: 2, behindBase: 4, prs: [pr] })} />);
    expect(screen.getByText("2 to push")).toBeTruthy();
    expect(screen.getByText("4 behind main")).toBeTruthy();
    expect(screen.getByText("review required")).toBeTruthy();
    fireEvent.click(screen.getByText("lint"));
    expect(openUrl).toHaveBeenCalledWith("https://ci/lint");
    fireEvent.click(screen.getByText("#9"));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/n/pull/9");
    expect(api.codeSeen).toHaveBeenCalledWith("s");
    fireEvent.click(screen.getByText("fix"));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/n/tree/fix");
  });

  it("links a stack the session reported, in any repo, before and after it's read", () => {
    const code = codeState("fix", {
      prs: [pullRequest("o/n", 9, "Part 1"), pullRequest("o/lib", 4, "Part 0")],
      reported: [
        { url: "https://github.com/o/n/pull/10", title: "Part 2", reportedAt: "2027-01-01T10:00:00Z" },
        { url: "https://git.example/o/n/-/merge_requests/3", title: "Mirror", reportedAt: "2027-01-01T10:00:00Z" },
      ],
    });
    render(<CodePanel slug="s" repo="o/n" code={code} />);
    expect(screen.getByText("#9")).toBeTruthy();
    fireEvent.click(screen.getByText("o/lib#4"));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/lib/pull/4");
    fireEvent.click(screen.getByText("#10"));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/n/pull/10");
    expect(screen.getByText("Part 2")).toBeTruthy();
    fireEvent.click(screen.getByText("Mirror"));
    expect(openUrl).toHaveBeenCalledWith("https://git.example/o/n/-/merge_requests/3");
    expect(screen.getAllByText("reported")).toHaveLength(2);
    expect(screen.queryByText("no pull request")).toBeNull();
  });

  it("says a branch was never pushed, and GitHub's problem once", () => {
    render(<CodePanel slug="s" code={codeState("fix", { upstream: undefined, stale: true })} problem="Not logged in to GitHub" />);
    expect(screen.getByText("never pushed")).toBeTruthy();
    expect(screen.getByText("no pull request")).toBeTruthy();
    expect(screen.getByText("Not logged in to GitHub")).toBeTruthy();
    expect(screen.getByText("as last read")).toBeTruthy();
  });
});
