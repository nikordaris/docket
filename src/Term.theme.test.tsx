// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { termTheme } from "./lib/theme";
import { Term } from "./Term";

const { terms, api } = vi.hoisted(() => ({
  terms: [] as { options: Record<string, unknown>; dispose: () => void }[],
  api: {
    ptySpawn: vi.fn(async () => 1),
    ptyKill: vi.fn(),
    observeStart: vi.fn(async () => 1),
    observeStop: vi.fn(),
  },
}));
vi.mock("./lib/api", () => ({ api }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    dispose = vi.fn();
    constructor(public options: Record<string, unknown>) {
      terms.push(this);
    }
    loadAddon() {}
    open() {}
    write() {}
    onData = () => ({ dispose() {} });
    onRender = () => ({ dispose() {} });
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  terms.length = 0;
});

it.each([false, true])("recolours an open terminal without restarting it (watch: %s)", async (watch) => {
  const mq = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => mq);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  render(<Term spec={{ kind: "agent", agent: "dk-x" }} watch={watch} />);
  await act(async () => {});
  expect(terms[0].options.theme).toEqual(termTheme(false));

  await act(async () => {
    mq.matches = true;
    mq.dispatchEvent(new Event("change"));
  });
  expect(terms[0].options.theme).toEqual(termTheme(true));
  expect(terms).toHaveLength(1);
  expect(terms[0].dispose).not.toHaveBeenCalled();
  expect(watch ? api.observeStart : api.ptySpawn).toHaveBeenCalledOnce();
  expect(api.ptyKill).not.toHaveBeenCalled();
  expect(api.observeStop).not.toHaveBeenCalled();
});
