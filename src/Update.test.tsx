// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { UpdateStatus } from "./lib/api";

const h = vi.hoisted(() => ({ updateStatus: vi.fn(), installUpdate: vi.fn(), reveal: vi.fn(), send: (_: unknown) => {} }));
vi.mock("./lib/api", () => ({ api: h }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: h.reveal }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (_name: string, fn: (e: { payload: unknown }) => void) => {
    h.send = (payload) => fn({ payload });
    return () => {};
  }),
}));

import { UpdateButton, UpdatePopup, useUpdate } from "./Update";

function Both() {
  const update = useUpdate();
  return (
    <>
      <UpdatePopup update={update} />
      <UpdateButton update={update} />
    </>
  );
}

const available = (commit: string, count = 1): UpdateStatus => ({ state: "available", commit, count, titles: ["Add a thing"] });
const failed: UpdateStatus = { state: "failed", commit: "a", message: "error: no such type", log: "/logs/update.log" };
const start = async (s: UpdateStatus) => {
  h.updateStatus.mockResolvedValue(s);
  await act(async () => void render(<Both />));
};
const send = (s: UpdateStatus) => act(async () => h.send(s));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const popup = () => screen.queryByRole("status");

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Update", () => {
  it("shows nothing when the app is up to date or doesn't update itself", async () => {
    await start({ state: "off" });
    expect(document.body.textContent).toBe("");
    await send({ state: "current" });
    expect(document.body.textContent).toBe("");
  });

  it("offers an update that lands while the app runs, and starts it", async () => {
    await start({ state: "current" });
    await send(available("a", 3));
    expect(popup()?.textContent).toContain("Add a thing");
    expect(popup()?.textContent).toContain("3 changes");
    expect(popup()?.textContent).toContain("and 2 more");
    click("Update");
    expect(h.installUpdate).toHaveBeenCalledOnce();
    await send({ state: "updating", commit: "a", step: "Building the app" });
    expect(popup()?.textContent).toContain("Building the app…");
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
  });

  it("folds into a button, also after a restart, until a newer commit lands", async () => {
    await start(available("a"));
    click("Later");
    expect(popup()).toBeNull();
    cleanup();
    await start(available("a"));
    expect(popup()).toBeNull();
    click("Update");
    expect(h.installUpdate).not.toHaveBeenCalled();
    expect(popup()).not.toBeNull();
    click("Later");
    await send(available("b"));
    expect(popup()).not.toBeNull();
  });

  it("unfolds when the update fails, with the reason, the log and a retry", async () => {
    await start(available("a"));
    await send({ state: "updating", commit: "a", step: "Building the app" });
    click("Hide");
    expect(screen.getByRole("button", { name: "Updating…" })).toBeTruthy();
    await send(failed);
    expect(popup()?.textContent).toContain("error: no such type");
    click("Show log");
    expect(h.reveal).toHaveBeenCalledWith("/logs/update.log");
    click("Retry");
    expect(h.installUpdate).toHaveBeenCalledOnce();
  });
});
