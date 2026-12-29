// An item's tab: a progress tracker through its three docs, Brief → Plan → Review (`lib/flow.ts`).
// The brief is what you want (`BriefPane.tsx`); submitting it starts the item's worker. The plan is
// the worker's graph of worker tasks (`PlanPane.tsx`), which you approve. Review is the item doc
// (`DocPane.tsx`): what was built, the decisions and the evidence, with comment threads. The tracker
// shows where each step stands and highlights the one that needs attention; every step can always be
// opened and nothing locks, since work goes back and forth. Each step has its own history, behind its
// History button. The source's copy of the item is its own viewer tab, and the item's sessions are in
// the Claude panel (its Sessions switcher). A worker waiting on a dialog shows as "Answer" in the
// header, which brings it up in the panel.

import { useEffect, useRef, useState } from "react";
import { api, BRIEF_DOC, ITEM_DOC, PLAN_DOC, type AgentState, type Flow, type Item, type PlannedTask } from "./lib/api";
import { DocPane } from "./DocPane";
import { BriefPane } from "./BriefPane";
import { PlanGraph, PlanPane } from "./PlanPane";
import { History } from "./History";
import { currentStep, openQuestions, openThreads, queued, shownView, stateFor, statusText, STEP_LABEL, stepState, VIEWS, type View } from "./lib/flow";
import { awaitingApproval } from "./lib/plangraph";
import { sameTarget, type PanelTarget } from "./lib/panel";

/** How long the doc counts as "being written" after it last changed while the session works. */
const WRITING_MS = 20_000;

/**
 * The item's pinned tab. Submitting the brief opens the item's worker and starts its work the first
 * time. Only you switch the step.
 */
export function ItemTab(props: {
  item: Item;
  flow: Flow | null;
  view: View | undefined;
  onView: (v: View) => void;
  states: AgentState[];
  /** What the Claude panel shows (App owns it), and how to show another session there. */
  shown: PanelTarget;
  onShow: (t: PanelTarget) => void;
  /** A doc changed here (a save, submit or restore): read it again. */
  onChanged: () => void;
}) {
  const { item, flow } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const shown = shownView(flow, props.view);
  const current = currentStep(flow);
  const status = stateFor(props.states, item);
  const writing = useWriting(flow?.doc ?? null) && status === "working";
  const worker: PanelTarget = { kind: "worker", slug: item.slug };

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
  const open = (v: View) => {
    setHistory(false);
    props.onView(v);
  };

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
      <nav className="tracker" aria-label="Item progress">
        <ol>
          {VIEWS.map((v, i) => {
            const st = flow ? stepState(flow, v) : { text: "", done: false };
            return (
              <li key={v} className={`track-step ${st.done ? "done" : ""} ${current === v ? "current" : ""}`}>
                {i > 0 && <span className="track-line" aria-hidden />}
                <button aria-current={shown === v ? "page" : undefined} className={shown === v ? "on" : ""} onClick={() => open(v)}>
                  <span className="track-dot" aria-hidden>
                    {st.done ? "✓" : i + 1}
                  </span>
                  <span className="track-text">
                    <span className="track-label">
                      {STEP_LABEL[v]}
                      {v === "review" && flow && writing && <span className="dot busy pulse" aria-label="Claude is writing" />}
                      {v === "review" && flow && !!openThreads(flow) && <span className="count" title="Open threads">💬{openThreads(flow)}</span>}
                      {v === "review" && flow && !!openQuestions(flow) && <span className="count question" title="Questions from Claude">?{openQuestions(flow)}</span>}
                    </span>
                    <span className="track-state">{st.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <span className="step-action">
          {flow && !flow.started && shown !== "brief" && (
            <button className="primary" onClick={submit} disabled={busy || !flow.brief?.trim()} title="Start the item's worker with the brief: it plans the work and runs agents to do it. After End session, submitting starts a new worker">
              {busy ? "Submitting…" : "Submit brief"}
            </button>
          )}
          <button aria-pressed={history} className={history ? "on" : ""} onClick={() => setHistory((h) => !h)} title={`Every version of the ${STEP_LABEL[shown].toLowerCase()}, by you or Claude`}>
            History
          </button>
        </span>
      </nav>
      {error && <div className="error item-error">{error}</div>}
      <div className="step-body">
        {flow &&
          (history ? (
            <StepHistory step={shown} slug={item.slug} flow={flow} onChanged={props.onChanged} onDone={() => setHistory(false)} />
          ) : (
            <Step step={shown} item={item} flow={flow} onChanged={props.onChanged} />
          ))}
      </div>
    </div>
  );
}

function Step({ step, item, flow, onChanged }: { step: View; item: Item; flow: Flow; onChanged: () => void }) {
  if (step === "brief") return <BriefPane key={item.slug} slug={item.slug} flow={flow} onChanged={onChanged} />;
  if (step === "plan") return <PlanPane key={item.slug} slug={item.slug} flow={flow} onChanged={onChanged} />;
  return (
    <DocPane
      key={item.slug}
      slug={item.slug}
      text={flow.doc}
      empty={
        flow.started
          ? "Review: what the worker built, the decisions behind it and the evidence for each criterion, as it works."
          : "Review: what the worker built and why, shared by you and Claude. Submit the brief to start, or write it yourself."
      }
      seen={flow.seen}
      authors={flow.authors}
      threads={flow.threads}
      queued={queued(flow)}
    />
  );
}

/** The step's own history: the brief's versions, the plan's, or the item doc's. */
function StepHistory({ step, slug, flow, onChanged, onDone }: { step: View; slug: string; flow: Flow; onChanged: () => void; onDone: () => void }) {
  const restored = () => {
    onChanged();
    onDone();
  };
  if (step === "brief") return <History key={`${slug}-brief`} slug={slug} doc={BRIEF_DOC} current={flow.brief} onRestored={restored} />;
  if (step === "plan")
    return (
      <History
        key={`${slug}-plan`}
        slug={slug}
        doc={PLAN_DOC}
        current={`${flow.tasks.plan.version}`}
        render={(text) => <PlanVersion text={text} flow={flow} />}
        restoreNote={`It becomes the plan again, as your edit${awaitingApproval(flow.tasks.plan) ? "" : ", and waits for your approval"}; tasks that started since stay out of it.`}
        onRestored={restored}
      />
    );
  return <History key={`${slug}-doc`} slug={slug} doc={ITEM_DOC} current={flow.doc} onRestored={restored} />;
}

/** A recorded plan version, drawn as the graph it was. */
function PlanVersion({ text, flow }: { text: string; flow: Flow }) {
  let plan: PlannedTask[];
  try {
    plan = JSON.parse(text);
  } catch {
    return <div className="doc-empty muted">This version can't be read.</div>;
  }
  return <PlanGraph tasks={plan.map((p) => ({ ...p, state: "planned" as const, summary: "", startedAt: 0 }))} agents={flow.agents} />;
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
