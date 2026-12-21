import { describe, expect, it } from "vitest";
import type { AgentState, Item } from "./api";
import { crumbs, ORCHESTRATOR, sameTarget, sessionTree, shownTarget } from "./panel";

const item = (slug: string, title = "Fix the cart") => ({ slug, title }) as Item;
const st = (s: Partial<AgentState> & { agent: string }): AgentState => ({ status: "idle", ...s });

describe("the panel's breadcrumb", () => {
  it("is just Docket without an item", () => {
    expect(crumbs(ORCHESTRATOR, null).map((c) => [c.label, c.current])).toEqual([["Docket", true]]);
  });

  it("offers the open item's worker, whichever is shown", () => {
    const a = item("a");
    expect(crumbs(ORCHESTRATOR, a).map((c) => [c.label, c.current])).toEqual([
      ["Docket", true],
      ["Fix the cart", false],
    ]);
    expect(crumbs({ kind: "worker", slug: "a" }, a).map((c) => c.current)).toEqual([false, true]);
  });

  it("ends at a task shown under the worker", () => {
    const t = { kind: "task", slug: "a", agent: "dk-1-plan", task: "plan" } as const;
    expect(crumbs(t, item("a")).map((c) => [c.label, c.current])).toEqual([
      ["Docket", false],
      ["Fix the cart", false],
      ["plan", true],
    ]);
  });

  it("falls back to the orchestrator when the target's item isn't open", () => {
    expect(shownTarget({ kind: "worker", slug: "a" }, item("b"))).toEqual(ORCHESTRATOR);
    expect(shownTarget({ kind: "worker", slug: "a" }, null)).toEqual(ORCHESTRATOR);
    expect(crumbs({ kind: "worker", slug: "a" }, item("b"))[0].current).toBe(true);
  });
});

describe("sessionTree", () => {
  it("is null with nothing running", () => {
    expect(sessionTree([st({ agent: "dk-o", orchestrator: true })], item("a"))).toBeNull();
  });

  it("puts the worker at the root and its tasks under it, ignoring other items", () => {
    const tree = sessionTree(
      [
        st({ agent: "dk-1", slug: "a", status: "working" }),
        st({ agent: "dk-1-plan", slug: "a", task: "plan", status: "blocked" }),
        st({ agent: "dk-2", slug: "b" }),
      ],
      item("a"),
    )!;
    expect(tree).toMatchObject({ label: "Worker", agent: "dk-1", status: "working", target: { kind: "worker", slug: "a" } });
    expect(tree.children.map((c) => [c.label, c.status, c.target])).toEqual([["plan", "blocked", { kind: "task", slug: "a", agent: "dk-1-plan", task: "plan" }]]);
  });

  it("keeps tasks whose worker has gone", () => {
    const tree = sessionTree([st({ agent: "dk-1-build", slug: "a", task: "build" })], item("a"))!;
    expect(tree.status).toBe("unknown");
    expect(tree.children).toHaveLength(1);
  });
});

it("compares targets by session", () => {
  expect(sameTarget({ kind: "worker", slug: "a" }, { kind: "worker", slug: "a" })).toBe(true);
  expect(sameTarget({ kind: "worker", slug: "a" }, ORCHESTRATOR)).toBe(false);
  expect(sameTarget({ kind: "task", slug: "a", agent: "x", task: "plan" }, { kind: "task", slug: "a", agent: "y", task: "plan" })).toBe(false);
});
