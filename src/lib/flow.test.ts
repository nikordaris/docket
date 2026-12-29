import { describe, expect, it } from "vitest";
import { briefChanged, currentStep, shownView, stepState, VIEWS } from "./flow";
import type { Flow } from "./api";

const flow = (o: Partial<Flow> = {}): Flow => ({
  started: false,
  doc: null,
  seen: null,
  authors: [],
  threads: [],
  brief: "# Brief\n",
  briefSubmitted: null,
  tasks: { plan: { version: 0, approved: 0 }, tasks: [] },
  agents: [{ name: "build", start: "approve" }, { name: "plan", start: "auto" }],
  ...o,
});

describe("the tracker", () => {
  const plan = (version: number, approved: number) => ({ plan: { version, approved }, tasks: [] });

  it("points at the step that needs attention: brief, then plan, then review", () => {
    expect(currentStep(null)).toBe("brief");
    expect(currentStep(flow())).toBe("brief");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Old\n" })), "a changed brief").toBe("brief");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Brief\n" })), "being planned").toBe("plan");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Brief\n", tasks: plan(2, 1) })), "waiting for you").toBe("plan");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Brief\n", tasks: plan(2, 2) }))).toBe("review");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Brief\n", doc: "# Notes\n" })), "a worker from before plans").toBe("review");
  });

  it("says where each step stands", () => {
    const f = flow({ started: true, briefSubmitted: "# Brief\n", tasks: plan(3, 3), doc: "# New\n", seen: "# Old\n" });
    expect(VIEWS.map((v) => stepState(f, v))).toEqual([
      { text: "Submitted", done: true },
      { text: "Approved v3", done: true },
      { text: "New for you", done: false },
    ]);
    expect(VIEWS.map((v) => stepState(flow(), v).text)).toEqual(["Draft", "Not yet", "Not yet"]);
    expect(stepState(flow({ started: true, tasks: plan(1, 0) }), "plan").text).toBe("Waiting for you");
    expect(stepState(flow({ started: true, doc: "x", seen: "x" }), "review").text).toBe("Up to date");
  });

  it("shows the step you chose, else the current one; old views fall back", () => {
    expect(shownView(flow(), "review")).toBe("review");
    expect(shownView(flow(), undefined)).toBe("brief");
    expect(shownView(flow(), "session")).toBe("brief");
    expect(shownView(flow({ started: true, briefSubmitted: "# Brief\n", doc: "x" }), "history")).toBe("review");
  });
});

describe("briefChanged", () => {
  it("is true only for a submitted brief edited since", () => {
    expect(briefChanged(flow())).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Brief\n" }))).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Old\n" }))).toBe(true);
  });
});
