// An item's tab: the brief, the worker plan (`PlanPane.tsx`), the item doc, the source's copy of the
// item, the doc's history, and the item's Claude sessions. Submitting the brief starts the item's worker (`BriefPane.tsx`); until
// then the tab opens on the brief, and the header offers Submit brief. There are no stages and nothing locks: the doc is
// one versioned doc for the item's whole life (see `src-tauri/src/itemdoc.rs`). Chats happen in the
// Claude panel, which shows the item's worker when the item is selected; the Session view lists the
// item's sessions as a tree (`SessionTree.tsx`) and picks which one the panel shows. A worker
// waiting on a dialog shows as "Answer" in the header, which brings it up in the panel.

import { useEffect, useRef, useState } from "react";
import { api, type AgentState, type DocTab, type Flow, type Item } from "./lib/api";
import type { Selection } from "./lib/selection";
import { DocView } from "./Viewer";
import { DocPane } from "./DocPane";
import { BriefPane } from "./BriefPane";
import { PlanPane } from "./PlanPane";
import { awaitingApproval } from "./lib/plangraph";
import { History } from "./History";
import { briefChanged, openQuestions, openThreads, queued, shownView, sourceKind, stateFor, statusText, unread, VIEWS, type View } from "./lib/flow";
import { sameTarget, type PanelTarget } from "./lib/panel";
import { SessionTree } from "./SessionTree";

/** How long the doc counts as "being written" after it last changed while the session works. */
const WRITING_MS = 20_000;

/**
 * The item's pinned tab. Submitting the brief opens the item's worker and starts its work the first
 * time. Only you switch the view.
 */
export function ItemTab(props: {
  item: Item;
  flow: Flow | null;
  /** The source's copy of the item (`item.md`). */
  doc: DocTab | null;
  view: View | undefined;
  onView: (v: View) => void;
  states: AgentState[];
  /** What the Claude panel shows (App owns it), and how to show another session there. */
  shown: PanelTarget;
  onShow: (t: PanelTarget) => void;
  onSelect: (s: Selection) => void;
  /** The doc changed here (a restore): read it again. */
  onChanged: () => void;
}) {
  const { item, flow } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = shownView(flow, props.view);
  const status = stateFor(props.states, item);
  const writing = useWriting(flow?.doc ?? null) && status === "working";

  const submit = async () => {
    if (!flow?.brief) return;
    setBusy(true);
    setError(null);
    try {
      await api.submitBrief(item.slug, flow.brief);
      props.onChanged();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const label = (v: View) => (v === "brief" ? "Brief" : v === "plan" ? "Plan" : v === "doc" ? "Doc" : v === "item" ? sourceKind(item) : v === "history" ? "History" : "Session");
  const worker: PanelTarget = { kind: "worker", slug: item.slug };

  return (
    <div className="item-tab">
      <header className="item-head">
        <span className="item-title" title={item.title}>
          {item.title}
        </span>
        {flow?.started && (
          <span className={`item-status ${status ?? ""}`}>
            <span className={`dot ${status === "working" ? "busy pulse" : status === "blocked" ? "err" : "ok"}`} />
            {statusText(status)}
          </span>
        )}
        {status === "blocked" && !sameTarget(props.shown, worker) && (
          <button className="item-chat primary" onClick={() => props.onShow(worker)} title="The item's worker is waiting on a dialog: show it in the Claude panel">
            Answer
          </button>
        )}
      </header>
      <nav className="stepper" aria-label="Item views">
        {VIEWS.map((v) => (
          <span key={v} className="step-wrap">
            <button className={`step ${shown === v ? "on" : ""}`} aria-current={shown === v ? "page" : undefined} onClick={() => props.onView(v)}>
              {label(v)}
              {v === "brief" && flow && briefChanged(flow) && <span className="unread" aria-label="Changed since you submitted it" />}
              {v === "plan" && flow && awaitingApproval(flow.tasks.plan) && <span className="count question" title="The worker plan is waiting for your approval">✓?</span>}
              {v === "doc" && flow && (
                <>
                  {writing && <span className="dot busy pulse" aria-label="Claude is writing" />}
                  {unread(flow) && !writing && <span className="unread" aria-label="Changed since you looked" />}
                  {!!openThreads(flow) && <span className="count" title="Open threads">💬{openThreads(flow)}</span>}
                  {!!openQuestions(flow) && <span className="count question" title="Questions from Claude">?{openQuestions(flow)}</span>}
                </>
              )}
            </button>
          </span>
        ))}
        <span className="step-action">
          {flow && !flow.started && shown !== "brief" && (
            <button className="primary" onClick={submit} disabled={busy || !flow.brief?.trim()} title="Start the item's worker with the brief: it plans the work and runs agents to do it. After End session, submitting starts a new worker">
              {busy ? "Submitting…" : "Submit brief"}
            </button>
          )}
        </span>
      </nav>
      {error && <div className="error item-error">{error}</div>}
      <div className="step-body">
        {shown === "brief" ? (
          flow ? <BriefPane key={item.slug} slug={item.slug} flow={flow} onChanged={props.onChanged} /> : null
        ) : shown === "plan" ? (
          flow ? <PlanPane key={item.slug} slug={item.slug} flow={flow} onChanged={props.onChanged} /> : null
        ) : shown === "session" ? (
          <SessionTree item={item} states={props.states} shown={props.shown} onShow={props.onShow} />
        ) : shown === "item" ? (
          props.doc ? (
            <DocView doc={props.doc} onSelect={props.onSelect} />
          ) : (
            <div className="doc-empty muted">Loading…</div>
          )
        ) : shown === "history" ? (
          <History
            key={item.slug}
            slug={item.slug}
            current={flow?.doc ?? null}
            onRestored={() => {
              props.onChanged();
              props.onView("doc");
            }}
          />
        ) : flow ? (
          <DocPane
            key={item.slug}
            slug={item.slug}
            text={flow.doc}
            empty={
              flow.started
                ? "Claude is writing the plan here…"
                : "The item doc: the plan, then what was built and why, shared by you and Claude. Submit the brief to start, or write it yourself."
            }
            seen={flow.seen}
            authors={flow.authors}
            threads={flow.threads}
            queued={queued(flow)}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Whether `text` changed within the last `WRITING_MS`, re-rendering when that runs out. */
function useWriting(text: string | null): boolean {
  const last = useRef<{ text: string | null; at: number } | null>(null);
  const [, tick] = useState(0);
  const now = Date.now();
  if (!last.current) last.current = { text, at: 0 };
  else if (last.current.text !== text) last.current = { text, at: now };
  const recent = now - last.current.at < WRITING_MS;
  useEffect(() => {
    if (!recent) return;
    const t = window.setTimeout(() => tick((n) => n + 1), WRITING_MS);
    return () => clearTimeout(t);
  });
  return recent;
}
