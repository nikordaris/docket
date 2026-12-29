// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AgentState, Flow, Item, Version } from "./lib/api";
import type { View } from "./lib/flow";
import { ORCHESTRATOR, type PanelTarget } from "./lib/panel";

const versions: Version[] = [
  { id: "b".repeat(40), author: "you", at: 200, summary: "Edited the doc" },
  { id: "a".repeat(40), author: "claude", at: 100, summary: "Wrote the plan" },
];
const api = vi.hoisted(() => ({
  startItem: vi.fn(async () => ({ agent: "dk-x", cwd: "/d" })),
  submitBrief: vi.fn(async () => ({ agent: "dk-x", cwd: "/d" })),
  saveBrief: vi.fn(async () => {}),
  submitPlan: vi.fn(async (_slug: string, a: string) => a === "clear-accept-edits"),
  keepPlanning: vi.fn(async () => {}),
  acceptWork: vi.fn(async () => {}),
  keepBuilding: vi.fn(async () => 1),
  markSeen: vi.fn(async () => {}),
  saveDoc: vi.fn(async () => {}),
  docHistory: vi.fn(async (): Promise<Version[]> => []),
  docVersion: vi.fn(async () => "# Plan\n\nThe first draft.\n"),
  restoreDoc: vi.fn(async () => {}),
}));
const ask = vi.hoisted(() => ({ ask: vi.fn(async () => true) }));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));
vi.mock("./lib/ask", () => ask);
vi.mock("./Viewer", () => ({ DocView: ({ doc }: { doc: { content: string } }) => <div>source doc: {doc.content}</div> }));
const openUrl = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl }));

import { ItemTab } from "./ItemTab";
import { SessionsMenu } from "./SessionTree";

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
const flow = (o: Partial<Flow> = {}): Flow => ({
  started: false,
  doc: null,
  seen: null,
  authors: [],
  plan: null,
  planSeen: null,
  planAuthors: [],
  threads: [],
  brief: "# Fix login redirect\n\nUsers land on /home.\n",
  briefSubmitted: null,
  mode: null,
  accepted: false,
  docEdited: false,
  ...o,
});

function tab(f: Flow | null, view?: View, states: AgentState[] = [], shown: PanelTarget = ORCHESTRATOR) {
  const onView = vi.fn();
  const onShow = vi.fn();
  const onChanged = vi.fn();
  const onRestarted = vi.fn();
  const props = { item, flow: f, view, onView, states, shown, onShow, onChanged, onRestarted };
  const r = render(<ItemTab {...props} />);
  return { onView, onShow, onChanged, onRestarted, rerender: (f2: Flow) => r.rerender(<ItemTab {...props} flow={f2} />) };
}

const WORKER: PanelTarget = { kind: "worker", slug: "s-1" };

