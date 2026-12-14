import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdownLines } from "./lib/markdown";
import { changedLines } from "./lib/linediff";
import { selectionIn, type Selection } from "./lib/selection";
import { api, type Author, type FlowDoc, type Thread, type ThreadDoc } from "./lib/api";
import { anchor } from "./lib/anchors";
import { Composer, ThreadCard, ThreadsBar, useRun, type Draft } from "./Threads";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

/** A new comment, under the block its passage is in. */
interface Compose extends Draft {
  block: string;
}

/**
 * A rendered Markdown doc with its comment threads inline, under the passage each one quotes (as the
 * Changes tab shows them under their line): the plan, the Artifact, or a pull request's summary. The
 * plan has an Edit toggle until it locks (CodeMirror on the source, saved through Docket so the change
 * is yours). Showing a flow doc marks it seen, and so does leaving it.
 *
 * Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
 * recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
 * the doc too, Claude's blocks have a bar.
 */
export function DocPane(props: {
  slug: string;
  doc: ThreadDoc;
  /** The pull request, for its review summary (not marked seen; the header's Submit review sends). */
  pr?: string;
  /** Who answers its threads. */
  session?: string;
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
  const threadsRun = useRun();
  const html = useMemo(() => renderMarkdownLines(text ?? ""), [text]);
  // What you'd seen when you came in; changes since are highlighted until Mark read.
  const [baseline, setBaseline] = useState<string | null>(props.seen);
  const changed = useMemo(() => (baseline === null || text === null ? new Set<number>() : changedLines(baseline, text)), [baseline, text]);
  const showAuthors = props.authors.includes("you") && props.authors.includes("claude");
  const [compose, setCompose] = useState<Compose | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  // Where threads show: a slot after the block their passage is in, by block key.
  const slotEls = useRef(new Map<string, HTMLElement>());
  const [placed, setPlaced] = useState<{ slots: [string, HTMLElement][]; at: Map<string, string> }>({ slots: [], at: new Map() });

  const docThreads = props.threads.filter((t) => t.doc === doc);
  const anchorKey = JSON.stringify(docThreads.map((t) => [t.id, t.quote, t.heading, t.resolved]));
  // Mark each thread's passage after every render of the doc (React leaves the marks alone until the
  // HTML changes), and put a slot for its card after the passage's block. Resolved threads keep their
  // place but lose the highlight, unless you're looking at one.
  useLayoutEffect(() => {
    const root = body.current;
    if (!root) return;
    // The slots stay where they are while marking (taking them out would shorten the doc and lose
    // your scroll place); their text (quotes!) is skipped instead.
    const scrolled = root.scrollTop;
    markBlocks(root, changed, showAuthors ? props.authors : []);
    const gone = anchor(root, docThreads, ".inline-slot");
    const at = new Map<string, string>();
    const blocks = new Map<string, Element>();
    for (const m of Array.from(root.querySelectorAll<HTMLElement>("mark.anchor"))) {
      const id = m.dataset.thread!;
      const t = docThreads.find((x) => x.id === id);
      m.classList.toggle("active", id === active);
      m.classList.toggle("resolved", !!t?.resolved && id !== active);
      if (at.has(id)) continue;
      const b = blockOf(m, root);
      if (!b) continue;
      at.set(id, keyOf(b, root));
      blocks.set(keyOf(b, root), b);
    }
    if (compose) {
      const b = blockAt(compose.block, root);
      if (b) blocks.set(compose.block, b);
    }
    const slots: [string, HTMLElement][] = [];
    for (const [key, b] of blocks) {
      const el = slotEls.current.get(key) ?? Object.assign(document.createElement("div"), { className: "inline-slot" });
      slotEls.current.set(key, el);
      if (b.nextElementSibling !== el) b.after(el);
      slots.push([key, el]);
    }
    for (const [key, el] of [...slotEls.current]) {
      if (blocks.has(key)) continue;
      el.remove();
      slotEls.current.delete(key);
    }
    if (root.scrollTop !== scrolled) root.scrollTop = scrolled;
    setPlaced((was) => (sameSlots(was.slots, slots) && sameMap(was.at, at) ? was : { slots, at }));
    setMissing((was) => ([...was].sort().join() === [...gone].sort().join() ? was : gone));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, anchorKey, active, compose?.block, draft === null, changed, showAuthors, props.authors.join()]);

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

  const card = (t: Thread, isMissing: boolean) => (
    <ThreadCard
      key={t.id}
      slug={slug}
      thread={t}
      missing={isMissing}
      active={active === t.id}
      onActive={() => setActive(t.id)}
      onDeactivate={() => active === t.id && setActive(null)}
      run={threadsRun.run}
    />
  );
  const lost = docThreads.filter((t) => missing.has(t.id));
  const session = props.session ?? (doc === "plan.md" ? "planning session" : "build session");
  const inSlot = (e: React.SyntheticEvent) => !!(e.target as HTMLElement).closest?.(".inline-slot");

  return (
    <div className="doc-pane">
      <div className="doc-tools">
        {props.note && <span className="muted">{props.note}</span>}
        {props.canComment && text !== null && draft === null && !docThreads.length && (
          <span className="muted small">Select text to comment on it.</span>
        )}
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
      {text !== null && draft === null && (
        <div className="doc-bar">
          <ThreadsBar
            slug={slug}
            threads={docThreads}
            queued={props.queued}
            showSubmit={!props.pr}
            session={session}
            error={threadsRun.error}
            run={threadsRun.run}
          />
          {lost.length > 0 && (
            <section className="outdated" aria-label="Comments whose text changed">
              {lost.map((t) => card(t, true))}
            </section>
          )}
        </div>
      )}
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
            if (inSlot(e)) return;
            const mark = (e.target as HTMLElement).closest("mark.anchor") as HTMLElement | null;
            if (mark?.dataset.thread) setActive(mark.dataset.thread);
            const a = (e.target as HTMLElement).closest("a");
            if (a) {
              e.preventDefault();
              const href = a.getAttribute("href");
              if (href && /^(https?:|mailto:)/i.test(href)) openUrl(href);
            }
          }}
          onMouseUp={(e) => {
            if (inSlot(e) || !body.current) return;
            const s = selectionIn(body.current, doc);
            if (!s) return;
            if (!props.canComment) return props.onSelect(s);
            const range = window.getSelection()!.getRangeAt(0);
            const b = blockOf(range.startContainer, body.current);
            if (b) setCompose({ quote: s.text, heading: s.heading ?? null, block: keyOf(b, body.current) });
          }}
        />
      )}
      {draft === null &&
        placed.slots.map(([key, el]) =>
          createPortal(
            <>
              {docThreads.filter((t) => placed.at.get(t.id) === key).map((t) => card(t, false))}
              {compose?.block === key && (
                <Composer
                  quote={compose.quote}
                  placeholder="Comment on this passage…"
                  onCancel={() => setCompose(null)}
                  onSend={async (body) => {
                    const ok = await threadsRun.run(() => api.addComment(slug, { doc, quote: compose.quote, heading: compose.heading, body, pr: props.pr }));
                    if (ok) {
                      setCompose(null);
                      window.getSelection()?.removeAllRanges();
                    }
                  }}
                />
              )}
            </>,
            el,
            key,
          ),
        )}
    </div>
  );
}

