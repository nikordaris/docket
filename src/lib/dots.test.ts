import { expect, it } from "vitest";
import { docketDot } from "./dots";
import type { SourceInfo, Workspace } from "./api";

it("a docket's dot says when a workspace its own sources use has a problem", () => {
  const sources = [
    { docket: "web", workspace: "a" },
    { docket: "ops", workspace: "b" },
    { docket: "notes", workspace: null },
  ] as SourceInfo[];
  const workspaces = [
    { name: "a", problem: null },
    { name: "b", problem: "there is no folder /b" },
  ] as Workspace[];
  expect(["web", "ops", "notes"].map((d) => docketDot(d, sources, workspaces))).toEqual(["ok", "err", "ok"]);
});
