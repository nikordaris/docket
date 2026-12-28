// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  threads: [],
  brief: "# Fix login redirect\n\nUsers land on /home.\n",
  briefSubmitted: null,
  ...o,
});

function tab(f: Flow | null, view?: View, states: AgentState[] = [], shown: PanelTarget = ORCHESTRATOR) {
  const onView = vi.fn();
  const onShow = vi.fn();
  const onChanged = vi.fn();
  const props = { item, flow: f, doc: { name: "item.md", content: "the PR" }, view, onView, states, shown, onShow, onSelect: () => {}, onChanged };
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
  it("opens on the brief until the worker starts", () => {
    tab(flow());
    expect(viewButton(/^Brief/).getAttribute("aria-current")).toBe("page");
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

  it("offers Submit brief from the other views before the worker starts", async () => {
    tab(flow(), "item");
    expect(screen.getByText("source doc: the PR")).toBeTruthy();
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
    expect(viewButton(/^Brief/).querySelector(".unread")).not.toBeNull();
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

  it("once started, says what the session is doing and offers no Submit in the header", () => {
    tab(flow({ started: true }), "doc", [{ agent: "dk-1", slug: "s-1", status: "working" }]);
    expect(screen.queryByRole("button", { name: "Submit brief" })).toBeNull();
    expect(screen.getByText("Claude is working")).toBeTruthy();
    expect(screen.getByText("Claude is writing the plan here…")).toBeTruthy();
  });

  it("shows the doc once there is one, marked with what's new and what's open", () => {
    const q = { id: "t2", doc: "doc.md", quote: "x", by: "claude" as const, kind: "question" as const, resolved: false, readonly: false, messages: [] };
    const c = { ...q, id: "t3", by: "you" as const, kind: "comment" as const };
    tab(flow({ started: true, doc: "# Plan\n\nNew line.\n", seen: "# Plan\n", threads: [q, c] }));
    const doc = viewButton(/^Doc/);
    expect(doc.getAttribute("aria-current")).toBe("page");
    expect(doc.querySelector(".unread")).not.toBeNull();
    expect(doc.textContent).toContain("💬1");
    expect(doc.textContent).toContain("?1");
    expect(screen.getByText("New line.")).toBeTruthy();
  });

  it("lists the item's sessions in the Session view, and shows the one picked in the panel", () => {
    const states: AgentState[] = [
      { agent: "dk-1", slug: "s-1", status: "working" },
      { agent: "dk-1-plan", slug: "s-1", task: "plan", status: "blocked" },
      { agent: "dk-2", slug: "other", status: "idle" },
    ];
    const { onShow } = tab(flow({ started: true, doc: "# Plan\n" }), "session", states, WORKER);
    expect(viewButton(/^Session/).getAttribute("aria-current")).toBe("page");
    const worker = screen.getByRole("button", { name: /Worker/ });
    expect(worker.getAttribute("aria-current")).toBe("true");
    const plan = screen.getByRole("button", { name: /plan/ });
    expect(plan.closest("ul")?.closest("li")?.contains(worker)).toBe(true);
    expect(plan.textContent).toContain("waiting on you");
    fireEvent.click(plan);
    expect(onShow).toHaveBeenCalledWith({ kind: "task", slug: "s-1", agent: "dk-1-plan", task: "plan" });
  });

  it("offers to open the worker when no session runs", () => {
    const { onShow } = tab(flow(), "session");
    expect(screen.getByText("No Claude session is running for this item.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open the worker in the Claude panel" }));
    expect(onShow).toHaveBeenCalledWith(WORKER);
  });

  it("offers Answer while the worker waits on a dialog, which shows it in the panel", () => {
    const blocked: AgentState[] = [{ agent: "dk-1", slug: "s-1", status: "blocked" }];
    const { onShow } = tab(flow({ started: true, doc: "# Plan\n" }), "doc", blocked);
    expect(screen.getByText("Claude is waiting on you")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    expect(onShow).toHaveBeenCalledWith(WORKER);
    cleanup();
    tab(flow({ started: true, doc: "# Plan\n" }), "doc", blocked, WORKER);
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
  });

  it("never switches the view on its own when the doc changes", () => {
    const { onView, rerender } = tab(flow(), "item");
    rerender(flow({ started: true, doc: "# Plan\n" }));
    expect(onView).not.toHaveBeenCalled();
    expect(screen.getByText("source doc: the PR")).toBeTruthy();
  });

  it("lists the doc's versions and restores one as a new version", async () => {
    api.docHistory.mockResolvedValue(versions);
    const { onView, onChanged } = tab(flow({ started: true, doc: "# Plan\n\nThe second draft.\n" }), "history");
    await screen.findByText("Wrote the plan");
    expect(screen.getByText(/current/)).toBeTruthy();
    fireEvent.click(screen.getByText("Wrote the plan"));
    await screen.findByText("The first draft.");
    expect(api.docVersion).toHaveBeenCalledWith("s-1", "a".repeat(40));
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    await waitFor(() => expect(api.restoreDoc).toHaveBeenCalledWith("s-1", "a".repeat(40)));
    expect(onChanged).toHaveBeenCalled();
    expect(onView).toHaveBeenCalledWith("doc");
  });

  it("offers no restore for the current version", async () => {
    api.docHistory.mockResolvedValue(versions);
    tab(flow({ started: true, doc: "x" }), "history");
    fireEvent.click(await screen.findByText("Edited the doc"));
    await screen.findByText("The current version.");
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
  });
});
