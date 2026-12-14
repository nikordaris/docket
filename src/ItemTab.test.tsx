// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Flow, Item } from "./lib/api";

const api = vi.hoisted(() => ({
  buildPlan: vi.fn(async () => ({ agent: "dk-x-plan", cwd: "/d" })),
  implement: vi.fn(async (_slug: string, _force?: boolean): Promise<{ openThreads: number; unsent: number } | null> => null),
  markSeen: vi.fn(async () => {}),
  saveDoc: vi.fn(async () => {}),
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

function tab(f: Flow | null, step: "item" | "plan" | "artifact" = "item", onStep = vi.fn()) {
  const props = { item, flow: f, doc: { name: "doc.md", content: "the PR" }, step, onStep, states: [], onChat: () => {}, onSelect: () => {} };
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
});
