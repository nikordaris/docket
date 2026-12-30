// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ClaudeTrust } from "./lib/api";

const api = vi.hoisted(() => ({ claudeTrust: vi.fn() }));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./Term", () => ({
  Term: ({ spec, onExit }: { spec: { kind: string }; onExit?: () => void }) => (
    <div>
      term:{spec.kind}
      <button onClick={onExit}>claude exits</button>
    </div>
  ),
}));

import { POLL_MS, TrustGate, TrustLine, askTrust, resetTrust, shortPath } from "./Trust";

const HOME = "/Users/me/.docket";
const trust = (state: ClaudeTrust["state"], by: string | null = state === "trusted" ? HOME : null): ClaudeTrust => ({ path: HOME, state, by });
const flush = () => act(async () => {});
const gate = () =>
  render(
    <TrustGate>
      <p>orchestrator</p>
    </TrustGate>,
  );

beforeEach(() => {
  localStorage.clear();
  resetTrust();
  api.claudeTrust.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the trust step in the Claude panel", () => {
  it("starts the orchestrator when the Docket folder is trusted", async () => {
    api.claudeTrust.mockResolvedValue(trust("trusted"));
    gate();
    expect(screen.queryByText("orchestrator")).toBeNull();
    await flush();
    expect(screen.getByText("orchestrator")).toBeTruthy();
    expect(screen.queryByText(/Trust ~\/.docket in Claude/)).toBeNull();
  });

  it("offers the step instead when it isn't, or Docket can't tell", async () => {
    for (const state of ["untrusted", "unknown"] as const) {
      resetTrust();
      api.claudeTrust.mockResolvedValue(trust(state));
      gate();
      await flush();
      expect(screen.getByText("Trust ~/.docket in Claude?")).toBeTruthy();
      expect(screen.queryByText("orchestrator")).toBeNull();
      cleanup();
    }
  });

  it("doesn't hold up the orchestrator when asking fails", async () => {
    api.claudeTrust.mockRejectedValue("boom");
    gate();
    await flush();
    expect(screen.getByText("orchestrator")).toBeTruthy();
  });

  it("Not now starts the orchestrator and is remembered", async () => {
    api.claudeTrust.mockResolvedValue(trust("untrusted"));
    gate();
    await flush();
    fireEvent.click(screen.getByText("Not now"));
    expect(screen.getByText("orchestrator")).toBeTruthy();
    cleanup();
    resetTrust();
    gate();
    await flush();
    expect(screen.getByText("orchestrator")).toBeTruthy();
  });

  it("opens Claude in the folder, and ends it once Claude has recorded trust", async () => {
    vi.useFakeTimers();
    api.claudeTrust.mockResolvedValue(trust("untrusted"));
    gate();
    await flush();
    fireEvent.click(screen.getByText("Open Claude in ~/.docket"));
    expect(screen.getByText("term:trust")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(POLL_MS));
    expect(screen.getByText("term:trust")).toBeTruthy();

    api.claudeTrust.mockResolvedValue(trust("trusted"));
    await act(async () => void vi.advanceTimersByTime(POLL_MS));
    expect(screen.queryByText("term:trust")).toBeNull();
    expect(screen.getByText("orchestrator")).toBeTruthy();
  });

  it("says so when Claude exits without trust, and can ask again", async () => {
    api.claudeTrust.mockResolvedValue(trust("untrusted"));
    gate();
    await flush();
    fireEvent.click(screen.getByText("Open Claude in ~/.docket"));
    fireEvent.click(screen.getByText("claude exits"));
    await flush();
    expect(screen.getByText(/didn't record trust/)).toBeTruthy();
    fireEvent.click(screen.getByText("Ask again"));
    expect(screen.getByText("term:trust")).toBeTruthy();
  });

  it("asking again from Settings shows the step over a running orchestrator", async () => {
    api.claudeTrust.mockResolvedValue(trust("untrusted"));
    gate();
    await flush();
    fireEvent.click(screen.getByText("Not now"));
    act(() => askTrust());
    expect(screen.getByText("Trust ~/.docket in Claude?")).toBeTruthy();
    // Hidden, not ended.
    expect(screen.getByText("orchestrator").closest("[hidden]")).toBeTruthy();
    fireEvent.click(screen.getByText("Not now"));
    expect(screen.getByText("orchestrator").closest("[hidden]")).toBeNull();
  });
});

describe("Settings → Tools' trust line", () => {
  it("says when the folder is trusted, and through which folder", async () => {
    api.claudeTrust.mockResolvedValue(trust("trusted", "/Users/me"));
    render(<TrustLine />);
    await flush();
    expect(screen.getByText("Claude trusts ~/.docket")).toBeTruthy();
    expect(screen.getByText(/through ~/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers to trust it when it isn't, clearing Not now", async () => {
    localStorage.setItem("docket.trust.later", "1");
    api.claudeTrust.mockResolvedValue(trust("untrusted"));
    render(<TrustLine />);
    await flush();
    expect(screen.getByText("Claude doesn't trust ~/.docket")).toBeTruthy();
    fireEvent.click(screen.getByText("Trust ~/.docket…"));
    expect(localStorage.getItem("docket.trust.later")).toBeNull();
  });
});

describe("shortPath", () => {
  it("writes the home folder as ~", () => {
    expect(shortPath("/Users/me/.docket")).toBe("~/.docket");
    expect(shortPath("/opt/docket")).toBe("/opt/docket");
    expect(shortPath("/Users/me/w/.docket-dev")).toBe("~/w/.docket-dev");
  });
});
