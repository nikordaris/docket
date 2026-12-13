// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Item } from "./lib/api";

vi.mock("./lib/api", async (orig) => ({ ...(await orig<typeof import("./lib/api")>()), api: {} }));

import { ALL_DOCKETS, NO_DOCKET, Queue } from "./Queue";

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
  docket: ws ? { name: ws, cwd: `/d/${ws}/items/${slug}`, dirs: [] } : null,
});

const items = [item("a", "prs", "web"), item("b", "issues", "web"), item("c", "prs", "ops"), item("d", "old", null)];
const titles = () => screen.queryAllByText(/^Item /).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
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
