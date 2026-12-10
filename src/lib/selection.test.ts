// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { capSelection, headingFor, SELECTION_CAP } from "./selection";
import { renderMarkdown } from "./markdown";

function mount(md: string) {
  const el = document.createElement("div");
  el.innerHTML = renderMarkdown(md);
  document.body.replaceChildren(el);
  return el;
}

describe("headingFor", () => {
  it("finds the heading above a selection in a code block", () => {
    const el = mount("# Fix retry loop\n\nintro\n\n## src/a.rs\n\n```diff\n+let x = retry();\n```\n\n## src/b.rs\n\ntext b");
    const code = el.querySelector("code")!;
    expect(headingFor(code.firstChild!, el)).toBe("src/a.rs");
    const para = [...el.querySelectorAll("p")].find((p) => p.textContent === "text b")!;
    expect(headingFor(para.firstChild!, el)).toBe("src/b.rs");
  });

  it("finds the heading above a nested list item", () => {
    const el = mount("## Comments\n\n- one\n  - nested");
    const li = el.querySelectorAll("li")[1];
    expect(headingFor(li.firstChild!, el)).toBe("Comments");
  });

  it("returns null with no heading above", () => {
    const el = mount("just text");
    expect(headingFor(el.querySelector("p")!.firstChild!, el)).toBeNull();
  });
});

describe("capSelection", () => {
  it("keeps short selections whole", () => {
    expect(capSelection("abc")).toBe("abc");
  });
  it("cuts selections over 8,000 characters with a note", () => {
    const out = capSelection("x".repeat(9000));
    expect(out.startsWith("x".repeat(SELECTION_CAP))).toBe(true);
    expect(out).toContain("cut");
    expect(out).toContain("9,000");
    expect(out.length).toBeLessThan(SELECTION_CAP + 200);
  });
});
