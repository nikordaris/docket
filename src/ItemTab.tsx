// An item's tab: a progress tracker through its three docs, Brief → Plan → Review (`lib/flow.ts`).
// The brief is what you want (`BriefPane.tsx`); submitting it starts the item's Claude session in
// plan mode. The plan is what Claude presents, which you comment on to refine it and approve with
// Claude's own choices (`PlanPane.tsx`). Review is the item doc (`ReviewPane.tsx`): what was built, the
// decisions and the evidence, with comment threads. It opens once you approve the plan, shows
// Building while Claude works, then waits for you to accept the work or keep building. Submitting
// the brief moves you to the plan, and approving the plan to Review. The steps go one way, by the
// item's docs (`lib/flow.ts`, `stage`): a step you've passed opens read-only, and only Start over
// goes back. The tracker
// shows where each step stands and highlights the one that needs attention. Each step has its own
// history, behind its History button. Left of the steps, the item's source and id (`GH:#50`) link to
// where it came from. Under the tracker, the Code strip (`CodePanel.tsx`) shows its branch and pull
// requests. The header shows the item's attention status (`lib/attention.ts`), and why its code
// needs you when it does. The item's
// sessions are in the Claude panel (its Sessions switcher). When a session is waiting on a dialog, the header says why and offers "Answer", which brings that
// session up in the panel: the session itself if it's the one blocked, else the task, ready to type
// into.

import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { sourceLabel } from "./lib/tabs";
import { api, BRIEF_DOC, ITEM_DOC, PLAN_DOC, type AgentState, type CodeState, type Flow, type Item } from "./lib/api";
import { CodePanel } from "./CodePanel";
import { codeReasons } from "./lib/code";
import { BriefPane } from "./BriefPane";
import { PlanPane } from "./PlanPane";
import { ReviewPane } from "./ReviewPane";
import { History } from "./History";
import { currentStep, stage, openQuestions, openThreads, shownView, stateFor, progressOf, STEP_LABEL, stepLocked, stepState, VIEWS, type View } from "./lib/flow";
import { attention, attentionDot, ATTENTION_LABEL } from "./lib/attention";
import { answerTarget, blockedSessions, reasonText, sameTarget, sessionLabel, type PanelTarget } from "./lib/panel";

/** How long the doc counts as "being written" after it last changed while the session works. */
const WRITING_MS = 20_000;

