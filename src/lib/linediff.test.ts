import { describe, expect, it } from "vitest";
import { changedLines } from "./linediff";

const lines = (s: Set<number>) => [...s].sort((x, y) => x - y);

describe("changedLines", () => {
  it("is empty when nothing changed", () => {
    expect(lines(changedLines("a\nb\nc", "a\nb\nc"))).toEqual([]);
  });

  it("marks inserted and rewritten lines in the new text", () => {
    expect(lines(changedLines("a\nb\nc", "a\nB\nc\nd"))).toEqual([1, 3]);
    expect(lines(changedLines("a\nc", "a\nb\nc"))).toEqual([1]);
  });

  it("leaves no mark for deleted lines", () => {
    expect(lines(changedLines("a\nb\nc", "a\nc"))).toEqual([]);
  });

  it("marks everything when there was nothing before", () => {
    expect(lines(changedLines("", "# T\n\nx"))).toEqual([0, 1, 2]);
  });

  it("finds the lines that moved", () => {
    expect(lines(changedLines("a\nb\nc\nd", "a\nd\nb\nc"))).toEqual([1]);
  });
});
