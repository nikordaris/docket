import { useMemo, useState } from "react";
import { parseDiff } from "./lib/diff";

/** A pull request's changes: each file's hunks with old and new line numbers. Files fold. */
export function ChangesView({ diff }: { diff: string }) {
  const files = useMemo(() => parseDiff(diff), [diff]);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  if (!files.length) return <div className="doc-empty muted">No changes.</div>;
  const total = files.reduce((n, f) => [n[0] + f.added, n[1] + f.removed], [0, 0]);
  return (
    <div className="changes-view">
      <div className="changes-sum muted">
        {files.length} file{files.length > 1 ? "s" : ""} · <span className="add">+{total[0]}</span> <span className="del">−{total[1]}</span>
      </div>
      {files.map((f) => {
        const isFolded = folded.has(f.path);
        return (
          <section key={f.path} className="change-file" aria-label={f.path}>
            <button
              className="change-head"
              aria-expanded={!isFolded}
              onClick={() => setFolded((s) => (s.delete(f.path) ? new Set(s) : new Set(s).add(f.path)))}
            >
              <span className="fold">{isFolded ? "▸" : "▾"}</span>
              <span className="change-path">{f.status === "renamed" ? `${f.oldPath} → ${f.path}` : f.path}</span>
              {f.status !== "modified" && f.status !== "renamed" && <span className="badge">{f.status}</span>}
              <span className="add">+{f.added}</span>
              <span className="del">−{f.removed}</span>
            </button>
            {!isFolded &&
              (f.binary ? (
                <div className="muted change-note">Binary file</div>
              ) : (
                <table className="diff">
                  <tbody>
                    {f.hunks.map((h, hi) => [
                      <tr key={`h${hi}`} className="hunk">
                        <td colSpan={3}>{h.header}</td>
                      </tr>,
                      ...h.lines.map((l, li) => (
                        <tr key={`${hi}-${li}`} className={l.kind}>
                          <td className="ln">{l.old ?? ""}</td>
                          <td className="ln">{l.new ?? ""}</td>
                          <td className="code">
                            <span className="sign">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
                            {l.text}
                          </td>
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              ))}
          </section>
        );
      })}
    </div>
  );
}
