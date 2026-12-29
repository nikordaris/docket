import { describe, expect, it } from "vitest";
import type { AgentState, Item } from "./api";
import { answerTarget, blockedSessions, crumbs, ORCHESTRATOR, reasonText, sameTarget, sessionTree, shownTarget } from "./panel";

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

describe("why a session needs you", () => {
  it("says Claude's own words, else a phrase for the kind", () => {
    expect(reasonText({ kind: "permission", msg: "trust this folder" })).toBe("trust this folder");
    expect(reasonText({ kind: "permission", msg: "  " })).toBe("Asking permission");
    expect(reasonText({ kind: "question" })).toBe("Has a question");
    expect(reasonText({ kind: "auth" })).toBe("Needs you to sign in");
    expect(reasonText({ kind: "something new" })).toBe("Waiting on you");
    expect(reasonText({})).toBe("Waiting on you");
  });

  it("lists the item's blocked sessions, worker first", () => {
    const states = [
      st({ agent: "dk-1-build", slug: "a", task: "build", status: "blocked" }),
      st({ agent: "dk-1", slug: "a", status: "blocked" }),
      st({ agent: "dk-1-plan", slug: "a", task: "plan", status: "working" }),
      st({ agent: "dk-2", slug: "b", status: "blocked" }),
    ];
    expect(blockedSessions(states, item("a")).map((s) => s.agent)).toEqual(["dk-1", "dk-1-build"]);
  });

  it("answers the worker when it's blocked, else the first blocked task, else nothing", () => {
    const task = st({ agent: "dk-1-plan", slug: "a", task: "plan", status: "blocked" });
    expect(answerTarget([st({ agent: "dk-1", slug: "a", status: "working" }), task], item("a"))).toEqual({ kind: "task", slug: "a", agent: "dk-1-plan", task: "plan" });
    expect(answerTarget([st({ agent: "dk-1", slug: "a", status: "blocked" }), task], item("a"))).toEqual({ kind: "worker", slug: "a" });
    expect(answerTarget([st({ agent: "dk-1", slug: "a", status: "working" })], item("a"))).toBeNull();
  });

  it("puts the reason on a blocked node of the session tree", () => {
    const tree = sessionTree([st({ agent: "dk-1", slug: "a" }), st({ agent: "dk-1-plan", slug: "a", task: "plan", status: "blocked", msg: "Allow gh api?" })], item("a"))!;
    expect(tree.reason).toBeUndefined();
    expect(tree.children[0].reason).toBe("Allow gh api?");
  });
});
