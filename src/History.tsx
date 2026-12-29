import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ITEM_DOC, type HistoryDoc, type Version } from "./lib/api";
import { renderMarkdownLines } from "./lib/markdown";
import { changedLines } from "./lib/linediff";
import { ask } from "./lib/ask";

/** "3m ago", "2h ago", or the date. */
export function when(at: number, now = Date.now() / 1000): string {
  const s = Math.max(0, now - at);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(at * 1000).toLocaleDateString();
}

/**
 * One doc's history: every version of the item doc, the brief or the worker plan, newest first, with
 * who made it. Picking one shows it: a Markdown doc with what differs from the current one
 * highlighted, or the plan as `render` draws it. Restoring it adds it as a new version; nothing in the
 * history is ever lost.
 */
export function History(props: {
  slug: string;
  /** Which doc (default the item doc). */
  doc?: HistoryDoc;
  /** Its current text, to compare with (and to reload the list when it changes). */
  current: string | null;
  /** How to show a version that isn't Markdown (the plan). */
  render?: (text: string) => ReactNode;
  /** What restoring does, said in the confirm. */
  restoreNote?: string;
  onRestored: () => void;
}) {
  const { slug } = props;
  const doc = props.doc ?? ITEM_DOC;
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .docHistory(slug, doc)
      .then((v) => live && setVersions(v))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [slug, doc, props.current]);

  useEffect(() => {
    if (!picked) return setText(null);
    let live = true;
    api
      .docVersion(slug, picked, doc)
      .then((t) => live && setText(t))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [slug, doc, picked]);

  const html = useMemo(() => (props.render ? "" : renderMarkdownLines(text ?? "")), [text, props.render]);
  const differs = useMemo(
    () => (props.render || text === null || props.current === null ? new Set<number>() : changedLines(props.current, text)),
    [text, props.current, props.render],
  );
  const latest = versions?.[0]?.id;

  const restore = async (v: Version) => {
    const note = props.restoreNote ?? "It becomes the doc's newest version; nothing is lost.";
    if (!(await ask(`Restore the version from ${when(v.at)} ("${v.summary}")? ${note}`, "Restore"))) return;
    try {
      await api.restoreDoc(slug, v.id, doc);
      props.onRestored();
    } catch (e) {
      setError(String(e));
    }
  };

  const chosen = versions?.find((v) => v.id === picked);
  return (
    <div className="doc-pane history">
      <aside className="versions" aria-label="Versions">
        {error && <div className="error">{error}</div>}
        {versions === null ? (
          <p className="muted">Loading…</p>
        ) : versions.length === 0 ? (
          <p className="muted">No versions yet. Every change, by you or Claude, becomes one.</p>
        ) : (
          <ol>
            {versions.map((v) => (
              <li key={v.id}>
                <button className={`version ${picked === v.id ? "on" : ""}`} aria-current={picked === v.id ? "true" : undefined} onClick={() => setPicked(v.id)}>
                  <span className={`who ${v.author}`}>{v.author === "you" ? "You" : "Claude"}</span>
                  <span className="summary">{v.summary}</span>
                  <span className="muted small">
                    {when(v.at)}
                    {v.id === latest && " · current"}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </aside>
      <div className="doc-main">
        {chosen && (
          <div className="doc-tools">
            <span className="muted">{chosen.id === latest ? "The current version." : props.render ? "An earlier version." : "Highlighted: what differs from the current doc."}</span>
            {chosen.id !== latest && (
              <button className="primary" onClick={() => restore(chosen)}>
                Restore this version
              </button>
            )}
          </div>
        )}
        {text === null ? (
          <div className="doc-empty muted">Pick a version to see it.</div>
        ) : props.render ? (
          props.render(text)
        ) : (
          <div
            className="doc"
            ref={(el) => {
              if (!el) return;
              for (const b of Array.from(el.querySelectorAll<HTMLElement>("[data-line]"))) {
                const start = Number(b.dataset.line);
                const end = Number(b.dataset.lineEnd);
                let on = false;
                for (let l = start; l < end; l++) if (differs.has(l)) on = true;
                b.classList.toggle("changed", on);
              }
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </div>
    </div>
  );
}
