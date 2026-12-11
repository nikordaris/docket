// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const fsTree: Record<string, { name: string; isDirectory: boolean }[]> = {
  "/w/items/s": [
    { name: "doc.md", isDirectory: false },
    { name: "notes", isDirectory: true },
  ],
  "/w/code/wt/s": [
    { name: "src", isDirectory: true },
    { name: "README.md", isDirectory: false },
    { name: ".git", isDirectory: false },
  ],
};
vi.mock("@tauri-apps/plugin-fs", () => ({
  readDir: vi.fn(async (p: string) => fsTree[p] ?? []),
  readFile: vi.fn(),
  stat: vi.fn(),
  writeTextFile: vi.fn(),
  watch: vi.fn(async () => () => {}),
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

import { Explorer } from "./Explorer";

afterEach(cleanup);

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
});
