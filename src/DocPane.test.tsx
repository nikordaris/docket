// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Thread } from "./lib/api";

const api = vi.hoisted(() => ({
  markSeen: vi.fn(async () => {}),
  saveDoc: vi.fn(async () => {}),
  addComment: vi.fn(async () => "t9"),
  replyComment: vi.fn(async () => {}),
  resolveThread: vi.fn(async () => {}),
  discardComment: vi.fn(async () => {}),
  submitComments: vi.fn(async () => {}),
}));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

import { DocPane } from "./DocPane";

const thread = (o: Partial<Thread> = {}): Thread => ({
  id: "t1",
  doc: "doc.md",
  quote: "retries three times",
  by: "you",
  kind: "comment",
  resolved: false,
  readonly: false,
  messages: [{ id: "m1", author: "you", body: "Why three?", at: 0, state: "delivered" }],
  ...o,
});

function pane(o: Partial<Parameters<typeof DocPane>[0]> = {}) {
  render(
    <DocPane
      slug="s-1"
      text={"# Built\n\nThe client retries three times, then gives up."}
      empty="none"
      seen={null}
      authors={[]}
      threads={[]}
      queued={0}
      sentBy="No, keep building sends them"
      {...o}
    />,
  );
}

function selectText(text: string) {
  const el = screen.getByText((_, n) => n?.tagName === "P" && !!n.textContent?.includes(text));
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walk.nextNode()!;
  while (!node.textContent!.includes(text)) node = walk.nextNode()!;
  const start = node.textContent!.indexOf(text);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + text.length);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  fireEvent.mouseUp(el);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DocPane threads", () => {
  it("selecting text opens a comment, which queues for the step's decision button", async () => {
    pane();
    selectText("then gives up");
    fireEvent.change(screen.getByPlaceholderText("Comment on this passage…"), { target: { value: "Tell the user" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(api.addComment).toHaveBeenCalledWith("s-1", { doc: "doc.md", quote: "then gives up", heading: "Built", body: "Tell the user" }),
    );
    cleanup();
    pane({ queued: 2 });
    expect(screen.getByText("2 unsent comments")).toBeTruthy();
    expect(screen.getByText("No, keep building sends them")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Submit/ })).toBeNull();
  });

  it("marks the passage and says when its text is gone", () => {
    pane({ threads: [thread(), thread({ id: "t2", quote: "no longer here" })] });
    const mark = document.querySelector('mark.anchor[data-thread="t1"]');
    expect(mark?.textContent).toBe("retries three times");
    expect(screen.getAllByText("text changed")).toHaveLength(1);
  });

  it("Accept pick resolves a question; Accept when Claude replied last", async () => {
    pane({
      threads: [
        thread({ id: "q", kind: "question", by: "claude", pick: "Three: matches the server's limit.", messages: [] }),
        thread({ id: "c", messages: [...thread().messages, { id: "m2", author: "claude", body: "The server allows three.", at: 1, state: "delivered" }] }),
      ],
    });
    expect(screen.getByText("Question")).toBeTruthy();
    expect(screen.getByText(/matches the server's limit/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept pick" }));
    await waitFor(() => expect(api.resolveThread).toHaveBeenCalledWith("s-1", "q"));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(api.resolveThread).toHaveBeenCalledWith("s-1", "c"));
  });

  it("unsent messages can be discarded", async () => {
    pane({ threads: [thread({ messages: [{ id: "m5", author: "you", body: "draft", at: 0, state: "queued" }] })], queued: 1 });
    expect(screen.getByText("unsent")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(api.discardComment).toHaveBeenCalledWith("s-1", "m5"));
  });

  it("a thread left on a plan that locked, in an older item, stays read-only", () => {
    pane({ threads: [thread({ readonly: true })] });
    expect(screen.getByText(/Read-only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
  });

  it("edits the doc and saves it as a version, or writes it when there's none yet", async () => {
    pane();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    cleanup();
    pane({ text: null, empty: "No doc yet." });
    expect(screen.getByText("No doc yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write it" })).toBeTruthy();
  });

  it("says what happens after Submit: sending, then waiting for Claude's reply", () => {
    const sent = (state: "submitted" | "delivered") => thread({ messages: [{ id: "m1", author: "you", body: "Why three?", at: 0, state }] });
    pane({ threads: [sent("submitted")] });
    expect(screen.getByRole("status").textContent).toBe("Sending your comment to the item's session…");
    expect(screen.getByText("sending…")).toBeTruthy();
    cleanup();
    pane({ threads: [sent("delivered")] });
    expect(screen.getByRole("status").textContent).toContain("The item's session has your comment; waiting for its reply.");
    expect(screen.getByText("delivered · waiting for Claude")).toBeTruthy();
    cleanup();
    // Once Claude replies, nothing is pending.
    pane({ threads: [thread({ messages: [...sent("delivered").messages, { id: "m2", author: "claude", body: "Server limit.", at: 1, state: "delivered" }] })] });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("collapses a thread when it's resolved and unmarks its passage, until you open it again", () => {
    const props = {
      slug: "s-1",
      text: "# Built\n\nThe client retries three times, then gives up.",
      empty: "none",
      seen: null,
      authors: [],
      queued: 0,
      sentBy: "No, keep building sends them",
    };
    const r = render(<DocPane {...props} threads={[thread()]} />);
    fireEvent.click(screen.getByText("Why three?"));
    expect(document.querySelector('mark.anchor[data-thread="t1"]')).not.toBeNull();
    r.rerender(<DocPane {...props} threads={[thread({ resolved: true })]} />);
    expect(screen.getByText(/✓ Resolved/)).toBeTruthy();
    expect(screen.queryByText("Why three?")).toBeNull();
    expect(document.querySelector("mark.anchor")).toBeNull();
    fireEvent.click(screen.getByText(/✓ Resolved/));
    expect(screen.getByText("Why three?")).toBeTruthy();
    expect(document.querySelector('mark.anchor[data-thread="t1"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    expect(document.querySelector("mark.anchor")).toBeNull();
  });
});

describe("DocPane highlights", () => {
  const before = "# Built\n\nThe client retries.\n\n- one\n- two\n";
  const now = "# Built\n\nThe client retries three times.\n\n- one\n- two\n- three\n";

  it("marks what changed since you last looked until Mark read, though it's recorded as seen at once", async () => {
    pane({ text: now, seen: before });
    const changed = Array.from(document.querySelectorAll(".doc .changed")).map((e) => e.textContent);
    expect(changed).toEqual(["The client retries three times.", "three"]);
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith("s-1", "doc.md"));
    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    expect(document.querySelectorAll(".doc .changed")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Mark read" })).toBeNull();
  });

  it("marks nothing new the first time you see a doc", () => {
    pane({ text: now, seen: null });
    expect(document.querySelectorAll(".doc .changed")).toHaveLength(0);
  });

  it("shows Claude's blocks only where you've written some of the doc too", () => {
    const mixed: ("you" | "claude")[] = ["you", "you", "claude", "you", "you", "claude", "claude"];
    pane({ text: now, seen: now, authors: mixed });
    expect(Array.from(document.querySelectorAll(".doc .by-claude")).map((e) => e.textContent)).toEqual([
      "The client retries three times.",
      "two",
      "three",
    ]);
    cleanup();
    pane({ text: now, seen: now, authors: mixed.map(() => "claude") });
    expect(document.querySelectorAll(".doc .by-claude")).toHaveLength(0);
  });
});
