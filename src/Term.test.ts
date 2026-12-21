import { describe, expect, it, vi } from "vitest";
import { applyObserved, scrollToRow } from "./Term";

const fakeTerm = () => ({ resize: vi.fn(), write: vi.fn(), reset: vi.fn() });

describe("applyObserved", () => {
  it("draws at the session's grid, writes output, clears on reattach and ends once", () => {
    const t = fakeTerm();
    const end = vi.fn();
    applyObserved(t, { type: "size", cols: 120, rows: 40 }, end);
    applyObserved(t, { type: "data", data: "hi" }, end);
    applyObserved(t, { type: "reset" }, end);
    applyObserved(t, { type: "end", reason: "exited" }, end);
    expect(t.resize).toHaveBeenCalledWith(120, 40);
    expect(t.write).toHaveBeenCalledWith("hi");
    expect(t.reset).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
  });

  it("ignores an empty grid", () => {
    const t = fakeTerm();
    applyObserved(t, { type: "size", cols: 0, rows: 0 }, () => {});
    expect(t.resize).not.toHaveBeenCalled();
  });
});

describe("scrollToRow", () => {
  // A 120-row grid, 10px a row, in a panel 300px tall.
  const view = (scrollTop: number) => ({ scrollTop, clientHeight: 300, scrollHeight: 1200 });

  it("brings a dialog at the bottom of a tall grid into view", () => {
    expect(scrollToRow(view(0), 115, 120)).toBe(870);
  });

  it("stops at the end of the grid", () => {
    expect(scrollToRow(view(0), 119, 120)).toBe(900);
  });

  it("leaves the view alone when the row is already in it", () => {
    expect(scrollToRow(view(0), 5, 120)).toBeNull();
    expect(scrollToRow(view(900), 119, 120)).toBeNull();
  });

  it("scrolls back up to a row above the view", () => {
    expect(scrollToRow(view(900), 10, 120)).toBe(0);
  });
});
