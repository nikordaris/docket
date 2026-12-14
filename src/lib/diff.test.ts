import { describe, expect, it } from "vitest";
import { anchorLine, lineAt, parseDiff } from "./diff";

describe("parseDiff", () => {
  it("numbers lines on both sides and counts changes per file", () => {
    const files = parseDiff(
      [
        "diff --git a/a.ts b/a.ts",
        "index 1..2 100644",
        "--- a/a.ts",
        "+++ b/a.ts",
        "@@ -10,3 +10,3 @@ function f() {",
        " keep",
        "-old",
        "+new",
        "\\ No newline at end of file",
        "diff --git a/gone.txt b/gone.txt",
        "deleted file mode 100644",
        "--- a/gone.txt",
        "+++ /dev/null",
        "@@ -1 +0,0 @@",
        "-bye",
        "diff --git a/old.png b/new.png",
        "Binary files a/old.png and b/new.png differ",
        "",
      ].join("\n"),
    );
    expect(files.map((f) => [f.path, f.status, f.added, f.removed, f.binary])).toEqual([
      ["a.ts", "modified", 1, 1, false],
      ["gone.txt", "deleted", 0, 1, false],
      ["new.png", "renamed", 0, 0, true],
    ]);
    expect(files[0].hunks[0].lines).toEqual([
      { kind: "ctx", text: "keep", old: 10, new: 10 },
      { kind: "del", text: "old", old: 11, new: null },
      { kind: "add", text: "new", old: null, new: 11 },
    ]);
  });

  it("is empty for no diff", () => {
    expect(parseDiff("")).toEqual([]);
  });
});

describe("anchorLine", () => {
  const before = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1,3 +1,4 @@
 one
+two
 three
 x
-gone
`;
  // Two lines were added above: "two" moved from 2 to 4, and a second "two" appeared further down.
  const after = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1,3 +1,6 @@
+zero
+half
 one
+two
 three
@@ -20,1 +23,2 @@
 y
+two
`;

  it("follows the line's text to the nearest place it's now", () => {
    expect(anchorLine(parseDiff(after), { path: "a.ts", side: "new", line: 2 }, "two")).toEqual({ path: "a.ts", side: "new", line: 4 });
  });

  it("is null once the text is gone, or on the other side", () => {
    expect(anchorLine(parseDiff(after), { path: "a.ts", side: "old", line: 4 }, "gone")).toBeNull();
    expect(anchorLine(parseDiff(before), { path: "a.ts", side: "new", line: 2 }, "nope")).toBeNull();
    expect(anchorLine(parseDiff(before), { path: "b.ts", side: "new", line: 2 }, "two")).toBeNull();
  });

  it("puts removed lines on the old side", () => {
    const f = parseDiff(before)[0];
    const del = f.hunks[0].lines.find((l) => l.kind === "del")!;
    expect(lineAt(f.path, del)).toEqual({ path: "a.ts", side: "old", line: 4 });
  });
});
