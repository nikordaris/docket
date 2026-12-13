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
  doc: "artifact.md",
  quote: "retries three times",
  by: "you",
  kind: "comment",
  resolved: false,
  readonly: false,
  messages: [{ id: "m1", author: "you", body: "Why three?", at: 0, state: "delivered" }],
  ...o,
});

function pane(o: Partial<Parameters<typeof DocPane>[0]> = {}) {
  const onSelect = vi.fn();
  render(
    <DocPane
      slug="s-1"
      doc="artifact.md"
      text={"# Built\n\nThe client retries three times, then gives up."}
      editable={false}
      empty="none"
      threads={[]}
      canComment
      queued={0}
      onSelect={onSelect}
      {...o}
    />,
  );
  return { onSelect };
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
  it("selecting text opens a comment, which queues until Submit", async () => {
    pane();
    selectText("then gives up");
    fireEvent.change(screen.getByPlaceholderText("Comment on this passage…"), { target: { value: "Tell the user" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(api.addComment).toHaveBeenCalledWith("s-1", { doc: "artifact.md", quote: "then gives up", heading: "Built", body: "Tell the user" }),
    );
    cleanup();
    pane({ queued: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Submit (2)" }));
    await waitFor(() => expect(api.submitComments).toHaveBeenCalledWith("s-1"));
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

  it("plan threads are read-only after the lock, and selections go to the chat", () => {
    const { onSelect } = pane({ doc: "plan.md", canComment: false, threads: [thread({ doc: "plan.md", readonly: true })] });
    expect(screen.getByText(/Read-only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
    selectText("then gives up");
    expect(onSelect).toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("Comment on this passage…")).toBeNull();
  });

  it("says what happens after Submit: sending, then waiting for Claude's reply", () => {
    const sent = (state: "submitted" | "delivered") => thread({ messages: [{ id: "m1", author: "you", body: "Why three?", at: 0, state }] });
    pane({ threads: [sent("submitted")] });
    expect(screen.getByRole("status").textContent).toBe("Sending your comment to the build session…");
    expect(screen.getByText("sending…")).toBeTruthy();
    cleanup();
    pane({ threads: [sent("delivered")] });
    expect(screen.getByRole("status").textContent).toContain("The build session has your comment; waiting for its reply.");
    expect(screen.getByText("delivered · waiting for Claude")).toBeTruthy();
    cleanup();
    // Once Claude replies, nothing is pending.
    pane({ threads: [thread({ messages: [...sent("delivered").messages, { id: "m2", author: "claude", body: "Server limit.", at: 1, state: "delivered" }] })] });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("collapses a thread when it's resolved and unmarks its passage, until you open it again", () => {
    const props = {
      slug: "s-1",
      doc: "artifact.md" as const,
      text: "# Built\n\nThe client retries three times, then gives up.",
      editable: false,
      empty: "none",
      seen: null,
      authors: [],
      canComment: true,
      queued: 0,
      onSelect: () => {},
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