const viewButton = (name: RegExp) => screen.getByRole("button", { name });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ItemTab", () => {
  it("links to where the item came from, left of the steps, as GH:#1", () => {
    render(
      <ItemTab item={{ ...item, tags: { url: "https://github.com/o/r/issues/1" } }} flow={flow()} view={undefined} onView={vi.fn()} states={[]} shown={ORCHESTRATOR} onShow={vi.fn()} onChanged={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "GH:#1" }));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/r/issues/1");
  });

  it("tracks Brief → Plan → Review, opening on the brief until the session starts", () => {
    tab(flow());
    expect(screen.getByRole("navigation", { name: "Item progress" }).textContent).toBe("GH:#11BriefDraft2PlanNot yet3ReviewOnce you approve the planHistory");
    expect((viewButton(/Review/) as HTMLButtonElement).disabled).toBe(true);
    expect(viewButton(/Brief/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Brief/).closest("li")?.className).toContain("current");
    expect(screen.getByText("Users land on /home.")).toBeTruthy();
    expect(screen.getByText(/Claude starts planning when you submit the brief/)).toBeTruthy();
    expect(screen.queryByText(/Claude is/)).toBeNull();
    expect(screen.getByText("Not started")).toBeTruthy();
  });

  it("Submit brief starts the item's worker with the brief, and moves on to the plan", async () => {
    const { onChanged, onView } = tab(flow());
    expect(screen.getAllByRole("button", { name: "Submit brief" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Submit brief" }));
    await waitFor(() => expect(api.submitBrief).toHaveBeenCalledWith("s-1", "# Fix login redirect\n\nUsers land on /home.\n"));
    expect(onChanged).toHaveBeenCalled();
    await waitFor(() => expect(onView).toHaveBeenCalledWith("plan"));
  });

  it("offers Submit brief from the other steps before the worker starts", async () => {
    tab(flow(), "plan");
    expect(screen.getByText(/The plan shows here once you submit the brief/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Submit brief" }));
    await waitFor(() => expect(api.submitBrief).toHaveBeenCalledWith("s-1", "# Fix login redirect\n\nUsers land on /home.\n"));
  });

  it("once submitted, sends only a changed brief, and marks the change", async () => {
    const submitted = "# Fix login redirect\n\nUsers land on /home.\n";
    tab(flow({ started: true, briefSubmitted: submitted }), "brief");
    expect(screen.getByText("Submitted to Claude.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit brief" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    tab(flow({ started: true, briefSubmitted: submitted, brief: submitted + "\nKeep the query string.\n" }), "brief");
    expect(screen.getByText("Changed since you submitted it.")).toBeTruthy();
    expect(viewButton(/Brief/).textContent).toContain("Changed");
    expect(screen.getByText("Keep the query string.").closest(".changed")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Submit brief" }));
    await waitFor(() => expect(api.submitBrief).toHaveBeenCalled());
  });

  it("edits the brief in an editor, with nothing to save until it changes", () => {
    tab(flow(), "brief");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Users land on /home.")).toBeTruthy();
  });

  it("says what the item needs from you: approving the plan, verifying what was built, or nothing past Accept", () => {
    tab(flow({ started: true, briefSubmitted: "x", brief: "x", plan: "# Plan\n" }), undefined, [{ agent: "dk-1", slug: "s-1", status: "idle" }]);
    expect(document.querySelector(".item-status")?.textContent).toBe("Needs you");
    cleanup();
    tab(flow({ started: true, briefSubmitted: "x", plan: "# Plan\n", mode: "acceptEdits", doc: "# Built\n" }), undefined, [{ agent: "dk-1", slug: "s-1", status: "idle" }]);
    expect(document.querySelector(".item-status")?.textContent).toBe("Ready to verify");
    cleanup();
    tab(flow({ started: true, briefSubmitted: "x", plan: "# Plan\n", mode: "acceptEdits", doc: "# Built\n", accepted: true }));
    expect(document.querySelector(".item-status")?.textContent).toBe("Blocked externally");
  });

  it("once started, says what the session is doing, and moves on to the plan", () => {
    tab(flow({ started: true, briefSubmitted: "x", brief: "x" }), undefined, [{ agent: "dk-1", slug: "s-1", status: "working" }]);
    expect(screen.queryByRole("button", { name: "Submit brief" })).toBeNull();
    expect(screen.getByText("Running")).toBeTruthy();
    expect(viewButton(/Brief/).textContent).toBe("✓BriefSubmitted");
    expect(viewButton(/Plan/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Plan/).textContent).toContain("Planning");
  });

  it("shows the doc of a worker from before plans, marked with what's new and what's open", () => {
    const q = { id: "t2", doc: "doc.md" as const, quote: "x", by: "claude" as const, kind: "question" as const, resolved: false, readonly: false, messages: [] };
    const c = { ...q, id: "t3", by: "you" as const, kind: "comment" as const };
    tab(flow({ started: true, doc: "# Plan\n\nNew line.\n", seen: "# Plan\n", threads: [q, c] }));
    const doc = viewButton(/Review/);
    expect(doc.getAttribute("aria-current")).toBe("page");
    expect(doc.textContent).toContain("New for you");
    expect(doc.textContent).toContain("💬1");
    expect(doc.textContent).toContain("?1");
    expect(screen.getByText("New line.")).toBeTruthy();
  });

  const planned = flow({ started: true, briefSubmitted: "# Fix login redirect\n\nUsers land on /home.\n", plan: "# Plan\n\nUse middleware.\n", planSeen: "# Plan\n\nUse middleware.\n" });

  it("shows the plan Claude presented, waiting for you, with its own threads", () => {
    const thread = (id: string, doc: "plan.md" | "doc.md", quote: string) => ({ id, doc, quote, by: "you" as const, kind: "comment" as const, resolved: false, readonly: false, messages: [] });
    const text = "# Plan\n\nUse middleware.\n\nA token bucket.\n";
    tab({ ...planned, plan: text, planSeen: "# Plan\n", threads: [thread("t8", "plan.md", "A token bucket."), thread("t9", "doc.md", "Elsewhere")] }, "plan");
    expect(viewButton(/Plan/).textContent).toContain("Waiting for you");
    expect(viewButton(/Plan/).closest("li")?.className).toContain("current");
    expect(screen.getByText(/Claude's plan is waiting for you/)).toBeTruthy();
    expect(screen.getByText("Use middleware.").closest(".changed")).not.toBeNull();
    expect(viewButton(/Plan/).textContent).toContain("💬1");
    expect(within(screen.getByRole("complementary", { name: "Comments" })).getByText(/A token bucket/)).toBeTruthy();
    expect(screen.queryByText(/Elsewhere/), "the item doc's threads stay with it").toBeNull();
    expect(api.markSeen).toHaveBeenCalledWith("s-1", "plan.md");
  });

  it("keeps Review locked until you approve the plan", () => {
    tab(planned, "review");
    expect(viewButton(/Plan/).getAttribute("aria-current")).toBe("page");
    const review = viewButton(/Review/) as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    expect(review.textContent).toContain("Once you approve the plan");
    cleanup();
    tab({ ...planned, mode: "acceptEdits" }, "review");
    expect(viewButton(/Review/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Review/).textContent).toContain("Not yet");
  });

  it("approves in one click with Claude's first choice, named on the button", async () => {
    const { onChanged, onRestarted, onView } = tab(planned, "plan");
    fireEvent.click(screen.getByRole("button", { name: "Yes, auto-accept edits" }));
    await waitFor(() => expect(api.submitPlan).toHaveBeenCalledWith("s-1", "accept-edits"));
    expect(onChanged).toHaveBeenCalled();
    expect(onRestarted).not.toHaveBeenCalled();
    expect(onView).toHaveBeenCalledWith("review");
  });

  it("offers Claude's other choices, in its words, and keep planning, which sends your comments", async () => {
    const unsent = { id: "t1", doc: "plan.md" as const, quote: "Use middleware.", by: "you" as const, kind: "comment" as const, resolved: false, readonly: false, messages: [{ id: "m1", author: "you" as const, body: "Split it in two.", at: 0, state: "queued" as const }] };
    tab({ ...planned, threads: [unsent] }, "plan");
    expect(screen.getByText("No, keep planning sends them")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Submit \(/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Other ways to approve the plan" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.querySelector(".split-label")?.textContent)).toEqual([
      "Yes, auto-accept edits",
      "Yes, manually approve edits",
      "Yes, clear context and auto-accept edits",
      "No, keep planning",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: /manually approve edits/ }));
    await waitFor(() => expect(api.submitPlan).toHaveBeenCalledWith("s-1", "manual-edits"));
    fireEvent.click(screen.getByRole("button", { name: "Other ways to approve the plan" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /No, keep planning.*Sends your comment/ }));
    await waitFor(() => expect(api.keepPlanning).toHaveBeenCalledWith("s-1"));
  });

  it("keeps planning only once you've commented on what to change", () => {
    tab(planned, "plan");
    fireEvent.click(screen.getByRole("button", { name: "Other ways to approve the plan" }));
    const keep = screen.getByRole("menuitem", { name: /No, keep planning/ }) as HTMLButtonElement;
    expect(keep.disabled).toBe(true);
    expect(keep.textContent).toContain("Comment on the plan first");
  });

  it("shows Claude planning, then building, and the review waiting for you once it stops", () => {
    const working: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "working" }];
    const idle: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "idle" }];
    tab(planned, "plan", working);
    expect(screen.getByText(/Claude is planning/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yes, auto-accept edits" }), "no approving mid-revision").toBeNull();
    cleanup();
    const built = { ...planned, mode: "acceptEdits", doc: "# Built\n\nA queue.\n", seen: "# Built\n\nA queue.\n" };
    tab(built, "review", working);
    expect(viewButton(/Plan/).textContent).toContain("Approved");
    expect(viewButton(/Review/).textContent).toContain("Building");
    expect(viewButton(/Review/).querySelector(".pulse")).not.toBeNull();
    expect(screen.getByText(/Claude is building the plan/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    cleanup();
    tab(built, "review", idle);
    expect(viewButton(/Review/).textContent).toContain("Waiting for you");
    expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
  });

  it("accepts what was built, or keeps building with your comments and edits", async () => {
    const idle: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "idle" }];
    const built = { ...planned, mode: "acceptEdits", doc: "# Built\n\nA queue.\n", seen: "# Built\n\nA queue.\n" };
    const { onChanged } = tab(built, "review", idle);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to finish the review" }));
    const keep = screen.getByRole("menuitem", { name: /No, keep building/ }) as HTMLButtonElement;
    expect(keep.disabled).toBe(true);
    expect(keep.textContent).toContain("Comment on the doc or edit it first");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(api.acceptWork).toHaveBeenCalledWith("s-1"));
    expect(onChanged).toHaveBeenCalled();
    cleanup();
    tab({ ...built, docEdited: true }, "review", idle);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to finish the review" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /No, keep building.*your edits to the doc/ }));
    await waitFor(() => expect(api.keepBuilding).toHaveBeenCalledWith("s-1"));
    cleanup();
    tab({ ...built, accepted: true }, "review", idle);
    expect(viewButton(/Review/).textContent).toBe("✓ReviewAccepted");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    // Accepted, you can still have Claude publish it: Docket can't tell whether that worked.
    expect(screen.getByRole("button", { name: "Publish" })).toBeTruthy();
  });

  it("has nothing to submit once the plan is approved, or before there is one", () => {
    tab({ ...planned, mode: "default" }, "plan");
    expect(screen.getByText(/You approved the plan: Claude builds it and asks before each edit/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yes, auto-accept edits" })).toBeNull();
    expect(viewButton(/Plan/).textContent).toBe("✓PlanApproved");
    // An approved plan is read-only, and so is the brief it came from.
    expect(screen.getByText(/Read-only: you approved it/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    cleanup();
    tab(planned, "brief");
    expect(screen.getByText(/read-only now: Start over to change it/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit brief" })).toBeNull();
    cleanup();
    tab(flow({ started: true, briefSubmitted: "# B\n", brief: "# B\n" }), "plan");
    expect(screen.getByText(/Claude is planning/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yes, auto-accept edits" })).toBeNull();
  });

  it("lists the item's sessions in the Claude panel's switcher, and shows the one picked", () => {
    const states: AgentState[] = [
      { agent: "dk-1", slug: "s-1", status: "working" },
      { agent: "dk-1-plan", slug: "s-1", task: "plan", status: "blocked" },
      { agent: "dk-2", slug: "other", status: "idle" },
    ];
    const onShow = vi.fn();
    render(<SessionsMenu item={item} states={states} shown={WORKER} onShow={onShow} />);
    const toggle = screen.getByRole("button", { name: /Sessions \(2\)/ });
    expect(toggle.querySelector(".dot.err")).not.toBeNull();
    fireEvent.click(toggle);
    const worker = screen.getByRole("button", { name: /Worker/ });
    expect(worker.getAttribute("aria-current")).toBe("true");
    const plan = screen.getByRole("button", { name: /plan/ });
    expect(plan.closest("ul")?.closest("li")?.contains(worker)).toBe(true);
    expect(plan.textContent).toContain("waiting on you");
    fireEvent.click(plan);
    expect(onShow).toHaveBeenCalledWith({ kind: "task", slug: "s-1", agent: "dk-1-plan", task: "plan" });
    expect(screen.queryByRole("button", { name: /Worker/ })).toBeNull();
  });

  it("offers to open the worker when no session runs", () => {
    const onShow = vi.fn();
    render(<SessionsMenu item={item} states={[]} shown={ORCHESTRATOR} onShow={onShow} />);
    fireEvent.click(screen.getByRole("button", { name: "Sessions" }));
    expect(screen.getByText("No Claude session is running for this item.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open the session in the Claude panel" }));
    expect(onShow).toHaveBeenCalledWith(WORKER);
  });

  it("offers Answer while the worker waits on a dialog, which shows it in the panel", () => {
    const blocked: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "blocked" }];
    const { onShow } = tab(flow({ started: true, doc: "# Plan\n" }), "review", blocked);
    expect(screen.getByText("Needs you")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    expect(onShow).toHaveBeenCalledWith(WORKER, { answer: true });
    cleanup();
    tab(flow({ started: true, doc: "# Plan\n" }), "review", blocked, WORKER);
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
  });

  it("offers Answer for a task waiting on a dialog, which opens it to type into, and says why", () => {
    const states: AgentState[] = [
      { agent: "dk-1", slug: "s-1", status: "working" },
      { agent: "dk-1-plan", slug: "s-1", task: "plan", status: "blocked", kind: "permission", msg: "Allow gh api?" },
    ];
    const { onShow } = tab(flow({ started: true, doc: "# Plan\n" }), "review", states, WORKER);
    expect(document.querySelector(".item-reason")?.textContent).toBe("plan: Allow gh api?");
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    expect(onShow).toHaveBeenCalledWith({ kind: "task", slug: "s-1", agent: "dk-1-plan", task: "plan" }, { answer: true });
  });

  it("never switches the step on its own when the docs change", () => {
    const { onView, rerender } = tab(flow(), "brief");
    rerender(flow({ started: true, doc: "# Plan\n" }));
    expect(onView).not.toHaveBeenCalled();
    expect(viewButton(/Brief/).getAttribute("aria-current")).toBe("page");
  });

  const showHistory = () => fireEvent.click(screen.getByRole("button", { name: "History" }));

  it("lists the review doc's versions and restores one as a new version", async () => {
    api.docHistory.mockResolvedValue(versions);
    const { onChanged } = tab(flow({ started: true, doc: "# Plan\n\nThe second draft.\n" }), "review");
    showHistory();
    await screen.findByText("Wrote the plan");
    expect(api.docHistory).toHaveBeenCalledWith("s-1", "doc.md");
    expect(screen.getByText(/current/)).toBeTruthy();
    fireEvent.click(screen.getByText("Wrote the plan"));
    await screen.findByText("The first draft.");
    expect(api.docVersion).toHaveBeenCalledWith("s-1", "a".repeat(40), "doc.md");
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    await waitFor(() => expect(api.restoreDoc).toHaveBeenCalledWith("s-1", "a".repeat(40), "doc.md"));
    expect(onChanged).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "History" }).getAttribute("aria-pressed")).toBe("false"));
  });

  it("offers no restore for the current version", async () => {
    api.docHistory.mockResolvedValue(versions);
    tab(flow({ started: true, doc: "x" }), "review");
    showHistory();
    fireEvent.click(await screen.findByText("Edited the doc"));
    await screen.findByText("The current version.");
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
  });

  it("gives the brief its own history", async () => {
    api.docHistory.mockResolvedValue([{ id: "c".repeat(40), author: "you", at: 100, summary: "Started the brief from the item" }]);
    tab(flow(), "brief");
    showHistory();
    await screen.findByText("Started the brief from the item");
    expect(api.docHistory).toHaveBeenCalledWith("s-1", "brief.md");
  });

  it("gives the plan doc its own history", async () => {
    api.docHistory.mockResolvedValue([
      { id: "e".repeat(40), author: "you", at: 200, summary: "Edited the plan" },
      { id: "d".repeat(40), author: "claude", at: 100, summary: "Wrote the plan" },
    ]);
    api.docVersion.mockResolvedValue("# Plan\n\nThe first plan.\n");
    tab({ ...planned, plan: "# Plan\n\nThe plan now.\n" }, "plan");
    showHistory();
    fireEvent.click(await screen.findByText("Wrote the plan"));
    expect(api.docHistory).toHaveBeenCalledWith("s-1", "plan.md");
    await screen.findByText("The first plan.");
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    await waitFor(() => expect(api.restoreDoc).toHaveBeenCalledWith("s-1", "d".repeat(40), "plan.md"));
  });

  it("leaves history when you pick another step", async () => {
    api.docHistory.mockResolvedValue([]);
    const { onView } = tab(flow({ started: true, doc: "x" }), "review");
    showHistory();
    await screen.findByText(/No versions yet/);
    fireEvent.click(viewButton(/Brief/));
    expect(onView).toHaveBeenCalledWith("brief");
    expect(screen.getByRole("button", { name: "History" }).getAttribute("aria-pressed")).toBe("false");
  });
});
