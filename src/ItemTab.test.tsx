// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AgentState, Flow, Item, Task, Version } from "./lib/api";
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
  submitPlan: vi.fn(async () => {}),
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
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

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
  tasks: { plan: { version: 0, approved: 0 }, tasks: [] },
  agents: [{ name: "build", start: "approve" }, { name: "plan", start: "auto" }],
  ...o,
});

function tab(f: Flow | null, view?: View, states: AgentState[] = [], shown: PanelTarget = ORCHESTRATOR) {
  const onView = vi.fn();
  const onShow = vi.fn();
  const onChanged = vi.fn();
  const props = { item, flow: f, view, onView, states, shown, onShow, onChanged };
  const r = render(<ItemTab {...props} />);
  return { onView, onShow, onChanged, rerender: (f2: Flow) => r.rerender(<ItemTab {...props} flow={f2} />) };
}

const WORKER: PanelTarget = { kind: "worker", slug: "s-1" };

const viewButton = (name: RegExp) => screen.getByRole("button", { name });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ItemTab", () => {
  it("tracks Brief → Plan → Review, opening on the brief until the worker starts", () => {
    tab(flow());
    expect(screen.getByRole("navigation", { name: "Item progress" }).textContent).toBe("1BriefDraft2PlanNot yet3ReviewOnce the plan runsHistory");
    expect((viewButton(/Review/) as HTMLButtonElement).disabled).toBe(true);
    expect(viewButton(/Brief/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Brief/).closest("li")?.className).toContain("current");
    expect(screen.getByText("Users land on /home.")).toBeTruthy();
    expect(screen.getByText(/the worker starts when you submit the brief/)).toBeTruthy();
    expect(screen.queryByText(/Claude is/)).toBeNull();
  });

  it("Submit brief starts the item's worker with the brief", async () => {
    const { onChanged } = tab(flow());
    expect(screen.getAllByRole("button", { name: "Submit brief" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Submit brief" }));
    await waitFor(() => expect(api.submitBrief).toHaveBeenCalledWith("s-1", "# Fix login redirect\n\nUsers land on /home.\n"));
    expect(onChanged).toHaveBeenCalled();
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
    expect(screen.getByText("Submitted to the worker.")).toBeTruthy();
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

  it("once started, says what the session is doing, and moves on to the plan", () => {
    tab(flow({ started: true, briefSubmitted: "x", brief: "x" }), undefined, [{ agent: "dk-1", slug: "s-1", status: "working" }]);
    expect(screen.queryByRole("button", { name: "Submit brief" })).toBeNull();
    expect(screen.getByText("Claude is working")).toBeTruthy();
    expect(viewButton(/Brief/).textContent).toBe("✓BriefSubmitted");
    expect(viewButton(/Plan/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Plan/).textContent).toContain("Being planned");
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

  const task = (id: string, agent: string, state: Task["state"], dependsOn: string[] = []): Task => ({
    id,
    agent,
    instructions: `${agent} ${id}: do the work.`,
    criteria: [`criterion of ${id}`],
    dependsOn,
    state,
    summary: "",
    startedAt: 0,
  });
  const planned = flow({
    started: true,
    tasks: {
      plan: { version: 2, approved: 1, by: "claude" },
      tasks: [task("t1", "plan", "done"), task("t2", "build", "planned", ["t1"]), task("t3", "build", "planned", ["t1"])],
    },
  });

  it("shows the worker plan as an outline: title, agent and start policy, details on a click", () => {
    tab(planned, "plan");
    expect(viewButton(/Plan/).textContent).toContain("Waiting for you");
    expect(viewButton(/Plan/).closest("li")?.className).toContain("current");
    expect(screen.getByText(/Version 2, by the worker, is waiting for you/)).toBeTruthy();
    const t2 = screen.getByRole("region", { name: "Task t2" });
    expect(t2.textContent).toContain("build");
    expect(t2.textContent).toContain("asks you first");
    expect(t2.textContent).toContain("build t2: do the work.");
    expect(t2.textContent).not.toContain("criterion of t2");
    fireEvent.click(within(t2).getByRole("button", { expanded: false }));
    expect(t2.textContent).toContain("criterion of t2");
    expect(screen.getByRole("region", { name: "Task t1" }).closest("li")?.contains(t2), "t2 sits under the task it waits for").toBe(true);
  });

  it("leaves research the worker ran outside the plan out of the tree", () => {
    tab({ ...planned, tasks: { ...planned.tasks, tasks: planned.tasks.tasks.map((x) => (x.id === "t1" ? { ...x, adHoc: true } : x)) } }, "plan");
    expect(screen.queryByRole("region", { name: "Task t1" })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Task t2" })).getByRole("button", { expanded: false }));
    expect(screen.getByRole("region", { name: "Task t2" }).closest("ul")?.parentElement?.className, "t2 is a root once t1 is hidden").toBe("plan-graph");
  });

  it("shows the plan doc with its own threads, the worker tasks under it", () => {
    const thread = (id: string, doc: "plan.md" | "doc.md", quote: string) => ({ id, doc, quote, by: "you" as const, kind: "comment" as const, resolved: false, readonly: false, messages: [] });
    const text = "# Plan\n\nUse middleware.\n\nA token bucket.\n";
    tab({ ...planned, plan: text, planSeen: "# Plan\n", threads: [thread("t8", "plan.md", "A token bucket."), thread("t9", "doc.md", "Elsewhere")] }, "plan");
    expect(screen.getByText("Use middleware.").closest(".changed")).not.toBeNull();
    expect(viewButton(/Plan/).textContent).toContain("💬1");
    expect(within(screen.getByRole("complementary", { name: "Comments" })).getByText(/A token bucket/)).toBeTruthy();
    expect(screen.queryByText(/Elsewhere/), "the item doc's threads stay with it").toBeNull();
    expect(screen.getByRole("region", { name: "Worker tasks" }).contains(screen.getByRole("region", { name: "Task t2" }))).toBe(true);
    expect(api.markSeen).toHaveBeenCalledWith("s-1", "plan.md");
    expect(viewButton(/Plan/).textContent).toContain("Waiting for you");
  });

  it("keeps Review locked until the approved plan runs", () => {
    tab({ ...planned, tasks: { ...planned.tasks, plan: { version: 2, approved: 0, by: "claude" } } }, "review");
    expect(viewButton(/Plan/).getAttribute("aria-current")).toBe("page");
    const review = viewButton(/Review/) as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    expect(review.textContent).toContain("Once the plan runs");
    cleanup();
    const approved = { ...planned.tasks, plan: { version: 1, approved: 1 }, tasks: [planned.tasks.tasks[0], { ...planned.tasks.tasks[1], state: "planned" as const }] };
    tab({ ...planned, tasks: approved }, "review");
    expect((viewButton(/Review/) as HTMLButtonElement).disabled, "approved, but only research ran before").toBe(false);
    cleanup();
    tab({ ...planned, tasks: { ...approved, tasks: [{ ...planned.tasks.tasks[1], state: "running" as const }] } }, "review");
    expect(viewButton(/Review/).getAttribute("aria-current")).toBe("page");
    expect(viewButton(/Review/).textContent).toContain("Not yet");
  });

  it("Submit plan approves the plan as shown", async () => {
    const { onChanged } = tab(planned, "plan");
    fireEvent.click(screen.getByRole("button", { name: "Submit plan" }));
    await waitFor(() => expect(api.submitPlan).toHaveBeenCalledWith("s-1", [
      { id: "t2", title: "", description: "", agent: "build", instructions: "build t2: do the work.", criteria: ["criterion of t2"], dependsOn: ["t1"] },
      { id: "t3", title: "", description: "", agent: "build", instructions: "build t3: do the work.", criteria: ["criterion of t3"], dependsOn: ["t1"] },
    ], 2));
    expect(onChanged).toHaveBeenCalled();
  });

  it("edits the plan and submits the edits", async () => {
    tab(planned, "plan");
    fireEvent.click(screen.getByRole("button", { name: "Edit tasks" }));
    const t3 = screen.getByRole("region", { name: "Edit task t3" });
    fireEvent.change(within(t3).getByLabelText("Instructions"), { target: { value: "Only the API keys." } });
    fireEvent.click(within(t3).getByLabelText("t2"));
    fireEvent.change(within(t3).getByLabelText("Agent"), { target: { value: "plan" } });
    fireEvent.click(within(screen.getByRole("region", { name: "Edit task t2" })).getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    fireEvent.change(within(screen.getByRole("region", { name: "Edit task t4" })).getByLabelText("Instructions"), { target: { value: "Review." } });
    fireEvent.click(screen.getByRole("button", { name: "Submit plan" }));
    await waitFor(() => expect(api.submitPlan).toHaveBeenCalledWith("s-1", [
      { id: "t3", title: "", description: "", agent: "plan", instructions: "Only the API keys.", criteria: ["criterion of t3"], dependsOn: ["t1"] },
      { id: "t4", title: "", description: "", agent: "build", instructions: "Review.", criteria: [], dependsOn: [] },
    ], 2));
  });

  it("has nothing to submit once the plan as it is is approved, or before there is one", () => {
    tab(flow({ started: true, tasks: { plan: { version: 1, approved: 1 }, tasks: [task("t1", "build", "running")] } }), "plan");
    expect(screen.getByText("You approved version 1.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit plan" }) as HTMLButtonElement).disabled).toBe(true);
    expect(viewButton(/Plan/).textContent).toBe("✓PlanApproved v1");
    cleanup();
    tab(flow({ started: true }), "plan");
    expect(screen.getByText(/No plan yet/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit plan" }) as HTMLButtonElement).disabled).toBe(true);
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
    fireEvent.click(screen.getByRole("button", { name: "Open the worker in the Claude panel" }));
    expect(onShow).toHaveBeenCalledWith(WORKER);
  });

  it("offers Answer while the worker waits on a dialog, which shows it in the panel", () => {
    const blocked: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "blocked" }];
    const { onShow } = tab(flow({ started: true, doc: "# Plan\n" }), "review", blocked);
    expect(screen.getByText("Claude is waiting on you")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    expect(onShow).toHaveBeenCalledWith(WORKER);
    cleanup();
    tab(flow({ started: true, doc: "# Plan\n" }), "review", blocked, WORKER);
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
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
