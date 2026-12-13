// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const fsTree: Record<string, { name: string; isDirectory: boolean }[]> = {
  "/w/items/s": [
    { name: "doc.md", isDirectory: false },
    { name: "notes", isDirectory: true },
  ],
  "/w/items/s/notes": [
    { name: "a.md", isDirectory: false },
    { name: "deep", isDirectory: true },
  ],
  "/w/items/s/notes/deep": [{ name: "b.md", isDirectory: false }],
  "/w/code/wt/s": [
    { name: "src", isDirectory: true },
    { name: "README.md", isDirectory: false },
    { name: ".git", isDirectory: false },
  ],
};
const fs = vi.hoisted(() => ({
  watch: vi.fn(async (_paths: string[], _cb: (e: { paths: string[] }) => void, _opts: { recursive: boolean }) => () => {}),
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  readDir: vi.fn(async (p: string) => fsTree[p] ?? []),
  readFile: vi.fn(),
  stat: vi.fn(),
  writeTextFile: vi.fn(),
  watch: fs.watch,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

import { Explorer } from "./Explorer";

afterEach(() => {
  cleanup();
  fs.watch.mockClear();
});

describe("Explorer", () => {
  it("shows every root's files, repo included", async () => {
    render(
      <Explorer
        roots={[
          { label: "Item", path: "/w/items/s" },
          { label: "code/wt/s", path: "/w/code/wt/s" },
        ]}
        bound
        onOpen={() => {}}
        onChanged={() => {}}
      />,
    );
    await waitFor(() => expect(screen.getByText("README.md")).toBeTruthy());
    expect(screen.getByText("doc.md")).toBeTruthy();
    expect(screen.getByText("src")).toBeTruthy();
    expect(screen.queryByText(".git")).toBeNull();
  });

  it("expands a folder the first time its name is clicked", async () => {
    render(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound onOpen={() => {}} onChanged={() => {}} />);
    fireEvent.click(await screen.findByText("notes"));
    expect(await screen.findByText("a.md")).toBeTruthy();
  });

  it("keeps rows in place when re-rendered, so a click can't be split across two elements", async () => {
    const { rerender } = render(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound onOpen={() => {}} onChanged={() => {}} />);
    const before = await screen.findByText("notes");
    rerender(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound onOpen={() => {}} onChanged={() => {}} />);
    expect(screen.getByText("notes")).toBe(before);
  });

  it("opens files and toggles folders on click", async () => {
    const onOpen = vi.fn();
    render(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound onOpen={onOpen} onChanged={() => {}} />);
    fireEvent.click(await screen.findByText("doc.md"));
    expect(onOpen).toHaveBeenCalledWith("/w/items/s/doc.md");
    fireEvent.click(screen.getByText("notes"));
    expect(await screen.findByText("a.md")).toBeTruthy();
    fireEvent.click(screen.getByText("notes"));
    await waitFor(() => expect(screen.queryByText("a.md")).toBeNull());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("reveals the viewer's file: opens its folders and selects it", async () => {
    const roots = [{ label: "Item", path: "/w/items/s" }];
    const el = (reveal: string | null) => <Explorer roots={roots} bound reveal={reveal} onOpen={() => {}} onChanged={() => {}} />;
    const { rerender } = render(el("/w/items/s/notes/deep/b.md"));
    const row = (await screen.findByText("b.md")).closest(".fnode")!;
    await waitFor(() => expect(row.className).toContain("sel"));
    expect(screen.getByText("a.md")).toBeTruthy();

    // Closing its folder sticks while the same file is shown.
    fireEvent.click(screen.getByText("notes"));
    await waitFor(() => expect(screen.queryByText("b.md")).toBeNull());
    rerender(el("/w/items/s/notes/deep/b.md"));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText("b.md")).toBeNull();

    // Another file is revealed; no file clears the selection.
    rerender(el("/w/items/s/doc.md"));
    await waitFor(() => expect(screen.getByText("doc.md").closest(".fnode")!.className).toContain("sel"));
    rerender(el(null));
    await waitFor(() => expect(screen.getByText("doc.md").closest(".fnode")!.className).not.toContain("sel"));
  });

  it("lists only what show allows", async () => {
    render(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound show={(p) => !p.endsWith("doc.md")} onOpen={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText("notes")).toBeTruthy();
    expect(screen.queryByText("doc.md")).toBeNull();
  });

  it("watches only what's shown, one level each: never a whole tree (that froze the app on a big worktree)", async () => {
    render(
      <Explorer
        roots={[
          { label: "Item", path: "/w/items/s" },
          { label: "code/wt/s", path: "/w/code/wt/s" },
        ]}
        bound
        onOpen={() => {}}
        onChanged={() => {}}
        openFiles={["/w/code/wt/s/src/deep/x.ts"]}
      />,
    );
    const last = () => fs.watch.mock.calls[fs.watch.mock.calls.length - 1];
    await waitFor(() => expect(last()?.[0]).toEqual(["/w/code/wt/s", "/w/code/wt/s/src/deep", "/w/items/s"]));
    // Opening a folder adds it.
    fireEvent.click(await screen.findByText("notes"));
    await waitFor(() => expect(last()[0]).toContain("/w/items/s/notes"));
    expect(fs.watch.mock.calls.every((c) => c[2].recursive === false)).toBe(true);
  });

  it("refreshes a watched folder and tells the viewer what changed", async () => {
    const onChanged = vi.fn();
    render(<Explorer roots={[{ label: "Item", path: "/w/items/s" }]} bound onOpen={() => {}} onChanged={onChanged} />);
    await screen.findByText("doc.md");
    await waitFor(() => expect(fs.watch).toHaveBeenCalled());
    fsTree["/w/items/s"] = [...fsTree["/w/items/s"], { name: "new.md", isDirectory: false }];
    const cb = fs.watch.mock.calls[fs.watch.mock.calls.length - 1][1];
    cb({ paths: ["/w/items/s/new.md", "/w/items/s/.git/index"] });
    expect(await screen.findByText("new.md")).toBeTruthy();
    expect(onChanged).toHaveBeenCalledWith(["/w/items/s/new.md"]);
  });
});
