// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Flow, Item, Step } from "./lib/api";

const api = vi.hoisted(() => ({
  buildPlan: vi.fn(async () => ({ agent: "dk-x-plan", cwd: "/d" })),
  implement: vi.fn(async (_slug: string, _force?: boolean): Promise<{ openThreads: number; unsent: number } | null> => null),
  markSeen: vi.fn(async () => {}),
  saveDoc: vi.fn(async () => {}),
  prDocs: vi.fn(async (_slug: string, _pr: string): Promise<{ description: string | null; diff: string | null; review: string | null }> => ({ description: "# The PR", diff: "diff --git a/x.ts b/x.ts\n@@ -1 +1 @@\n-old\n+new\n", review: null })),
  requestReview: vi.fn(async () => "review" as const),
  syncNow: vi.fn(async () => {}),
  buildChanges: vi.fn(async () => "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new\n"),
  publish: vi.fn(async () => {}),
  addComment: vi.fn(async () => ({})),
  submitReview: vi.fn(async () => 1),
  discardUnsent: vi.fn(async () => 2),
  setStatus: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => ({ ask: vi.fn(async () => true) }));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));
vi.mock("./lib/ask", () => ask);
vi.mock("./Viewer", () => ({ DocView: ({ doc }: { doc: { content: string } }) => <div>source doc: {doc.content}</div> }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

import { ItemTab } from "./ItemTab";

const item: Item = {
  slug: "s-1",
  source: "gh",
  id: "o/r#1",
  title: "Fix login redirect",
  updatedAt: "",
  tags: { kind: "pr" },
  userTags: {},
  payload: null,
  status: "in_progress",
  sourceState: "open",
  session: null,
  docket: { name: "web", cwd: "/d", dirs: [] },
};
const flow = (o: Partial<Flow> = {}): Flow => ({ stage: "read", planLockedAt: null, plan: null, artifact: null, docs: {}, threads: [], ...o });

function tab(f: Flow | null, step: Step = "item", onStep = vi.fn(), it: Item = item) {
  const props = { item: it, flow: f, doc: { name: "doc.md", content: "the PR" }, step, onStep, states: [], onChat: () => {}, onSelect: () => {} };
  const r = render(<ItemTab {...props} />);
  return { onStep, rerender: (f2: Flow) => r.rerender(<ItemTab {...props} flow={f2} />) };
}

const stepButton = (name: RegExp) => screen.getByRole("button", { name });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ItemTab", () => {
  it("shows the PR first, with later steps greyed out until reached", () => {
    tab(flow());
    expect(screen.getByText("source doc: the PR")).toBeTruthy();
    expect((stepButton(/^(✓ ?)?PR/) as HTMLButtonElement).disabled).toBe(false);
    expect((stepButton(/^Build$/) as HTMLButtonElement).disabled).toBe(true);
    expect((stepButton(/^Review$/) as HTMLButtonElement).disabled).toBe(true);
    // Build's Plan and Artifact tabs only show inside Build.
    expect(screen.queryByRole("button", { name: /^Plan/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Build plan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Implement" })).toBeNull();
  });

  it("Build plan starts the planning session and moves to the Plan step", async () => {
    const { onStep } = tab(flow());
    fireEvent.click(screen.getByRole("button", { name: "Build plan" }));
    await waitFor(() => expect(onStep).toHaveBeenCalledWith("plan"));
    expect(api.buildPlan).toHaveBeenCalledWith("s-1");
  });

  it("the button follows the stage: Implement while planning, none once building", () => {
    tab(flow({ stage: "plan", plan: "# Plan" }), "plan");
    expect(screen.getByRole("button", { name: "Implement" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    cleanup();
    tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "plan");
    expect(screen.queryByRole("button", { name: "Implement" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Build plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByText(/Locked/)).toBeTruthy();
    expect(stepButton(/^(✓ ?)?Plan/).textContent).toContain("(locked)");
  });

  it("once built, Publish asks the build session for the pull request that takes it to Review", async () => {
    const issue = { ...item, tags: { kind: "issue", repo: "o/r", issue: "1" } };
    tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "artifact", vi.fn(), issue);
    expect((stepButton(/^Review$/) as HTMLButtonElement).disabled).toBe(true);
    expect(stepButton(/^Review$/).title).toContain("Publish");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith("s-1"));
    // Sync fetches the whole item from its source now, on any step.
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    await waitFor(() => expect(api.syncNow).toHaveBeenCalledWith("web", "gh"));
    cleanup();
    // With a pull request, Review is open and the buttons go.
    const prs = [{ number: 7, branch: "b", base: "main", author: "me", role: "author", state: "open", review: "", checks: "" }];
    tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "artifact", vi.fn(), { ...issue, payload: { prs } });
    expect((stepButton(/^Review/) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  });

  it("shows the build's changes under Build, to comment on before publishing", async () => {
    tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "build-changes");
    await waitFor(() => expect(screen.getByRole("region", { name: "a.ts" })).toBeTruthy());
    expect(api.buildChanges).toHaveBeenCalledWith("s-1");
    fireEvent.click(screen.getByRole("button", { name: "Comment on a.ts line 1" }));
    fireEvent.change(screen.getByPlaceholderText("Comment on this line…"), { target: { value: "why?" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(api.addComment).toHaveBeenCalledWith("s-1", { doc: "build.diff", quote: "new", body: "why?", pr: undefined, line: { path: "a.ts", side: "new", line: 1 } }),
    );
    cleanup();
    // Not before Implement: nothing is built yet.
    tab(flow({ stage: "plan", plan: "# Plan" }), "plan");
    expect(screen.queryByRole("button", { name: /^Changes/ })).toBeNull();
  });

  it("Implement asks first when the plan has open threads or unsent comments", async () => {
    api.implement.mockResolvedValueOnce({ openThreads: 2, unsent: 1 }).mockResolvedValueOnce(null);
    const { onStep } = tab(flow({ stage: "plan", plan: "# Plan" }), "plan");
    fireEvent.click(screen.getByRole("button", { name: "Implement" }));
    await waitFor(() => expect(onStep).toHaveBeenCalledWith("artifact"));
    expect(ask.ask).toHaveBeenCalledWith(expect.stringContaining("2 open threads and 1 unsent comment"), "Implement");
    expect(api.implement).toHaveBeenLastCalledWith("s-1", true);
  });

  it("Implement waits while the planning session is still working on the plan", () => {
    const working = [{ slug: "s-1", mode: "plan" as const, status: "working" as const }];
    const r = render(<ItemTab item={item} flow={flow({ stage: "plan", plan: "# Pla" })} doc={null} step="plan" onStep={() => {}} states={working} onChat={() => {}} onSelect={() => {}} />);
    const button = screen.getByRole("button", { name: "Implement" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("Claude is still working on the plan");
    r.rerender(<ItemTab item={item} flow={flow({ stage: "plan", plan: "# Plan" })} doc={null} step="plan" onStep={() => {}} states={[{ ...working[0], status: "idle" }]} onChat={() => {}} onSelect={() => {}} />);
    expect((screen.getByRole("button", { name: "Implement" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("stays put when you don't confirm", async () => {
    api.implement.mockResolvedValueOnce({ openThreads: 1, unsent: 0 });
    ask.ask.mockResolvedValueOnce(false);
    const { onStep } = tab(flow({ stage: "plan", plan: "# Plan" }), "plan");
    fireEvent.click(screen.getByRole("button", { name: "Implement" }));
    await waitFor(() => expect(ask.ask).toHaveBeenCalled());
    expect(api.implement).toHaveBeenCalledTimes(1);
    expect(onStep).not.toHaveBeenCalled();
  });

  it("never switches the step on its own when the flow changes", () => {
    const { onStep, rerender } = tab(flow({ stage: "plan", plan: "# Plan" }), "item");
    rerender(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }));
    expect(onStep).not.toHaveBeenCalled();
    expect(screen.getByText("source doc: the PR")).toBeTruthy();
  });

  it("marks steps with unread changes and open threads and questions", () => {
    const f = flow({
      stage: "build",
      plan: "# Plan",
      artifact: "# Built\nmore",
      docs: { "artifact.md": { seen: "# Built", authors: [] } },
      threads: [
        { id: "t1", doc: "artifact.md", quote: "x", by: "claude", kind: "question", pick: "A", resolved: false, readonly: false, messages: [] },
        { id: "t2", doc: "artifact.md", quote: "y", by: "you", kind: "comment", resolved: false, readonly: false, messages: [] },
        { id: "t3", doc: "plan.md", quote: "z", by: "you", kind: "comment", resolved: false, readonly: true, messages: [] },
      ],
    });
    // From outside, Build sums up its docs.
    tab(f, "item");
    const build = stepButton(/^Build/);
    expect(build.querySelector(".unread")).toBeTruthy();
    expect(build.textContent).toContain("💬1");
    expect(build.textContent).toContain("?1");
    cleanup();
    // Inside, each tab has its own.
    tab(f, "plan");
    const artifact = stepButton(/^Artifact/);
    expect(artifact.querySelector(".unread")).toBeTruthy();
    expect(artifact.textContent).toContain("💬1");
    expect(artifact.textContent).toContain("?1");
    expect(stepButton(/^(✓ ?)?Plan/).textContent).not.toContain("💬"), "read-only threads aren't open";
  });

  it("Build opens the doc the stage is on, and its tabs switch between them", () => {
    const { onStep } = tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "item");
    fireEvent.click(stepButton(/^Build/));
    expect(onStep).toHaveBeenLastCalledWith("artifact");
    cleanup();
    const second = tab(flow({ stage: "plan", plan: "# Plan" }), "item");
    fireEvent.click(stepButton(/^Build/));
    expect(second.onStep).toHaveBeenLastCalledWith("plan");
    cleanup();
    const third = tab(flow({ stage: "build", plan: "# Plan", artifact: "# Built" }), "artifact");
    fireEvent.click(stepButton(/^(✓ ?)?Plan/));
    expect(third.onStep).toHaveBeenLastCalledWith("plan");
  });

  it("a step not reached yet falls back to the item", () => {
    tab(flow(), "artifact");
    expect(screen.getByText("source doc: the PR")).toBeTruthy();
  });

  it("shows the selected PR, and lists the others to pick from", () => {
    const prs = [
      { number: 1, branch: "s1", base: "main", author: "me", role: "author", state: "open", review: "pending", checks: "" },
      { number: 2, branch: "s2", base: "s1", author: "me", role: "author", state: "open", review: "pending", checks: "" },
    ];
    const onPr = vi.fn();
    render(<ItemTab item={{ ...item, payload: { prs } }} flow={flow()} doc={null} step="item" onStep={() => {}} states={[]} onChat={() => {}} onSelect={() => {}} pr={2} onPr={onPr} />);
    const current = screen.getByRole("button", { name: /#2/ });
    expect(current.textContent).toContain("2 PRs");
    fireEvent.click(current);
    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(onPr).toHaveBeenCalledWith(1);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("a PR built elsewhere: Build is its description, Review its summary and changes", async () => {
    const prs = [{ number: 7, branch: "fix", base: "main", author: "lee", role: "reviewer", state: "open", review: "pending", checks: "" }];
    const it = { ...item, payload: { prs } };
    const { onStep } = tab(flow(), "summary", vi.fn(), it);
    // Nothing planned here: the PR is already at Review.
    expect((stepButton(/^(✓ ?)?Build/) as HTMLButtonElement).disabled).toBe(false);
    expect((stepButton(/^Review/) as HTMLButtonElement).getAttribute("aria-current")).toBe("step");
    await screen.findByText(/No summary yet/);
    fireEvent.click(screen.getByRole("button", { name: "Review PR" }));
    await waitFor(() => expect(api.requestReview).toHaveBeenCalledWith("s-1", "7"));
    await waitFor(() => expect(onStep).toHaveBeenCalledWith("changes"));
    expect(api.prDocs).toHaveBeenCalledWith("s-1", "7");
    // Build opens the PR's description; the Plan tab is greyed out.
    fireEvent.click(stepButton(/^(✓ ?)?Build/));
    expect(onStep).toHaveBeenLastCalledWith("description");
    cleanup();
    tab(flow(), "changes", vi.fn(), it);
    expect(await screen.findByText("x.ts")).toBeTruthy();
    expect(screen.getByText("new")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    await waitFor(() => expect(api.syncNow).toHaveBeenCalled());
  });

  it("with a summary, Review shows it and offers to review again", async () => {
    api.prDocs.mockResolvedValueOnce({ description: null, diff: null, review: "# What changed" });
    const prs = [{ number: 7, branch: "fix", base: "main", author: "lee", role: "reviewer", state: "open", review: "pending", checks: "" }];
    tab(flow(), "summary", vi.fn(), { ...item, payload: { prs } });
    expect(await screen.findByRole("heading", { name: "What changed" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review PR" }).title).toContain("again");
    // Reviewers post or ask Claude; approving needs no comments.
    fireEvent.click(screen.getByRole("button", { name: /^Submit review/ }));
    const dialog = screen.getByRole("dialog");
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["comment", "approve", "request_changes", "ask_agent"]);
    const submit = () => screen.getAllByRole("button", { name: "Submit" }).find((b) => dialog.contains(b))!;
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Approve/ }));
    fireEvent.click(submit());
    await waitFor(() => expect(api.submitReview).toHaveBeenCalledWith("s-1", "7", "approve", null));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("comments on a diff line, shows threads under their line, and authors get their own actions", async () => {
    const prs = [{ number: 7, branch: "fix", base: "main", author: "me", role: "author", state: "open", review: "pending", checks: "" }];
    const t = (id: string, line: number, quote: string) => ({
      id,
      doc: "changes.diff" as const,
      pr: "7",
      line: { path: "x.ts", side: "new" as const, line },
      quote,
      by: "you" as const,
      kind: "comment" as const,
      resolved: false,
      readonly: false,
      messages: [{ id: `m${id}`, author: "you" as const, body: `about ${quote}`, at: 0, state: "queued" as const }],
    });
    tab(flow({ threads: [t("t1", 9, "new"), t("t2", 3, "gone")] }), "changes", vi.fn(), { ...item, payload: { prs } });
    expect(await screen.findByText("about new")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Outdated comments" })).getByText("about gone")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Comment on x.ts line 1" }));
    fireEvent.change(screen.getByPlaceholderText("Comment on this line…"), { target: { value: "why?" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(api.addComment).toHaveBeenCalledWith("s-1", { doc: "changes.diff", quote: "new", body: "why?", pr: "7", line: { path: "x.ts", side: "new", line: 1 } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit review (2)…" }));
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["send_to_agent", "comment_on_pr"]);
    // Or throw them all away, after asking.
    ask.ask.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Discard all (2)" }));
    await waitFor(() => expect(ask.ask).toHaveBeenCalledWith(expect.stringContaining("2 unsent comments on #7"), "Discard"));
    expect(api.discardUnsent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard all (2)" }));
    await waitFor(() => expect(api.discardUnsent).toHaveBeenCalledWith("s-1", "7"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when every PR is merged or closed, but only you mark the item done", async () => {
    const pr = (number: number, state: string) => ({ number, branch: `b${number}`, base: "main", author: "me", role: "author", state, review: "", checks: "" });
    const open = flow({
      threads: [{ id: "t1", doc: "plan.md", quote: "x", by: "you", kind: "comment", resolved: false, readonly: false, messages: [] }],
    });
    tab(open, "summary", vi.fn(), { ...item, payload: { prs: [pr(7, "merged"), pr(8, "closed")] } });
    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("All its pull requests are merged or closed.");
    ask.ask.mockResolvedValueOnce(false);
    fireEvent.click(within(banner).getByRole("button", { name: "Mark done" }));
    await waitFor(() => expect(ask.ask).toHaveBeenCalledWith(expect.stringContaining("1 open thread"), "Mark done"));
    expect(api.setStatus).not.toHaveBeenCalled();
    fireEvent.click(within(banner).getByRole("button", { name: "Mark done" }));
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("s-1", "done"));
    cleanup();
    tab(flow(), "summary", vi.fn(), { ...item, status: "done", payload: { prs: [pr(7, "merged")] } });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    cleanup();
    tab(flow(), "summary", vi.fn(), { ...item, payload: { prs: [pr(7, "merged"), pr(8, "open")] } });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
