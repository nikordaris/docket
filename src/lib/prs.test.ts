import { describe, expect, it } from "vitest";
import type { Item } from "./api";
import { itemPrs, prStatus, selectedPr, stackDepths, type PrInfo } from "./prs";

const pr = (number: number, branch: string, base = "main", o: Partial<PrInfo> = {}) => ({
  number, title: `PR ${number}`, url: "", branch, base, author: "a", role: "reviewer", state: "open", review: "pending", checks: "", updatedAt: "", ...o,
});
const item = (prs: unknown, tags: Record<string, string> = {}) => ({ slug: "s", tags, payload: { prs } }) as unknown as Item;

describe("prs", () => {
  it("reads payload.prs, skipping what isn't a PR and defaulting odd values", () => {
    const out = itemPrs(item([pr(1, "a"), { title: "no number" }, { number: 2, state: "weird", role: "x", checks: "?" }]));
    expect(out.map((p) => p.number)).toEqual([1, 2]);
    expect(out[1]).toMatchObject({ state: "open", role: "reviewer", checks: "", review: "pending" });
    expect(itemPrs(item(undefined))).toEqual([]);
    expect(itemPrs({ ...item([]), payload: null } as Item)).toEqual([]);
  });

  it("stacks: depth follows base branches within the item", () => {
    const prs = itemPrs(item([pr(20, "s1"), pr(21, "s2", "s1"), pr(22, "s3", "s2"), pr(30, "other")]));
    expect([...stackDepths(prs)]).toEqual([[20, 0], [21, 1], [22, 2], [30, 0]]);
  });

  it("shows the PR you picked, else the source's starting one", () => {
    const i = item([pr(20, "s1"), pr(21, "s2", "s1")], { pr: "21" });
    const prs = itemPrs(i);
    expect(selectedPr(i, prs, 20)?.number).toBe(20);
    expect(selectedPr(i, prs, 99)?.number).toBe(21);
    expect(selectedPr(i, prs, undefined)?.number).toBe(21);
    expect(selectedPr(item([]), [], undefined)).toBeNull();
  });

  it("status: state first, then the review", () => {
    const s = (o: Partial<PrInfo>) => prStatus({ ...itemPrs(item([pr(1, "a")]))[0], ...o }).label;
    expect([s({}), s({ state: "draft" }), s({ review: "approved" }), s({ review: "changes_requested" }), s({ state: "merged", review: "approved" }), s({ state: "closed" })]).toEqual([
      "open", "draft", "approved", "changes requested", "merged", "closed",
    ]);
  });
});
