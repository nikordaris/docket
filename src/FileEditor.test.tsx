// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));

const tab = (over: Partial<FileTab>): FileTab => ({
  path: "/w/items/s/doc.md",
  label: "doc.md",
  content: "# Title",
  saved: "# Title",
  readOnly: false,
  diskChanged: null,
  problem: null,
  ...over,
});

const noop = () => {};
const handlers = { onEdit: noop, onSave: noop, onReload: noop, onKeep: noop, onSelect: noop };

afterEach(cleanup);

describe("FileEditor", () => {
  it("shows Docket's mirrored files read-only", () => {
    const { container } = render(<FileEditor tab={tab({ readOnly: true })} {...handlers} />);
    expect(screen.getByText(/Read-only/)).toBeTruthy();
    expect(container.querySelector(".cm-content")?.getAttribute("contenteditable")).toBe("false");
  });

  it("offers reload when the file changed under unsaved edits", () => {
    render(<FileEditor tab={tab({ content: "mine", diskChanged: "theirs" })} {...handlers} />);
    expect(screen.getByText("Reload")).toBeTruthy();
    expect(screen.getByText("Keep mine")).toBeTruthy();
  });

  it("opens with the cursor on the line a link named, or the last one if the file got shorter", () => {
    const at = (line: number) => {
      const { container, unmount } = render(<FileEditor tab={tab({ content: "a\nb\nc", saved: "a\nb\nc" })} line={line} {...handlers} />);
      const text = container.querySelector(".cm-activeLine")?.textContent;
      unmount();
      return text;
    };
    expect([at(2), at(99)]).toEqual(["b", "c"]);
  });

  it("does not put binary files in the editor", () => {
    const { container } = render(<FileEditor tab={tab({ problem: "binary" })} {...handlers} />);
    expect(screen.getByText(/binary/)).toBeTruthy();
    expect(container.querySelector(".cm-editor")).toBeNull();
  });
});
