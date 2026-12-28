// The plan: what the item's session presents in Claude's plan mode (`plan.md`; a hook saves it
// when Claude calls ExitPlanMode, see `src-tauri/hooks/plan_hook.py`). You edit and comment on it
// like the item doc (`DocPane.tsx`), and approve it with a split button of Claude Code's own plan
// approval choices, in its words (`PLAN_APPROVALS`). The main button names the default choice and
// takes it in one click; the arrow shows the rest. Approving restarts the session in the permission mode you chose, and
// it builds the plan. "No, keep planning" sends it what to change instead.

import { useState } from "react";
import { api, PLAN_APPROVALS, PLAN_DOC, type Approval, type Flow } from "./lib/api";
import { DocPane } from "./DocPane";
import { awaitingApproval, docThreads, queued } from "./lib/flow";

const MODE_TEXT: Record<string, string> = {
  acceptEdits: "You approved the plan: Claude builds it and auto-accepts edits.",
  default: "You approved the plan: Claude builds it and asks before each edit.",
};

export function PlanPane(props: { slug: string; flow: Flow; onChanged: () => void }) {
  const { slug, flow } = props;
  const waiting = awaitingApproval(flow);
  const state =
    flow.mode !== null
      ? (MODE_TEXT[flow.mode] ?? `You approved the plan (${flow.mode}).`)
      : waiting
        ? "Claude's plan is waiting for you. Comment on it to refine it, or approve it."
        : flow.started
          ? "Claude is planning, in plan mode."
          : "No plan yet: submit the brief first.";

  return (
    <div className="plan-pane">
      <div className="plan-bar">
        <span className="muted">{state}</span>
        {waiting && <ApproveButton slug={slug} onChanged={props.onChanged} />}
      </div>
      <DocPane
        key={slug}
        slug={slug}
        doc={PLAN_DOC}
        text={flow.plan}
        empty={
          flow.started
            ? "Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you."
            : "The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve."
        }
        seen={flow.planSeen}
        authors={flow.planAuthors}
        threads={docThreads(flow, PLAN_DOC)}
        queued={queued(flow)}
      />
    </div>
  );
}

/** Approve: the main button is Claude's first choice, named; the arrow shows the others. */
export function ApproveButton(props: { slug: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      setOpen(false);
      setFeedback(null);
      props.onChanged();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const approve = (a: Approval) => run(() => api.submitPlan(props.slug, a));
  const [first] = PLAN_APPROVALS;

  return (
    <div className="split-button">
      {error && <span className="error">{error}</span>}
      <button className="primary split-main" onClick={() => approve(first.approval)} disabled={busy} title={first.detail}>
        {busy ? "Approving…" : first.label}
      </button>
      <button className="primary split-arrow" onClick={() => setOpen((o) => !o)} disabled={busy} aria-label="Other ways to approve the plan" aria-expanded={open}>
        ▾
      </button>
      {open && (
        <div className="split-menu" role="menu">
          {PLAN_APPROVALS.map((o) => (
            <button key={o.approval} role="menuitem" onClick={() => approve(o.approval)} disabled={busy}>
              <span className="split-label">{o.label}</span>
              <span className="split-detail muted">{o.detail}</span>
            </button>
          ))}
          {feedback === null ? (
            <button role="menuitem" onClick={() => setFeedback("")} disabled={busy}>
              <span className="split-label">No, keep planning</span>
              <span className="split-detail muted">Tell Claude what to change in the plan.</span>
            </button>
          ) : (
            <form
              className="split-feedback"
              onSubmit={(e) => {
                e.preventDefault();
                if (feedback.trim()) void run(() => api.keepPlanning(props.slug, feedback));
              }}
            >
              <textarea autoFocus rows={3} aria-label="What to change" placeholder="What should Claude change?" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
              <button type="submit" disabled={busy || !feedback.trim()}>
                Keep planning
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
