import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdownLines } from "./lib/markdown";
import { changedLines } from "./lib/linediff";
import { selectionIn, type Selection } from "./lib/selection";
import { api, type Author, type FlowDoc, type Thread, type ThreadDoc } from "./lib/api";
import { anchor } from "./lib/anchors";
import { Threads, type Draft } from "./Threads";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

/**
 * The plan or the Artifact: rendered Markdown. The plan has an Edit toggle until it locks (CodeMirror on
 * the source, saved through Docket so the change is yours); the Artifact is never editable. Showing it
 * marks it seen, and so does leaving it.
 *
 * Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
 * recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
 * the doc too, Claude's blocks have a bar.
 */
export function DocPane(props: {
  slug: string;
  doc: ThreadDoc;
  /** The pull request, for its review summary (not marked seen; Submit opens the dialog). */
  pr?: string;
  /** Who answers its threads. */
  session?: string;
  onSubmit?: () => void;
  text: string | null;
  editable: boolean;
  /** Shown while there's no doc yet. */
  empty: string;
  /** Says why it can't be edited (e.g. locked). */
  note?: string;
  /** The text when you last looked (none: you haven't, so nothing is marked new). */
  seen: string | null;
  /** Who wrote each line of `text`. */
  authors: Author[];
  /** This doc's threads. */
  threads: Thread[];
  /** New comments allowed (not on the locked plan). */
  canComment: boolean;
  /** Your unsent messages that Submit sends. */
  queued: number;
  /** A selection, when you can't comment: it goes to the chat instead. */
  onSelect: (s: Selection) => void;
}) {
  const { slug, doc, text } = props;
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
  const seenDoc = props.pr ? null : (doc as FlowDoc);
  useEffect(() => {
    if (text === null || !seenDoc) return;
    void api.markSeen(slug, seenDoc).catch(() => {});
  }, [slug, seenDoc, text]);
  useEffect(() => () => void (seenDoc && api.markSeen(slug, seenDoc).catch(() => {})), [slug, seenDoc]);
  useEffect(() => {
    if (!props.editable) setDraft(null);
  }, [props.editable]);

  const save = async () => {
    if (draft === null) return;
    try {
      await api.saveDoc(slug, doc as FlowDoc, draft);
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  };

  const tab: FileTab | null =
    draft === null ? null : { path: doc, label: doc, content: draft, saved: text ?? "", readOnly: false, diskChanged: null, problem: null };

  const docThreads = props.threads.filter((t) => t.doc === doc);
  return (
    <div className="doc-pane with-threads">
      <div className="doc-main">
      <div className="doc-tools">
        {props.note && <span className="muted">{props.note}</span>}
        {changed.size > 0 && draft === null && (
          <button onClick={() => setBaseline(text)} title="Clear the highlights on what changed since you last looked">
            Mark read
          </button>
        )}
        {error && <span className="error">{error}</span>}
        {props.editable && draft === null && (
          <button onClick={() => setDraft(text ?? "")} title="Edit the plan's Markdown">
            Edit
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
            const s = body.current && selectionIn(body.current, doc);
            if (!s) return;
            if (props.canComment) setCompose({ quote: s.text, heading: s.heading ?? null });
            else props.onSelect(s);
          }}
        />
      )}
      </div>
      {text !== null && (
        <Threads
          slug={slug}
          doc={doc}
          pr={props.pr}
          session={props.session}
          onSubmit={props.onSubmit}
          threads={docThreads}
          missing={missing}
          canComment={props.canComment}
          queued={props.queued}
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
