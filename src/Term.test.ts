import { describe, expect, it, vi } from "vitest";
import { applyObserved } from "./Term";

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
