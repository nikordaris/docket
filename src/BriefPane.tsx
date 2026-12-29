// The brief: the doc you write to start an item's work with its Claude session, holding intent and
// context (see `brief.md` in `src-tauri/src/itemdoc.rs`). It starts as the source's copy of the item.
// You edit it here, saved as versions, and Submit brief sends it to the session. The first submit starts
// the session with the whole brief; later ones send what changed since the last submit, which is
// highlighted here until you submit it.

import { openUrl } from "@tauri-apps/plugin-opener";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { renderMarkdownLines } from "./lib/markdown";
import { changedLines } from "./lib/linediff";
import { briefChanged } from "./lib/flow";
import { api, type Flow } from "./lib/api";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

export function BriefPane(props: {
  slug: string;
  flow: Flow;
  /** The brief was saved or submitted: read the flow again. */
  onChanged: () => void;
  /** The brief was submitted: Claude plans next. */
  onSubmitted?: () => void;
}) {
  const { slug, flow } = props;
  const text = flow.brief ?? "";
  const body = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const html = useMemo(() => renderMarkdownLines(text), [text]);
  const changed = useMemo(
    () => (flow.briefSubmitted === null ? new Set<number>() : changedLines(flow.briefSubmitted, text)),
    [flow.briefSubmitted, text],
  );
  useLayoutEffect(() => {
    if (!body.current) return;
    for (const el of Array.from(body.current.querySelectorAll<HTMLElement>("[data-line]"))) {
      const start = Number(el.dataset.line);
      const end = Number(el.dataset.lineEnd);
      let c = false;
      for (let l = start; l < end; l++) if (changed.has(l)) c = true;
      el.classList.toggle("changed", c);
    }
  }, [html, changed, draft === null]);

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      setDraft(null);
      props.onChanged();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () => (draft === null ? Promise.resolve() : run(() => api.saveBrief(slug, draft)));
  const submit = () => run(() => api.submitBrief(slug, draft ?? text).then(() => props.onSubmitted?.()));

  const pending = draft !== null ? draft !== flow.briefSubmitted : briefChanged(flow) || !flow.started;
  const state = !flow.started
    ? "Not submitted: Claude starts planning when you submit the brief."
    : flow.briefSubmitted === null
      ? "Not submitted yet."
      : briefChanged(flow)
        ? "Changed since you submitted it."
        : "Submitted to Claude.";
  const tab: FileTab | null =
    draft === null ? null : { path: "brief.md", label: "brief.md", content: draft, saved: text, readOnly: false, diskChanged: null, problem: null };

  return (
    <div className="doc-pane brief-pane">
      <div className="doc-tools">
        <span className="muted">{state}</span>
        {error && <span className="error">{error}</span>}
        {draft === null ? (
          <button onClick={() => setDraft(text)} title="Edit the brief's Markdown; saving makes a new version">
            Edit
          </button>
        ) : (
          <>
            <button onClick={save} disabled={busy || draft === text}>
              Save
            </button>
            <button onClick={() => setDraft(null)} disabled={busy}>
              Cancel
            </button>
          </>
        )}
        <button
          className="primary"
          onClick={submit}
          disabled={busy || !pending || !(draft ?? text).trim()}
          title={
            flow.started
              ? "Send Claude what changed in the brief since you last submitted it"
              : "Start the item's Claude session with this brief: it plans the work in plan mode for you to approve"
          }
        >
          {busy ? "Submitting…" : "Submit brief"}
        </button>
      </div>
      {tab ? (
        <FileEditor tab={tab} onEdit={setDraft} onSave={save} onReload={() => {}} onKeep={() => {}} onSelect={() => {}} />
      ) : (
        <div
          className="doc"
          ref={body}
          dangerouslySetInnerHTML={{ __html: html }}
          onClick={(e) => {
            const a = (e.target as HTMLElement).closest("a");
            if (!a) return;
            e.preventDefault();
            const href = a.getAttribute("href");
            if (href && /^(https?:|mailto:)/i.test(href)) openUrl(href);
          }}
        />
      )}
    </div>
  );
}
