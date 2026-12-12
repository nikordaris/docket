// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Item } from "./lib/api";

vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api: {} }));

import { Queue } from "./Queue";

const item = (slug: string, source: string, ws: string | null): Item => ({
  slug,
  source,
  id: slug,
  title: `Item ${slug}`,
  updatedAt: "2026-12-01",
  tags: {},
  userTags: {},
  payload: null,
  state: "open",
  session: null,
  workspace: ws ? { name: ws, cwd: `/w/${ws}/items/${slug}`, dirs: [] } : null,
});

const items = [item("a", "prs", "web"), item("b", "issues", "web"), item("c", "prs", "ops"), item("d", "old", null)];
const titles = () => screen.queryAllByText(/^Item /).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const show = (ws = ["ops", "web"]) => render(<Queue items={items} workspaces={ws} selected={null} home={false} onHome={vi.fn()} onSelect={vi.fn()} />);

describe("Queue dockets", () => {
  it("shows every docket merged by default, with each item's workspace", () => {
    show();
    expect(titles().sort()).toEqual(["Item a", "Item b", "Item c", "Item d"]);
    expect(screen.getAllByText("web ·")).toHaveLength(2);
    expect(screen.getByText("no workspace ·")).toBeTruthy();
  });

  it("narrows to one workspace's docket, and the source filter works inside it", () => {
    show();
    fireEvent.change(screen.getByLabelText("Docket"), { target: { value: "web" } });
    expect(titles().sort()).toEqual(["Item a", "Item b"]);
    const sources = [...(screen.getByLabelText("Filter by source") as HTMLSelectElement).options].map((o) => o.textContent);
    expect(sources).toEqual(["All sources", "issues", "prs"]);
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "prs" } });
    expect(titles()).toEqual(["Item a"]);
    // Source filter applies across dockets in the merged view too.
    fireEvent.change(screen.getByLabelText("Docket"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "prs" } });
    expect(titles().sort()).toEqual(["Item a", "Item c"]);
  });

  it("remembers the docket, and falls back to all when that workspace is gone", () => {
    show();
    fireEvent.change(screen.getByLabelText("Docket"), { target: { value: "ops" } });
    cleanup();
    show();
    expect(titles()).toEqual(["Item c"]);
    cleanup();
    show(["web"]);
    expect(titles()).toHaveLength(4);
  });
});
