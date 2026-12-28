/** The item tab's progress tracker (Brief → Plan → Review) and the item's session, as the item tab
 * needs them. Pure. */
import { ITEM_DOC, PLAN_DOC, threadOpen, type AgentState, type Flow, type Item, type SharedDoc } from "./api";
import { awaitingApproval } from "./plangraph";

/** The item tab's steps: the brief you submit to the worker, the plan you refine with it and approve,
 * and the review of what was built (the item doc). Review opens once the approved plan runs
 * (`reviewOpen`); the brief and the plan can always be opened again, since work goes back and forth.
 * The source's copy of the item has its own viewer tab, and sessions are in the Claude panel. */
export type View = "brief" | "plan" | "review";
export const VIEWS: View[] = ["brief", "plan", "review"];
export const STEP_LABEL: Record<View, string> = { brief: "Brief", plan: "Plan", review: "Review" };

/** The step that needs you or the worker now: the brief until it's submitted (or while it has
 * changes you haven't sent), the plan until it runs (or while a new version waits for you), then
 * the review. */
export function currentStep(flow: Flow | null): View {
  if (!flow || !flow.started || briefChanged(flow)) return "brief";
  if (!reviewOpen(flow) || awaitingApproval(flow.tasks.plan)) return "plan";
  return "review";
}

/** Review opens once the approved plan runs: you've approved a version and a task has started.
 * An item whose worker kept the item doc before there were plans has it open too. */
export function reviewOpen(flow: Flow): boolean {
  const { plan, tasks } = flow.tasks;
  if (plan.approved > 0 && tasks.some((t) => t.state !== "planned")) return true;
  return plan.version === 0 && flow.plan === null && flow.doc !== null;
}

/** A step you can't open yet. */
export function stepLocked(flow: Flow | null, step: View): boolean {
  return step === "review" && (!flow || !reviewOpen(flow));
}

/** Where each step stands, in a word or two, and whether it's done. */
export function stepState(flow: Flow, step: View): { text: string; done: boolean } {
  const plan = flow.tasks.plan;
  switch (step) {
    case "brief":
      if (!flow.started) return { text: "Draft", done: false };
      return briefChanged(flow) ? { text: "Changed", done: false } : { text: "Submitted", done: true };
    case "plan":
      if (awaitingApproval(plan)) return { text: "Waiting for you", done: false };
      if (plan.version > 0) return { text: `Approved v${plan.version}`, done: true };
      if (flow.plan !== null) return { text: unread(flow, PLAN_DOC) ? "New for you" : "Being planned", done: false };
      return { text: flow.started ? "Being planned" : "Not yet", done: false };
    case "review":
      if (!reviewOpen(flow)) return { text: "Once the plan runs", done: false };
      if (flow.doc === null) return { text: "Not yet", done: false };
      return { text: unread(flow) ? "New for you" : "Up to date", done: false };
  }
}

/** The brief has changes you haven't submitted to the worker. */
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

/** The state of the item's worker, if Herdr knows it. */
export function stateFor(states: AgentState[], item: Item): AgentState["status"] | null {
  return states.find((x) => x.slug === item.slug && !x.task)?.status ?? null;
}

/** What the header says about the item's session. */
export function statusText(status: AgentState["status"] | null): string {
  switch (status) {
    case "working":
      return "Claude is working";
    case "blocked":
      return "Claude is waiting on you";
    case "idle":
    case "done":
      return "Claude is idle";
    default:
      return "No session";
  }
}
