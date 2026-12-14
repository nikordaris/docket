/** A unified diff (`git diff`, `gh pr diff`) as files, hunks and numbered lines. Pure. */

export type LineKind = "add" | "del" | "ctx";

export interface DiffLine {
  kind: LineKind;
  text: string;
  /** The line's number in the old file (`del`, `ctx`) and the new one (`add`, `ctx`). */
  old: number | null;
  new: number | null;
}

export interface Hunk {
  header: string;
  lines: DiffLine[];
}

export interface DiffFile {
  /** The new path (the old one for a deleted file). */
  path: string;
  oldPath: string;
  status: "added" | "deleted" | "renamed" | "modified";
  binary: boolean;
  hunks: Hunk[];
  added: number;
  removed: number;
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let f: DiffFile | null = null;
  let h: Hunk | null = null;
  let oldN = 0;
  let newN = 0;
  for (const line of text.split("\n")) {
    const head = /^diff --git a\/(.*) b\/(.*)$/.exec(line);
    if (head) {
      f = { path: head[2], oldPath: head[1], status: head[1] === head[2] ? "modified" : "renamed", binary: false, hunks: [], added: 0, removed: 0 };
      files.push(f);
      h = null;
      continue;
    }
    if (!f) continue;
    const at = HUNK.exec(line);
    if (at) {
      h = { header: line, lines: [] };
      f.hunks.push(h);
      oldN = Number(at[1]);
      newN = Number(at[2]);
      continue;
    }
    if (!h) {
      if (line.startsWith("new file mode")) f.status = "added";
      else if (line.startsWith("deleted file mode")) {
        f.status = "deleted";
        f.path = f.oldPath;
      } else if (line.startsWith("Binary files")) f.binary = true;
      continue;
    }
    if (line.startsWith("+")) {
      h.lines.push({ kind: "add", text: line.slice(1), old: null, new: newN++ });
      f.added++;
    } else if (line.startsWith("-")) {
      h.lines.push({ kind: "del", text: line.slice(1), old: oldN++, new: null });
      f.removed++;
    } else if (line.startsWith(" ")) {
      h.lines.push({ kind: "ctx", text: line.slice(1), old: oldN++, new: newN++ });
    }
    // "\ No newline at end of file" and the trailing empty line: nothing to show.
  }
  return files;
}
