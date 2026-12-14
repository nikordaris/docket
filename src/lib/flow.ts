/** The item's flow (Item → Plan → Artifact) as the item tab needs it. Pure. */
import { ARTIFACT_DOC, BUILD_DIFF, PLAN_DOC, threadOpen, type AgentState, type Flow, type FlowDoc, type Item, type Mode, type Stage, type Step, type Thread, type ThreadDoc } from "./api";

export const STEPS: Step[] = ["item", "plan", "artifact"];

/** The steps you can open at this stage, and with a pull request selected; others are greyed out. */
export function reached(stage: Stage, pr = false): Step[] {
  const own: Step[] = stage === "read" ? ["item"] : stage === "plan" ? ["item", "plan"] : [...STEPS, "build-changes"];
  return pr ? [...own, "description", "summary", "changes"] : own;
}

/** Where an item's tab starts: on Review for a pull request built elsewhere (nothing planned here),
 * else on the item. */
export function firstStep(stage: Stage, pr: boolean): Step {
  return stage === "read" && pr ? "summary" : "item";
}

/** The doc a step shows (the item step shows the source's `doc.md`, which isn't a flow doc). */
export function docOf(step: Step): FlowDoc | null {
  return step === "plan" ? PLAN_DOC : step === "artifact" ? ARTIFACT_DOC : null;
}

/** The item session behind a step; the item step's chat is the docket's session. The Review step is
 * always the review session's (yours too); an imported pull request's Build step is the build
 * session's when it's yours, else the review session's. */
export function modeOf(step: Step, role?: "author" | "reviewer"): Mode | null {
  if (step === "summary" || step === "changes") return "review";
  if (step === "description") return role === "author" ? "build" : "review";
  return step === "plan" ? "plan" : step === "artifact" || step === "build-changes" ? "build" : null;
}

/** "Issue" or "PR", from the source's tags. */
export function sourceKind(item: Item): string {
  const k = item.tags.kind ?? "";
  return k === "pr" ? "PR" : k === "issue" ? "Issue" : "Item";
}

export function docText(flow: Flow, doc: FlowDoc): string | null {
  return doc === PLAN_DOC ? flow.plan : flow.artifact;
}

/** The doc changed since you last looked. */
export function unread(flow: Flow, doc: FlowDoc): boolean {
  const text = docText(flow, doc);
  return text !== null && text !== (flow.docs[doc]?.seen ?? "");
}

export function openThreads(flow: Flow, doc: FlowDoc | typeof BUILD_DIFF): number {
  return flow.threads.filter((t) => t.doc === doc && threadOpen(t) && t.kind !== "question").length;
}

export function openQuestions(flow: Flow, doc: FlowDoc | typeof BUILD_DIFF): number {
  return flow.threads.filter((t) => t.doc === doc && threadOpen(t) && t.kind === "question").length;
}

/** Your messages on the plan, the Artifact and the build's changes waiting for Submit. */
export function queued(flow: Flow, doc?: FlowDoc | typeof BUILD_DIFF): number {
  return flow.threads.filter((t) => !t.pr && (!doc || t.doc === doc)).flatMap((t) => t.messages).filter((m) => m.state === "queued").length;
}

/** A pull request's threads (on its summary and changes, or one of them). */
export function prThreads(flow: Flow | null, pr: number | string | undefined, doc?: ThreadDoc): Thread[] {
  if (!flow || pr == null) return [];
  return flow.threads.filter((t) => t.pr === String(pr) && (!doc || t.doc === doc));
}

/** Your messages on a pull request waiting for the Submit dialog. */
export function prQueued(flow: Flow | null, pr: number | string | undefined): number {
  return prThreads(flow, pr).flatMap((t) => t.messages).filter((m) => m.state === "queued").length;
}

/** The step shown for the one chosen: a step not reached yet (or gone) falls back to the item. */
export function shownStep(flow: Flow | null, step: Step, pr = false): Step {
  return reached(flow?.stage ?? "read", pr).includes(step) ? step : "item";
}

/** The state of the session behind `step` (the docket's for the item step), if Herdr knows it. */
export function stateFor(states: AgentState[], item: Item, step: Step, role?: "author" | "reviewer"): AgentState["status"] | null {
  const mode = modeOf(step, role);
  const s = mode
    ? states.find((x) => x.slug === item.slug && x.mode === mode)
    : states.find((x) => !x.slug && x.docket === item.docket?.name);
  return s?.status ?? null;
}

/** What the header says about the session behind a step. */
export function statusText(step: Step, status: AgentState["status"] | null): string {
  const doing = step === "plan" ? "planning" : step === "artifact" ? "building" : step === "item" ? "working" : "reviewing";
  switch (status) {
    case "working":
      return `Claude is ${doing}`;
    case "blocked":
      return "Claude is waiting on you in chat";
    case "idle":
    case "done":
      return "Claude is idle";
    default:
      return step === "item" ? "" : "No session";
  }
}