const TABLE_PART = /^(TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|CAPTION|COLGROUP|COL)$/;

/** The block a node is in, for its threads to show under: the innermost block with a source line (a
 * paragraph, a list item, a heading), or the whole table for anything in one. */
function blockOf(node: Node, root: HTMLElement): Element | null {
  let el: Element | null = node instanceof Element ? node : node.parentElement;
  const table = el?.closest("table");
  if (table && root.contains(table)) el = table;
  el = el?.closest("[data-line]") ?? el;
  if (el && TABLE_PART.test(el.tagName)) el = el.closest("table");
  // Fall back to the top-level block.
  if (!el || !root.contains(el) || el === root) {
    el = node instanceof Element ? node : node.parentElement;
    while (el && el.parentElement !== root) el = el.parentElement;
  }
  return el && el !== root ? el : null;
}

/** The block `keyOf` gave `key`, as `blockOf` picks it: a list's first item, not the list that starts on
 * the same line. */
function blockAt(key: string, root: HTMLElement): Element | null {
  if (key.startsWith("top:")) return topBlocks(root)[Number(key.slice(4))] ?? null;
  const all = Array.from(root.querySelectorAll(`[data-line="${key}"]`)).filter((el) => !el.closest(".inline-slot"));
  const last = all.pop();
  return last ? blockOf(last, root) : null;
}

/** A block's key: its source line, else its place among the doc's top-level blocks. */
function keyOf(el: Element, root: HTMLElement): string {
  const line = (el as HTMLElement).dataset?.line;
  return line ?? `top:${topBlocks(root).indexOf(el)}`;
}

/** The doc's own top-level blocks (not the slots between them). */
function topBlocks(root: HTMLElement): Element[] {
  return Array.from(root.children).filter((c) => !c.classList.contains("inline-slot"));
}

function sameSlots(a: [string, HTMLElement][], b: [string, HTMLElement][]) {
  return a.length === b.length && a.every(([k, el], i) => b[i][0] === k && b[i][1] === el);
}

function sameMap(a: Map<string, string>, b: Map<string, string>) {
  return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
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
