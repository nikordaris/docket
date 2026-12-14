// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { anchor, clearAnchors } from "./anchors";

const doc = (html: string) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d;
};
const marked = (root: HTMLElement, id: string) =>
  Array.from(root.querySelectorAll(`mark[data-thread="${id}"]`))
    .map((m) => m.textContent)
    .join("|");

describe("anchor", () => {
  it("marks the quoted passage", () => {
    const r = doc("<h2>Approach</h2><p>Use middleware for the check.</p>");
    expect(anchor(r, [{ id: "t1", quote: "middleware for" }]).size).toBe(0);
    expect(marked(r, "t1")).toBe("middleware for");
    expect(r.textContent).toBe("ApproachUse middleware for the check.");
  });

  it("prefers the match under the thread's heading", () => {
    const r = doc("<h2>A</h2><p>retry twice</p><h2>B</h2><p>retry twice</p>");
    anchor(r, [{ id: "t1", quote: "retry twice", heading: "B" }]);
    const m = r.querySelector("mark")!;
    expect(m.closest("p")).toBe(r.querySelectorAll("p")[1]);
  });

  it("spans formatting and paragraphs, ignoring whitespace", () => {
    const r = doc("<p>Keep the <strong>cart</strong> safe.</p><p>Then restore it.</p>");
    expect(anchor(r, [{ id: "t1", quote: "cart safe.\n\nThen restore" }]).size).toBe(0);
    expect(marked(r, "t1")).toBe("cart|safe.|Then restore");
  });

  it("reports threads whose text is gone", () => {
    const r = doc("<p>Use the route handler.</p>");
    expect([...anchor(r, [{ id: "t1", quote: "middleware" }, { id: "t2", quote: "route" }])]).toEqual(["t1"]);
  });

  it("can run again without nesting, and clears cleanly", () => {
    const r = doc("<p>one two three</p>");
    anchor(r, [{ id: "t1", quote: "two" }]);
    anchor(r, [{ id: "t1", quote: "two" }, { id: "t2", quote: "one two" }]);
    expect(r.querySelectorAll("mark mark").length).toBe(1); // t1 inside t2's span is fine, but only once
    clearAnchors(r);
    expect(r.innerHTML).toBe("<p>one two three</p>");
  });
});
