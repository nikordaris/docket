// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Item } from "./lib/api";

const api = vi.hoisted(() => ({ setStatus: vi.fn(async () => {}), setUserTags: vi.fn() }));
vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api }));

import { ALL_DOCKETS, NO_DOCKET, Queue } from "./Queue";

const item = (slug: string, source: string, ws: string | null, extra: Partial<Item> = {}): Item => ({
  slug,
  source,
  id: slug,
  title: `Item ${slug}`,
  updatedAt: "2026-12-01",
  tags: {},
  userTags: {},
  payload: null,
  status: "triage",
  sourceState: "open",
  session: null,
  docket: ws ? { name: ws, cwd: `/d/${ws}/items/${slug}`, dirs: [] } : null,
  ...extra,
});

const items = [item("a", "prs", "web"), item("b", "issues", "web"), item("c", "prs", "ops"), item("d", "old", null)];
const titles = () => screen.queryAllByText(/^Item /).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

/** The queue as App drives it: App holds the current docket. */
function Harness({ start = ALL_DOCKETS, onDocket = () => {} }: { start?: string; onDocket?: (d: string) => void }) {
  const [docket, setDocket] = useState(start);
  return (
    <Queue
      items={items}
      dockets={["ops", "web"]}
      docket={docket}
      onDocket={(d) => {
        onDocket(d);
        setDocket(d);
      }}
      selected={null}
      home={false}
      onHome={vi.fn()}
      onSelect={vi.fn()}
    />
  );
}

describe("Queue dockets", () => {
  it("shows every docket merged, with each item's docket", () => {
    render(<Harness />);
    expect(titles().sort()).toEqual(["Item a", "Item b", "Item c", "Item d"]);
    expect(screen.getAllByText("web ·")).toHaveLength(2);
    expect(screen.getByText("no docket ·")).toBeTruthy();
    expect(screen.getByText("All dockets", { selector: ".title" })).toBeTruthy();
  });

  it("narrows to one docket, and the source filter works inside it", () => {
    const onDocket = vi.fn();
    render(<Harness onDocket={onDocket} />);
    fireEvent.change(screen.getByLabelText("Docket"), { target: { value: "web" } });
    expect(onDocket).toHaveBeenCalledWith("web");
    expect(titles().sort()).toEqual(["Item a", "Item b"]);
    expect(screen.getByText("web", { selector: ".title" })).toBeTruthy();
    const sources = [...(screen.getByLabelText("Filter by source") as HTMLSelectElement).options].map((o) => o.textContent);
    expect(sources).toEqual(["All sources", "issues", "prs"]);
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "prs" } });
    expect(titles()).toEqual(["Item a"]);
    // Switching dockets clears a source filter that may not exist there.
    fireEvent.change(screen.getByLabelText("Docket"), { target: { value: "ops" } });
    expect(titles()).toEqual(["Item c"]);
  });

  it("lists old items in no docket on their own", () => {
    render(<Harness start={NO_DOCKET} />);
    expect(titles()).toEqual(["Item d"]);
  });
});

describe("Queue status", () => {
  const mixed = [
    item("t", "prs", "web"),
    item("o", "prs", "web", { status: "todo" }),
    item("p", "prs", "web", { status: "in_progress", sourceState: "closed" }),
    item("x", "prs", "web", { status: "done" }),
    item("z", "prs", "web", { status: "declined" }),
  ];
  const showMixed = (selected: string | null = null) =>
    render(<Queue items={mixed} dockets={["web"]} docket="web" onDocket={vi.fn()} selected={selected} home={false} onHome={vi.fn()} onSelect={vi.fn()} />);

  it("shows active items by default; done and declined (the archive) on request", () => {
    showMixed();
    expect(titles().sort()).toEqual(["Item o", "Item p", "Item t"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "declined" } });
    expect(titles()).toEqual(["Item z"]);
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "all" } });
    expect(titles()).toHaveLength(5);
  });

  it("badges the status, and a source close separately", () => {
    showMixed();
    expect(screen.getByText("triage").className).toContain("status triage");
    expect(screen.getByText("in progress")).toBeTruthy();
    expect(screen.getAllByText("closed at source")).toHaveLength(1);
  });

  it("changes an item's status from the selected row", () => {
    showMixed("t");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "todo" } });
    expect(api.setStatus).toHaveBeenCalledWith("t", "todo");
  });
});
