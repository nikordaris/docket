import { describe, expect, it } from "vitest";
import { fileLink, linkTargets } from "./links";

describe("fileLink", () => {
  it("reads a path and its line", () => {
    expect(fileLink("/w/src/mcp.rs#L695")).toEqual({ path: "/w/src/mcp.rs", line: 695 });
    expect(fileLink("src/mcp.rs#L12-L30")).toEqual({ path: "src/mcp.rs", line: 12 });
    expect(fileLink("mcp.rs:695")).toEqual({ path: "mcp.rs", line: 695 });
    expect(fileLink("notes/test-runs.md")).toEqual({ path: "notes/test-runs.md", line: null });
    expect(fileLink("docs/a.md#some-heading")).toEqual({ path: "docs/a.md", line: null });
    expect(fileLink("notes/my%20run.md")).toEqual({ path: "notes/my run.md", line: null });
  });

  it("isn't a web address, a script, a heading or another host", () => {
    for (const href of ["https://x.io/a", "mailto:a@b.c", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "//evil.example/x", "#top", ""])
      expect(fileLink(href), href).toBeNull();
  });
});

describe("linkTargets", () => {
  const roots = ["/dk/items/a", "/dk/worktrees/a"];
  it("looks for a relative path in each folder, in order", () => {
    expect(linkTargets("./notes/x.md", roots)).toEqual(["/dk/items/a/notes/x.md", "/dk/worktrees/a/notes/x.md"]);
  });
  it("takes a full path only inside one of the folders", () => {
    expect(linkTargets("/dk/worktrees/a/src/m.rs", roots)).toEqual(["/dk/worktrees/a/src/m.rs"]);
    expect(linkTargets("/etc/passwd", roots)).toEqual([]);
    expect(linkTargets("/dk/worktrees/a/../b/x", roots)).toEqual([]);
    expect(linkTargets("../../../etc/passwd", roots)).toEqual([]);
  });
});
