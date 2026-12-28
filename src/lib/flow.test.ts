import { describe, expect, it } from "vitest";
import { briefChanged, currentStep, docThreads, openThreads, reviewOpen, shownView, stepLocked, stepState, VIEWS } from "./flow";
import type { Flow } from "./api";

const flow = (o: Partial<Flow> = {}): Flow => ({
  started: false,
  doc: null,
  seen: null,
  authors: [],
  plan: null,
  planSeen: null,
  planAuthors: [],
  threads: [],
  brief: "# Brief\n",
  briefSubmitted: null,
  tasks: { plan: { version: 0, approved: 0 }, tasks: [] },
  agents: [{ name: "build", start: "approve" }, { name: "plan", start: "auto" }],
  ...o,
});

describe("the tracker", () => {
  const running = { id: "t1", agent: "build", instructions: "", criteria: [], state: "running" as const, summary: "", startedAt: 1 };
  const plan = (version: number, approved: number, ran = false) => ({ plan: { version, approved }, tasks: ran ? [running] : [] });
  const sent = { started: true, briefSubmitted: "# Brief\n" };

  it("points at the step that needs attention: brief, then plan, then review", () => {
    expect(currentStep(null)).toBe("brief");
    expect(currentStep(flow())).toBe("brief");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Old\n" })), "a changed brief").toBe("brief");
    expect(currentStep(flow(sent)), "being planned").toBe("plan");
    expect(currentStep(flow({ ...sent, plan: "# Plan\n" })), "the plan doc, no tasks yet").toBe("plan");
    expect(currentStep(flow({ ...sent, tasks: plan(1, 0) })), "waiting for you").toBe("plan");
    expect(currentStep(flow({ ...sent, tasks: plan(1, 1) })), "approved, not started").toBe("plan");
    expect(currentStep(flow({ ...sent, tasks: plan(1, 1, true) }))).toBe("review");
    expect(currentStep(flow({ ...sent, tasks: plan(2, 1, true) })), "a new version waits for you").toBe("plan");
    expect(currentStep(flow({ ...sent, doc: "# Notes\n" })), "a worker from before plans").toBe("review");
  });

  it("locks Review until the approved plan runs", () => {
    expect(stepLocked(flow(), "review")).toBe(true);
    expect(stepLocked(flow(), "plan")).toBe(false);
    expect(reviewOpen(flow({ ...sent, tasks: plan(1, 0, true) })), "research before approval").toBe(false);
    expect(reviewOpen(flow({ ...sent, tasks: plan(1, 1, true) }))).toBe(true);
    expect(reviewOpen(flow({ ...sent, doc: "# Notes\n", plan: "# Plan\n" })), "a plan doc is today's flow").toBe(false);
  });

  it("says where each step stands", () => {
    const f = flow({ ...sent, tasks: plan(3, 3, true), doc: "# New\n", seen: "# Old\n" });
    expect(VIEWS.map((v) => stepState(f, v))).toEqual([
      { text: "Submitted", done: true },
      { text: "Approved v3", done: true },
      { text: "New for you", done: false },
    ]);
    expect(VIEWS.map((v) => stepState(flow(), v).text)).toEqual(["Draft", "Not yet", "Once the plan runs"]);
    expect(stepState(flow({ ...sent, plan: "# Plan\n\nMore.\n", planSeen: "# Plan\n" }), "plan").text).toBe("New for you");
    expect(stepState(flow({ ...sent, tasks: plan(1, 0) }), "plan").text).toBe("Waiting for you");
    expect(stepState(flow({ ...sent, doc: "x", seen: "x" }), "review").text).toBe("Up to date");
  });

  it("shows the step you chose while it's open, else the current one; old views fall back", () => {
    expect(shownView(flow(), "plan")).toBe("plan");
    expect(shownView(flow(), "review"), "locked").toBe("brief");
    expect(shownView(flow(), undefined)).toBe("brief");
    expect(shownView(flow(), "session")).toBe("brief");
    expect(shownView(flow({ ...sent, doc: "x" }), "history")).toBe("review");
  });
});

describe("docThreads", () => {
  it("keeps each doc's threads apart", () => {
    const t = (id: string, doc: "doc.md" | "plan.md") => ({ id, doc, quote: "q", by: "you" as const, kind: "comment" as const, resolved: false, readonly: false, messages: [] });
    const f = flow({ threads: [t("a", "doc.md"), t("b", "plan.md")] });
    expect(docThreads(f, "plan.md").map((x) => x.id)).toEqual(["b"]);
    expect(openThreads(f)).toBe(1);
    expect(openThreads(f, "plan.md")).toBe(1);
  });
});

describe("briefChanged", () => {
  it("is true only for a submitted brief edited since", () => {
    expect(briefChanged(flow())).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Brief\n" }))).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Old\n" }))).toBe(true);
  });
});