/**
 * The item's pinned tab. Submitting the brief opens the item's session and starts its work the first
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
  /** `answer`: opened by Answer, to type into its dialog. */
  onShow: (t: PanelTarget, opts?: { answer?: boolean }) => void;
  /** A doc changed here (a save, submit or restore): read it again. */
  onChanged: () => void;
  /** Approving the plan with clear context started a new session: attach the Claude panel to it. */
  onRestarted?: () => void;
  /** Where the item's code stands (`lib/code.ts`), and the app-wide problem reading GitHub. */
  code?: CodeState | null;
  codeProblem?: string;
}) {
  const { item, flow } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const shown = shownView(flow, props.view);
  const current = currentStep(flow);
  const status = stateFor(props.states, item);
  const writing = useWriting(flow ? flow.doc : undefined) && status === "working";
  const writingPlan = useWriting(flow ? flow.plan : undefined) && status === "working";

  const submit = async () => {
    if (!flow?.brief) return;
    setBusy(true);
    setError(null);
    try {
      await api.submitBrief(item.slug, flow.brief);
      props.onChanged();
      open("plan");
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
  const blocked = blockedSessions(props.states, item)[0];
  const answer = answerTarget(props.states, item);
  const progress = flow && progressOf(flow);
  const att = attention(item, progress, props.states, props.code);
  const codeWhy = att === "needs_you" && !blocked ? codeReasons(props.code, !!progress?.accepted, false) : [];

  return (
    <div className="item-tab">
      <header className="item-head">
        <span className="item-title" title={item.title}>
          {item.title}
        </span>
        {flow && (
          <span className={`item-status ${att ?? "none"}`} title="What the item needs from you, from its docs and its sessions">
            {att && <span className={`dot ${attentionDot(att)}`} />}
            {att ? ATTENTION_LABEL[att] : "Not started"}
          </span>
        )}
        {blocked && (blocked.task || blocked.msg || blocked.kind) && (
          <span className="item-reason" title={`${sessionLabel(blocked)}: ${reasonText(blocked)}`}>
            {blocked.task && <b>{blocked.task}: </b>}
            {reasonText(blocked)}
          </span>
        )}
        {codeWhy.length > 0 && (
          <span className="item-reason" title={codeWhy.map((r) => r.text).join("\n")}>
            {codeWhy.map((r) => r.text).join("; ")}
          </span>
        )}
        {answer && !sameTarget(props.shown, answer) && (
          <button
            className="item-chat primary"
            onClick={() => props.onShow(answer, { answer: true })}
            title={answer.kind === "task" ? `The ${answer.task} session is waiting on a dialog: show it in the Claude panel, to type into` : "The item's session is waiting on a dialog: show it in the Claude panel"}
          >
            Answer
          </button>
        )}
      </header>
      <nav className="tracker" aria-label="Item progress">
        {item.tags.url ? (
          <button className="link item-source" onClick={() => openUrl(item.tags.url!)} title={`Open ${item.id} where it came from: ${item.tags.url}`}>
            {sourceLabel(item)}
          </button>
        ) : (
          <span className="item-source muted" title={item.id}>
            {sourceLabel(item)}
          </span>
        )}
        <ol>
          {VIEWS.map((v, i) => {
            const st = flow ? stepState(flow, v, status) : { text: "", done: false, busy: false };
            const locked = stepLocked(flow, v);
            const doc = v === "plan" ? PLAN_DOC : ITEM_DOC;
            const badges = flow && !locked && v !== "brief";
            return (
              <li key={v} className={`track-step ${st.done ? "done" : ""} ${current === v ? "current" : ""} ${locked ? "locked" : ""}`}>
                {i > 0 && <span className="track-line" aria-hidden />}
                <button
                  aria-current={shown === v ? "page" : undefined}
                  className={shown === v ? "on" : ""}
                  onClick={() => open(v)}
                  disabled={locked}
                  title={locked ? "Review opens once you approve the plan, and Claude builds it" : undefined}
                >
                  <span className="track-dot" aria-hidden>
                    {st.done ? "✓" : i + 1}
                  </span>
                  <span className="track-text">
                    <span className="track-label">
                      {STEP_LABEL[v]}
                      {(st.busy || (badges && (v === "plan" ? writingPlan : writing))) && <span className="dot busy pulse" aria-label="Claude is at work" />}
                      {badges && !!openThreads(flow, doc) && <span className="count" title="Open threads">💬{openThreads(flow, doc)}</span>}
                      {badges && !!openQuestions(flow, doc) && <span className="count question" title="Questions from Claude">?{openQuestions(flow, doc)}</span>}
                    </span>
                    <span className="track-state">{st.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <span className="step-action">
          {flow && stage(flow) === "brief" && flow.briefSubmitted === null && shown !== "brief" && (
            <button className="primary" onClick={submit} disabled={busy || !flow.brief?.trim()} title="Start the item's Claude session with the brief: it plans the work in plan mode for you to approve.">
              {busy ? "Submitting…" : "Submit brief"}
            </button>
          )}
          <button aria-pressed={history} className={history ? "on" : ""} onClick={() => setHistory((h) => !h)} title={`Every version of the ${STEP_LABEL[shown].toLowerCase()}, by you or Claude`}>
            History
          </button>
        </span>
      </nav>
      <CodePanel slug={item.slug} code={props.code} problem={props.codeProblem} repo={item.tags.repo} />
      {error && <div className="error item-error">{error}</div>}
      <div className="step-body">
        {flow &&
          (history ? (
            <StepHistory step={shown} slug={item.slug} flow={flow} onChanged={props.onChanged} onDone={() => setHistory(false)} />
          ) : (
            <Step step={shown} item={item} flow={flow} status={status} onChanged={props.onChanged} onRestarted={props.onRestarted} onAdvance={open} />
          ))}
      </div>
    </div>
  );
}

function Step(props: {
  step: View;
  item: Item;
  flow: Flow;
  status: AgentState["status"] | null;
  onChanged: () => void;
  onRestarted?: () => void;
  /** A submit moved the work on: show the next step. */
  onAdvance: (v: View) => void;
}) {
  const { step, item, flow, status, onChanged } = props;
  if (step === "brief") return <BriefPane key={item.slug} slug={item.slug} flow={flow} onChanged={onChanged} onSubmitted={() => props.onAdvance("plan")} />;
  if (step === "plan")
    return (
      <PlanPane key={item.slug} slug={item.slug} flow={flow} status={status} onChanged={onChanged} onRestarted={props.onRestarted} onApproved={() => props.onAdvance("review")} />
    );
  return <ReviewPane key={item.slug} slug={item.slug} flow={flow} status={status} onChanged={onChanged} />;
}

/** The step's own history: the brief's versions, the plan's, or the item doc's. */
function StepHistory({ step, slug, flow, onChanged, onDone }: { step: View; slug: string; flow: Flow; onChanged: () => void; onDone: () => void }) {
  const restored = () => {
    onChanged();
    onDone();
  };
  if (step === "brief") return <History key={`${slug}-brief`} slug={slug} doc={BRIEF_DOC} current={flow.brief} onRestored={restored} />;
  if (step === "plan") return <History key={`${slug}-plan`} slug={slug} doc={PLAN_DOC} current={flow.plan} onRestored={restored} />;
  return <History key={`${slug}-doc`} slug={slug} doc={ITEM_DOC} current={flow.doc} onRestored={restored} />;
}

/** Whether `text` changed within the last `WRITING_MS`, re-rendering when that runs out. `undefined`
 * is not loaded yet: the first text that loads is no change. */
function useWriting(text: string | null | undefined): boolean {
  const last = useRef<{ text: string | null | undefined; at: number } | null>(null);
  const [, tick] = useState(0);
  const now = Date.now();
  if (!last.current || last.current.text === undefined) last.current = { text, at: 0 };
  else if (last.current.text !== text) last.current = { text, at: now };
  const recent = now - last.current.at < WRITING_MS;
  useEffect(() => {
    if (!recent) return;
    const t = window.setTimeout(() => tick((n) => n + 1), WRITING_MS);
    return () => clearTimeout(t);
  });
  return recent;
}
