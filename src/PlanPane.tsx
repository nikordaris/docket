// The plan: what the item's session presents in Claude's plan mode (`plan.md`; a hook saves it
// when Claude calls ExitPlanMode, see `src-tauri/hooks/plan_hook.py`). You edit and comment on it
// like the item doc (`DocPane.tsx`), and approve it with a split button of Claude Code's own plan
// approval choices, in its words (`PLAN_APPROVALS`). The main button names the default choice and
// takes it in one click; the arrow shows the rest. Approving tells the session, which leaves plan
// mode in the permission mode you chose (`plan_hook.py` answers Claude's own approval) and builds
// the plan; clearing context starts a new session instead. "No, keep planning" instead submits your queued comments, which say what to
// change, so the comments' own Submit button gives way to it while the plan waits. Once approved,
// the plan and its threads are read-only: later rounds happen on Review, and only Start over goes
// back.

import { api, PLAN_APPROVALS, PLAN_DOC, type AgentState, type Approval, type Flow } from "./lib/api";
import { DocPane } from "./DocPane";
import { DecisionButton, yourComments } from "./DecisionButton";
import { awaitingApproval, briefSubmitted, docThreads, queued, stepPassed } from "./lib/flow";

const MODE_TEXT: Record<string, string> = {
  acceptEdits: "You approved the plan: Claude builds it and auto-accepts edits.",
  default: "You approved the plan: Claude builds it and asks before each edit.",
};

export function PlanPane(props: {
  slug: string;
  flow: Flow;
  /** The item's session's status: while Claude works, it's revising the plan. */
  status?: AgentState["status"] | null;
  onChanged: () => void;
  onRestarted?: () => void;
  onApproved?: () => void;
}) {
  const { slug, flow } = props;
  const passed = stepPassed(flow, "plan");
  const planning = !passed && briefSubmitted(flow) && props.status === "working";
  const waiting = awaitingApproval(flow) && !planning;
  const unsent = queued(flow);
  const state =
    flow.mode !== null
      ? (MODE_TEXT[flow.mode] ?? `You approved the plan (${flow.mode}).`)
      : planning
        ? "Claude is planning, in plan mode."
        : waiting
          ? "Claude's plan is waiting for you. Comment on it to refine it, or approve it."
          : briefSubmitted(flow)
          ? "Claude is planning, in plan mode."
          : "No plan yet: submit the brief first.";

  return (
    <div className="plan-pane">
      <div className="plan-bar">
        <span className="muted">
          {planning && <span className="dot busy pulse" />} {state}
        </span>
        {waiting && <ApproveButton slug={slug} queued={unsent} onChanged={props.onChanged} onRestarted={props.onRestarted} onApproved={props.onApproved} />}
      </div>
      <DocPane
        key={slug}
        slug={slug}
        doc={PLAN_DOC}
        text={flow.plan}
        readOnly={passed ? "Read-only: you approved it. Start over to plan again." : undefined}
        empty={
          briefSubmitted(flow)
            ? "Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you."
            : "The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve."
        }
        seen={flow.planSeen}
        authors={flow.planAuthors}
        threads={docThreads(flow, PLAN_DOC)}
        queued={unsent}
        sentBy={waiting ? "No, keep planning sends them" : "No, keep planning sends them once Claude stops"}
      />
    </div>
  );
}

/** Approve: the main button is Claude's first choice, named; the arrow shows the others. */
export function ApproveButton(props: { slug: string; queued: number; onChanged: () => void; onRestarted?: () => void; onApproved?: () => void }) {
  // Clearing context starts a new session; the panel follows it. Approving moves you on to Review.
  const approve = (a: Approval) => async () => {
    const restarted = await api.submitPlan(props.slug, a);
    if (restarted) props.onRestarted?.();
    props.onApproved?.();
  };
  return (
    <DecisionButton
      choices={PLAN_APPROVALS.map((o) => ({ label: o.label, detail: o.detail, run: approve(o.approval) }))}
      keep={{
        label: "No, keep planning",
        detail: `Sends ${yourComments(props.queued)}; Claude revises the plan.`,
        why: "Comment on the plan first, to say what to change.",
        enabled: props.queued > 0,
        run: () => api.keepPlanning(props.slug),
      }}
      more="Other ways to approve the plan"
      onDone={props.onChanged}
    />
  );
}
