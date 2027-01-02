import { describe, expect, it } from "vitest";
import type { AgentState, CodeState, Item, Progress, Status } from "./api";
import { attention, attentionDot, ATTENTION_LABEL } from "./attention";
import { progressOf } from "./flow";
import { emptyFlow } from "../mocks/fixtures";

const item = (status: Status = "in_progress") => ({ slug: "a", status }) as Item;
const none: Progress = { started: false, briefSubmitted: false, plan: false, doc: false, approved: false, accepted: false };
const briefed: Progress = { ...none, started: true, briefSubmitted: true };
const planned: Progress = { ...briefed, plan: true };
const built: Progress = { ...planned, approved: true, doc: true };
const accepted: Progress = { ...built, accepted: true };
const st = (status: AgentState["status"], s: Partial<AgentState> = {}): AgentState => ({ agent: "dk-a", slug: "a", status, ...s });

describe("attention", () => {
  it("is nothing before the work starts", () => {
    expect(attention(item("triage"), none, [])).toBeNull();
    expect(attention(item(), null, [])).toBeNull();
  });

  it("is done when you set the item done or declined, whatever else", () => {
    expect(attention(item("done"), built, [st("blocked")])).toBe("done");
    expect(attention(item("declined"), none, [])).toBe("done");
  });

  it("needs you when a session waits on a dialog, even a task's, before anything else", () => {
    expect(attention(item(), accepted, [st("blocked")])).toBe("needs_you");
    expect(attention(item(), built, [st("working"), st("blocked", { agent: "dk-a-build", task: "build" })])).toBe("needs_you");
  });

  it("is running while a session works", () => {
    expect(attention(item(), briefed, [st("working")])).toBe("running");
    expect(attention(item(), planned, [st("working")])).toBe("running");
    expect(attention(item(), accepted, [st("working")])).toBe("running");
  });

  it("ignores other items' sessions", () => {
    expect(attention(item(), built, [st("working", { slug: "b" })])).toBe("verify");
  });

  it("needs you to approve a presented plan", () => {
    expect(attention(item(), planned, [st("idle")])).toBe("needs_you");
  });

  it("is ready to verify once Claude stops building", () => {
    expect(attention(item(), built, [st("idle")])).toBe("verify");
    expect(attention(item(), { ...briefed, doc: true }, [])).toBe("verify");
  });

  it("is blocked externally once you accept the work, until you set it done", () => {
    expect(attention(item(), accepted, [st("idle")])).toBe("blocked");
    expect(attention(item(), accepted, [])).toBe("blocked");
  });

  it("needs you when the work started but nothing runs and nothing waits for review", () => {
    expect(attention(item(), briefed, [])).toBe("needs_you");
    expect(attention(item(), { ...planned, approved: true }, [st("idle")])).toBe("needs_you");
  });

  it("has a label and a dot for each", () => {
    expect(ATTENTION_LABEL.verify).toBe("Ready to verify");
    expect(attentionDot("running")).toBe("busy pulse");
    expect(attentionDot("needs_you")).toBe("err");
    expect(attentionDot("blocked")).toBe("paused");
  });
});

describe("progressOf", () => {
  it("reads the same progress from a flow", () => {
    expect(progressOf(emptyFlow())).toEqual(none);
    const f = { ...emptyFlow(), started: true, briefSubmitted: "x", plan: "p", mode: "acceptEdits", doc: "d", accepted: true };
    expect(progressOf(f)).toEqual(accepted);
  });
});

describe("attention with code", () => {
  const code = (ci: "failing" | "pending"): CodeState => ({
    branch: "b", worktree: true, local: true, upstream: "origin/b", ahead: 0, behind: 0, behindBase: 0, uncommitted: 0,
    stale: false, changedAt: 0,
    prs: [{ number: 4, repo: "o/n", title: "", url: "", state: "open", mergeable: "clean", newComments: 0, ci: { state: ci, failing: [] } }],
  });
  /** The same cases as `attention_and_step_match_the_side_panel` in `flow.rs`. */
  it("needs you when the code does, after dialogs, running sessions and the plan", () => {
    expect(attention(item(), accepted, [], code("failing"))).toBe("needs_you");
    expect(attention(item(), built, [st("idle")], code("failing"))).toBe("needs_you");
    expect(attention(item(), accepted, [st("working")], code("failing"))).toBe("running");
    expect(attention(item(), accepted, [], code("pending"))).toBe("blocked");
    expect(attention(item(), built, [], code("pending"))).toBe("verify");
    expect(attention(item("done"), accepted, [], code("failing"))).toBe("done");
    expect(attention(item("triage"), none, [], code("failing"))).toBeNull();
  });
});
