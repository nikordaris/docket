/** The item tab's progress tracker (Brief → Plan → Review) and the item's session, as the item tab
 * needs them. Pure. */
import { ITEM_DOC, PLAN_DOC, threadOpen, type AgentState, type Flow, type Item, type Progress, type SharedDoc } from "./api";

/** The item tab's steps: the brief you submit to the session, the plan it presents in plan mode,
 * which you refine and approve, and the review of what was built (the item doc). They go one way,
 * and where an item is comes from its docs, not its session: Brief until there's a plan, Plan until
 * you approve it, then Review, where every later round happens (`stage`). A step you've passed
 * stays open to read, read-only; only Start over goes back. The item header links to where the
 * item came from, and sessions are in the Claude panel. */
export type View = "brief" | "plan" | "review";
export const VIEWS: View[] = ["brief", "plan", "review"];
export const STEP_LABEL: Record<View, string> = { brief: "Brief", plan: "Plan", review: "Review" };

/** The step the item is at, from its docs: Review once you've approved the plan (or for an item
 * whose session kept the item doc before there were plans), Plan once there's a plan, else Brief.
 * `flow::step` in Rust is the same, for the orchestrator's tools: keep them in step. */
export function stage(flow: Flow | null): View {
  if (!flow) return "brief";
  if (reviewOpen(flow)) return "review";
  if (flow.plan !== null) return "plan";
  return "brief";
}

/** The step that needs you or the session now: the item's stage, except that a submitted brief
 * moves you on to the plan while Claude writes it (unless you've changed the brief since). */
export function currentStep(flow: Flow | null): View {
  const at = stage(flow);
  if (at === "brief" && flow && flow.briefSubmitted !== null && !briefChanged(flow)) return "plan";
  return at;
}

/** A step you've passed: read-only. */
export function stepPassed(flow: Flow | null, step: View): boolean {
  return VIEWS.indexOf(step) < VIEWS.indexOf(stage(flow));
}

/** The brief went to Claude, which is planning (or has planned) from it. */
export function briefSubmitted(flow: Flow): boolean {
  return flow.briefSubmitted !== null || stage(flow) !== "brief";
}

/** Review opens once you approve the plan (the session builds it in the mode you chose). An item
 * whose session kept the item doc before there were plans has it open too. */
export function reviewOpen(flow: Flow): boolean {
  return flow.mode !== null || (flow.plan === null && flow.doc !== null);
}

/** The plan is written and waits for your approval. */
export function awaitingApproval(flow: Flow): boolean {
  return flow.plan !== null && flow.mode === null;
}

/** What was built waits for your review: the plan is approved, Claude has stopped, and there's an
 * item doc you haven't accepted as it is. */
export function awaitingReview(flow: Flow, status: AgentState["status"] | null): boolean {
  return flow.mode !== null && !atWork(status) && flow.doc !== null && !flow.accepted;
}

/** A step you can't open yet: Review, before you approve the plan. */
export function stepLocked(flow: Flow | null, step: View): boolean {
  return step === "review" && stage(flow) !== "review";
}

/** Where a step stands, in a word or two; whether it's done; and whether Claude is at work on it. */
export interface StepState {
  text: string;
  done: boolean;
  busy: boolean;
}

/** Where each step stands. `status` is the item's session's, which says whether Claude is planning
 * or building right now. */
/** Claude is still at it: working, or stopped on a dialog in its session (a tool use to allow, a
 * question) that it carries on from once you answer. Not done, so nothing waits on your review. */
export function atWork(status: AgentState["status"] | null): boolean {
  return status === "working" || status === "blocked";
}

export function stepState(flow: Flow, step: View, status: AgentState["status"] | null = null): StepState {
  const working = status === "working";
  const s = (text: string, done = false, busy = false): StepState => ({ text, done, busy });
  const at = stage(flow);
  switch (step) {
    case "brief":
      if (at !== "brief") return s("Submitted", true);
      if (!briefSubmitted(flow)) return s("Draft");
      return briefChanged(flow) ? s("Changed") : s("Submitted", true);
    case "plan":
      if (at === "review") return s("Approved", true);
      if (working && briefSubmitted(flow)) return s("Planning", false, true);
      if (flow.plan !== null) return s("Waiting for you");
      return s(briefSubmitted(flow) ? "Being planned" : "Not yet");
    case "review":
      if (!reviewOpen(flow)) return s("Once you approve the plan");
      if (flow.accepted) return atWork(status) ? s("Publishing", true, working) : s("Accepted", true);
      if (flow.mode !== null && atWork(status)) return s("Building", false, working);
      if (flow.doc === null) return s("Not yet");
      return s(flow.mode !== null ? "Waiting for you" : unread(flow) ? "New for you" : "Up to date");
  }
}

/** The brief has changes you haven't submitted to the session. */
export function briefChanged(flow: Flow): boolean {
  return flow.briefSubmitted !== null && flow.brief !== null && flow.brief !== flow.briefSubmitted;
}

/** "Issue" or "PR", from the source's tags. */
export function sourceKind(item: Item): string {
  const k = item.tags.kind ?? "";
  return k === "pr" ? "PR" : k === "issue" ? "Issue" : "Item";
}

/** The item doc (or the plan) changed since you last looked. */
export function unread(flow: Flow, doc: SharedDoc = ITEM_DOC): boolean {
  const [text, seen] = doc === PLAN_DOC ? [flow.plan, flow.planSeen] : [flow.doc, flow.seen];
  return text !== null && text !== (seen ?? "");
}

/** The threads on one doc. */
export function docThreads(flow: Flow, doc: SharedDoc): Flow["threads"] {
  return flow.threads.filter((t) => t.doc === doc);
}

export function openThreads(flow: Flow, doc: SharedDoc = ITEM_DOC): number {
  return docThreads(flow, doc).filter((t) => threadOpen(t) && t.kind !== "question").length;
}

export function openQuestions(flow: Flow, doc: SharedDoc = ITEM_DOC): number {
  return docThreads(flow, doc).filter((t) => threadOpen(t) && t.kind === "question").length;
}

/** Your messages waiting for Submit. */
export function queued(flow: Flow): number {
  return flow.threads.flatMap((t) => t.messages).filter((m) => m.state === "queued").length;
}

/** The step shown: the one you chose while it's open, else the current one. */
export function shownView(flow: Flow | null, view: string | undefined): View {
  return view && (VIEWS as string[]).includes(view) && !stepLocked(flow, view as View) ? (view as View) : currentStep(flow);
}

/** The state of the item's session, if Herdr knows it. */
export function stateFor(states: AgentState[], item: Item): AgentState["status"] | null {
  return states.find((x) => x.slug === item.slug && !x.task)?.status ?? null;
}

/** The open item's progress, from its flow: the same as `flow::progress` gives the side panel. */
export function progressOf(flow: Flow): Progress {
  return {
    started: flow.started,
    briefSubmitted: flow.briefSubmitted !== null,
    plan: flow.plan !== null,
    doc: flow.doc !== null,
    approved: flow.mode !== null,
    accepted: flow.accepted,
  };
}
