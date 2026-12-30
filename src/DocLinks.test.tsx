// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

const openUrl = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl }));
vi.mock("./lib/api", () => ({
  api: { itemRoots: async () => [{ label: "Item", path: "/dk/items/a" }, { label: "web", path: "/dk/wt/a" }] },
}));
const onDisk = ["/dk/items/a/notes/runs.md", "/dk/wt/a/src/m.rs"];
vi.mock("./lib/fsio", () => ({ readText: async (p: string) => (onDisk.includes(p) ? { text: "x" } : { problem: "missing" }) }));

import { DocLinks, useDocLinks } from "./DocLinks";
import { renderMarkdown } from "./lib/markdown";

const onFile = vi.fn();
function Doc({ md }: { md: string }) {
  const [error, setError] = useState<string | null>(null);
  const follow = useDocLinks(setError);
  return (
    <>
      <p role="alert">{error}</p>
      <div dangerouslySetInnerHTML={{ __html: renderMarkdown(md) }} onClick={follow} />
    </>
  );
}
const click = (md: string) => {
  render(
    <DocLinks slug="a" onFile={onFile}>
      <Doc md={md} />
    </DocLinks>,
  );
  fireEvent.click(screen.getByRole("link"));
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("links in a doc", () => {
  it("opens a cited file at its line", async () => {
    click("[`m.rs:7`](/dk/wt/a/src/m.rs#L7)");
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/wt/a/src/m.rs", 7));
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("finds a relative path in the item's folder, then its worktree", async () => {
    click("[runs](notes/runs.md)");
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/items/a/notes/runs.md", null));
    cleanup();
    click("[m](src/m.rs)");
    await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/wt/a/src/m.rs", null));
  });

  it("says when the file isn't there, or is outside the item's folders", async () => {
    for (const path of ["/dk/wt/a/src/gone.rs", "/etc/passwd"]) {
      click(`[x](${path})`);
      await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(`Can't open ${path}`));
      cleanup();
    }
    expect(onFile).not.toHaveBeenCalled();
  });

  it("opens web links outside the app", () => {
    click("[PR](https://github.com/o/r/pull/1)");
    expect(openUrl).toHaveBeenCalledWith("https://github.com/o/r/pull/1");
  });
});
