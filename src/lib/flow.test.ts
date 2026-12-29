import { describe, expect, it } from "vitest";
import { awaitingApproval, awaitingReview, briefChanged, currentStep, docThreads, openThreads, reviewOpen, shownView, stepLocked, stepState, VIEWS } from "./flow";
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
  mode: null,
  accepted: false,
  docEdited: false,
  ...o,
});

describe("the tracker", () => {
  const sent = { started: true, briefSubmitted: "# Brief\n" };
  const planned = { ...sent, plan: "# Plan\n" };

  it("points at the step that needs attention: brief, then plan, then review", () => {
    expect(currentStep(null)).toBe("brief");
    expect(currentStep(flow())).toBe("brief");
    expect(currentStep(flow({ started: true, briefSubmitted: "# Old\n" })), "a changed brief").toBe("brief");
    expect(currentStep(flow(sent)), "being planned").toBe("plan");
    expect(currentStep(flow(planned)), "waiting for you").toBe("plan");
    expect(currentStep(flow({ ...planned, mode: "acceptEdits" })), "approved").toBe("review");
    expect(currentStep(flow({ ...sent, doc: "# Notes\n" })), "a session from before plans").toBe("review");
  });

  it("locks Review until you approve the plan", () => {
    expect(stepLocked(flow(), "review")).toBe(true);
    expect(stepLocked(flow(), "plan")).toBe(false);
    expect(reviewOpen(flow(planned))).toBe(false);
    expect(reviewOpen(flow({ ...planned, mode: "default" }))).toBe(true);
    expect(reviewOpen(flow({ ...sent, doc: "# Notes\n", plan: "# Plan\n" })), "a plan doc is today's flow").toBe(false);
  });

  it("says where each step stands", () => {
    const f = flow({ ...planned, mode: "acceptEdits", doc: "# New\n", seen: "# Old\n" });
    expect(VIEWS.map((v) => stepState(f, v))).toEqual([
      { text: "Submitted", done: true, busy: false },
      { text: "Approved", done: true, busy: false },
      { text: "Waiting for you", done: false, busy: false },
    ]);
    expect(VIEWS.map((v) => stepState(flow(), v).text)).toEqual(["Draft", "Not yet", "Once you approve the plan"]);
    expect(stepState(flow(sent), "plan").text).toBe("Being planned");
    expect(stepState(flow(planned), "plan").text).toBe("Waiting for you");
    expect(awaitingApproval(flow(planned))).toBe(true);
    expect(awaitingApproval(flow({ ...planned, mode: "acceptEdits" }))).toBe(false);
    expect(stepState(flow({ ...sent, doc: "x", seen: "x" }), "review").text).toBe("Up to date");
  });

  it("says Claude is planning, then building, from the session's status, and the review waits for you", () => {
    expect(stepState(flow(sent), "plan", "working")).toEqual({ text: "Planning", done: false, busy: true });
    expect(stepState(flow(planned), "plan", "working").text, "revising").toBe("Planning");
    const approved = flow({ ...planned, mode: "acceptEdits" });
    expect(stepState(approved, "plan", "working")).toEqual({ text: "Approved", done: true, busy: false });
    expect(stepState(approved, "review", "working")).toEqual({ text: "Building", done: false, busy: true });
    expect(stepState(approved, "review", "idle").text, "nothing built yet").toBe("Not yet");
    const built = flow({ ...planned, mode: "acceptEdits", doc: "# Built\n" });
    expect(awaitingReview(built, "working")).toBe(false);
    expect(awaitingReview(built, "idle")).toBe(true);
    expect(stepState(built, "review", "idle").text).toBe("Waiting for you");
    // A tool use to allow is a pause in the build, not the end of it: nothing to review yet.
    expect(awaitingReview(built, "blocked")).toBe(false);
    expect(stepState(built, "review", "blocked")).toEqual({ text: "Building", done: false, busy: false });
    expect(awaitingReview(built, null), "the session ended").toBe(true);
    const accepted = flow({ ...built, accepted: true });
    expect(awaitingReview(accepted, "idle")).toBe(false);
    expect(stepState(accepted, "review", "idle")).toEqual({ text: "Accepted", done: true, busy: false });
    // Accept tells the session, which publishes the work by default.
    expect(stepState(accepted, "review", "working")).toEqual({ text: "Publishing", done: true, busy: true });
    expect(stepState(accepted, "review", "blocked").text, "a push to allow").toBe("Publishing");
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
