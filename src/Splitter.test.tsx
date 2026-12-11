// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Splitter } from "./Splitter";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});
afterEach(cleanup);

function drag(edge: "left" | "right" | "top", from: number, to: number, size = 300) {
  const onResize = vi.fn();
  const onDone = vi.fn();
  render(<Splitter area="x" edge={edge} label="handle" size={size} min={200} max={500} onResize={onResize} onDone={onDone} />);
  const h = screen.getByLabelText("handle");
  const at = (v: number) => (edge === "top" ? { clientY: v, pointerId: 1 } : { clientX: v, pointerId: 1 });
  fireEvent.pointerDown(h, at(from));
  fireEvent.pointerMove(h, at(to));
  fireEvent.pointerUp(h, at(to));
  return { onResize, onDone };
}

describe("Splitter", () => {
  it("grows a panel when its right edge moves right", () => {
    const { onResize, onDone } = drag("right", 100, 150);
    expect(onResize).toHaveBeenLastCalledWith(350);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("grows a panel when its left edge moves left", () => {
    expect(drag("left", 100, 40).onResize).toHaveBeenLastCalledWith(360);
  });

  it("grows a panel when its top edge moves up", () => {
    expect(drag("top", 500, 450).onResize).toHaveBeenLastCalledWith(350);
  });

  it("clamps to min and max", () => {
    expect(drag("right", 100, 0).onResize).toHaveBeenLastCalledWith(200);
    cleanup();
    expect(drag("right", 0, 1000).onResize).toHaveBeenLastCalledWith(500);
  });
});
