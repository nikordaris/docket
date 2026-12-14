import { describe, expect, it } from "vitest";
import { parseDiff } from "./diff";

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
