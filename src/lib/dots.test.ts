import { expect, it } from "vitest";
import { docketDot } from "./dots";
import type { SourceInfo, Workspace } from "./api";

it("a docket's dot is the worst of the workspaces its own sources use", () => {
  const sources = [
    { docket: "web", workspace: "a" },
    { docket: "ops", workspace: "b" },
    { docket: "notes", workspace: null },
  ] as SourceInfo[];
  const workspaces = [
    { name: "a", status: "creating" },
    { name: "b", status: "error" },
  ] as Workspace[];
  expect(["web", "ops", "notes"].map((d) => docketDot(d, sources, workspaces))).toEqual(["busy", "err", "ok"]);
});
