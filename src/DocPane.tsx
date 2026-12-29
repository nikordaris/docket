import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdownLines } from "./lib/markdown";
import { changedLines } from "./lib/linediff";
import { selectionIn } from "./lib/selection";
import { api, ITEM_DOC, type Author, type SharedDoc, type Thread } from "./lib/api";
import { anchor } from "./lib/anchors";
import { Threads, type Draft } from "./Threads";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

/**
 * The item doc, or the plan (`doc`): rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
 * as a version by you). Showing it marks it seen, and so does leaving it.
 *
 * Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
 * recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
 * the doc too, Claude's blocks have a bar.
 */
export function DocPane(props: {
  slug: string;
  /** Which doc: the item doc (the default) or the plan. */
  doc?: SharedDoc;
  /** Shown under the doc, in the same scroll (the plan's worker tasks). */
  after?: ReactNode;
  text: string | null;
  /** Shown while there's no doc yet. */
  empty: string;
  /** The text when you last looked (none: you haven't, so nothing is marked new). */
  seen: string | null;
  /** Who wrote each line of `text`. */
  authors: Author[];
  /** The doc's threads. */
  threads: Thread[];
  /** Your unsent messages. */
  queued: number;
  /** Where they're sent from, when not the comments' own Submit button (`Threads`). */
  sentBy?: string;
  /** Why the doc can't be changed any more (a step you've passed): no editing or new comments. */
  readOnly?: string;
}) {
  const { slug, text } = props;
  const doc = props.doc ?? ITEM_DOC;
  const body = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const html = useMemo(() => renderMarkdownLines(text ?? ""), [text]);
  // What you'd seen when you came in; changes since are highlighted until Mark read.
  const [baseline, setBaseline] = useState<string | null>(props.seen);
  const changed = useMemo(() => (baseline === null || text === null ? new Set<number>() : changedLines(baseline, text)), [baseline, text]);
  const showAuthors = props.authors.includes("you") && props.authors.includes("claude");
  const [compose, setCompose] = useState<Draft | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  // Mark each thread's passage after every render of the doc (React leaves the marks alone until the
  // HTML changes). Threads whose text is gone are listed as "text changed".
  // Resolved threads aren't marked, unless you're looking at one (expanded or reopened).
  const shownThreads = props.threads.filter((t) => !t.resolved || t.id === active);
  const anchorKey = JSON.stringify(shownThreads.map((t) => [t.id, t.quote, t.heading]));
  useLayoutEffect(() => {
    if (!body.current) return;
    markBlocks(body.current, changed, showAuthors ? props.authors : []);
    const gone = anchor(body.current, shownThreads);
    for (const m of Array.from(body.current.querySelectorAll("mark.anchor"))) m.classList.toggle("active", (m as HTMLElement).dataset.thread === active);
    setMissing((was) => ([...was].sort().join() === [...gone].sort().join() ? was : gone));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, anchorKey, active, draft === null, changed, showAuthors, props.authors.join()]);

  // Seen when shown, and again when you leave (whatever arrived while you read it).
  useEffect(() => {
    if (text === null) return;
    void api.markSeen(slug, doc).catch(() => {});
  }, [slug, doc, text]);
  useEffect(() => () => void api.markSeen(slug, doc).catch(() => {}), [slug, doc]);

  const save = async () => {
    if (draft === null) return;
    try {
      await api.saveDoc(slug, draft, doc);
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  };

  const tab: FileTab | null =
    draft === null ? null : { path: doc, label: doc, content: draft, saved: text ?? "", readOnly: false, diskChanged: null, problem: null };

  return (
    <div className="doc-pane with-threads">
      <div className={`doc-main ${props.after ? "scrolls" : ""}`}>
      <div className="doc-tools">
        {changed.size > 0 && draft === null && (
          <button onClick={() => setBaseline(text)} title="Clear the highlights on what changed since you last looked">
            Mark read
          </button>
        )}
        {error && <span className="error">{error}</span>}
        {props.readOnly && <span className="muted">{props.readOnly}</span>}
        {draft === null && !props.readOnly && (
          <button onClick={() => setDraft(text ?? "")} title="Edit the doc's Markdown; saving makes a new version">
            {text === null ? "Write it" : "Edit"}
          </button>
        )}
        {draft !== null && (
          <>
            <button className="primary" onClick={save} disabled={draft === (text ?? "")}>
              Save
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
          </>
        )}
      </div>
      {tab ? (
        <FileEditor tab={tab} onEdit={setDraft} onSave={save} onReload={() => {}} onKeep={() => {}} onSelect={() => {}} />
      ) : text === null ? (
        <div className="doc-empty muted">{props.empty}</div>
      ) : (
        <div
          className="doc"
          ref={body}
          dangerouslySetInnerHTML={{ __html: html }}
          onClick={(e) => {
            const mark = (e.target as HTMLElement).closest("mark.anchor") as HTMLElement | null;
            if (mark?.dataset.thread) setActive(mark.dataset.thread);
            const a = (e.target as HTMLElement).closest("a");
            if (a) {
              e.preventDefault();
              const href = a.getAttribute("href");
              if (href && /^(https?:|mailto:)/i.test(href)) openUrl(href);
            }
          }}
          onMouseUp={() => {
            if (props.readOnly) return;
            const s = body.current && selectionIn(body.current, doc);
            if (!s) return;
            setCompose({ quote: s.text, heading: s.heading ?? null });
          }}
        />
      )}
      {draft === null && props.after}
      </div>
      {text !== null && (
        <Threads
          slug={slug}
          doc={doc}
          threads={props.threads}
          missing={missing}
          queued={props.queued}
          sentBy={props.sentBy}
          readOnly={props.readOnly}
          draft={compose}
          onDraftDone={() => {
            setCompose(null);
            window.getSelection()?.removeAllRanges();
          }}
          active={active}
          onActive={setActive}
        />
      )}
    </div>
  );
}

/**
 * Tag the rendered blocks: `.changed` when one of a block's own lines (not those of blocks inside it)
 * is in `changed`; `.by-claude` when Claude wrote any of them.
 */
function markBlocks(root: HTMLElement, changed: Set<number>, authors: Author[]) {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-line]"))) {
    const start = Number(el.dataset.line);
    const end = Number(el.dataset.lineEnd);
    const inner = Array.from(el.querySelectorAll<HTMLElement>("[data-line]")).map((c) => [Number(c.dataset.line), Number(c.dataset.lineEnd)]);
    let isChanged = false;
    let byClaude = false;
    for (let l = start; l < end; l++) {
      if (inner.some(([a, b]) => l >= a && l < b)) continue;
      if (changed.has(l)) isChanged = true;
      if (authors[l] === "claude") byClaude = true;
    }
    el.classList.toggle("changed", isChanged);
    el.classList.toggle("by-claude", byClaude);
  }
}
