import { describe, expect, it } from "vitest";
import { BOARD_COLUMN_MIN, BOARD_MIN_WIDTH, BOARD_STATUSES, columns, dropStatus, isBoard } from "./board";
import type { Item } from "./api";

const item = (slug: string, o: Partial<Item> = {}): Item => ({
  slug,
  source: "s",
  id: slug,
  title: slug,
  updatedAt: "2026-01-01",
  tags: {},
  userTags: {},
  payload: null,
  status: "triage",
  sourceState: "open",
  session: null,
  docket: null,
  ...o,
});

describe("threshold", () => {
  it("is where every column fits at its minimum", () => {
    expect(BOARD_MIN_WIDTH).toBeGreaterThanOrEqual(BOARD_STATUSES.length * BOARD_COLUMN_MIN);
    expect(isBoard(BOARD_MIN_WIDTH)).toBe(true);
    expect(isBoard(BOARD_MIN_WIDTH - 1)).toBe(false);
    expect(isBoard(300)).toBe(false);
  });
});

describe("columns", () => {
  it("has every status but declined in process order, empty ones too, newest first in each", () => {
    const out = columns([
      item("t1", { updatedAt: "2026-01-01" }),
      item("p", { status: "in_progress" }),
      item("t2", { updatedAt: "2026-02-01" }),
      item("z", { status: "declined", sourceState: "closed" }),
    ]);
    expect(out.map(([s, l]) => [s, l.map((i) => i.slug)])).toEqual([
      ["triage", ["t2", "t1"]],
      ["todo", []],
      ["in_progress", ["p"]],
      ["done", []],
    ]);
  });

  it("puts a moved item in its new column", () => {
    const out = columns([item("a")], { a: "todo" });
    expect(out.find(([s]) => s === "todo")?.[1].map((i) => i.slug)).toEqual(["a"]);
    expect(out.find(([s]) => s === "triage")?.[1]).toEqual([]);
  });
});

describe("dropStatus", () => {
  const from = { lane: "app", status: "triage" as const };
  it("sets the column dropped on, in the same lane", () => {
    expect(dropStatus(from, { lane: "app", status: "done" })).toBe("done");
  });
  it("changes nothing outside, on its own column, or on another lane", () => {
    expect(dropStatus(from, null)).toBeNull();
    expect(dropStatus(from, { lane: "app", status: "triage" })).toBeNull();
    expect(dropStatus(from, { lane: "ops", status: "done" })).toBeNull();
  });
});
