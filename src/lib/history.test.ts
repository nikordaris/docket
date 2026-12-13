import { describe, expect, it } from "vitest";
import { back, canBack, canForward, current, forward, replace, start, visit } from "./history";

const n = (ctx: string, tab: string) => ({ ctx, tab });

describe("history", () => {
  it("walks back and forward across contexts", () => {
    let h = start(n("docket", "overview"));
    h = visit(h, n("docket", "source:gh"));
    h = visit(h, n("item:a", "doc.md"));
    expect(canForward(h)).toBe(false);
    h = back(h);
    expect(current(h)).toEqual(n("docket", "source:gh"));
    h = back(h);
    expect(current(h)).toEqual(n("docket", "overview"));
    expect(canBack(h)).toBe(false);
    expect(back(h)).toBe(h);
    h = forward(forward(h));
    expect(current(h)).toEqual(n("item:a", "doc.md"));
  });

  it("drops the forward entries on a new visit, and ignores repeats", () => {
    let h = visit(visit(start(n("docket", "overview")), n("item:a", "doc.md")), n("item:a", "/x/f.ts"));
    h = back(back(h));
    h = visit(h, n("item:b", "doc.md"));
    expect(h.list.map((x) => x.ctx)).toEqual(["docket", "item:b"]);
    expect(visit(h, n("item:b", "doc.md"))).toBe(h);
  });

  it("replaces in place and keeps at most max", () => {
    const h = replace(visit(start(n("docket", "overview")), n("item:a", "gone.md")), n("item:a", "doc.md"));
    expect(h.list).toEqual([n("docket", "overview"), n("item:a", "doc.md")]);
    let long = start(n("c", "0"));
    for (let i = 1; i < 10; i++) long = visit(long, n("c", String(i)), 5);
    expect(long.list.map((x) => x.tab)).toEqual(["5", "6", "7", "8", "9"]);
    expect(long.at).toBe(4);
  });
});
