/** The item's flow (Item → Plan → Artifact) as the item tab needs it. Pure. */
import { ARTIFACT_DOC, PLAN_DOC, threadOpen, type AgentState, type Flow, type FlowDoc, type Item, type Mode, type Stage, type Step } from "./api";

export const STEPS: Step[] = ["item", "plan", "artifact"];

/** The steps you can open at this stage; later ones are greyed out. */
export function reached(stage: Stage): Step[] {
  return stage === "read" ? ["item"] : stage === "plan" ? ["item", "plan"] : STEPS;
}

/** The doc a step shows (the item step shows the source's `item.md`, which isn't a flow doc). */
export function docOf(step: Step): FlowDoc | null {
  return step === "plan" ? PLAN_DOC : step === "artifact" ? ARTIFACT_DOC : null;
}

/** The item session behind a step; the item step's chat is the docket's session. */
export function modeOf(step: Step): Mode | null {
  return step === "plan" ? "plan" : step === "artifact" ? "build" : null;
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

export function openThreads(flow: Flow, doc: FlowDoc): number {
  return flow.threads.filter((t) => t.doc === doc && threadOpen(t) && t.kind !== "question").length;
}

export function openQuestions(flow: Flow, doc: FlowDoc): number {
  return flow.threads.filter((t) => t.doc === doc && threadOpen(t) && t.kind === "question").length;
}

/** Your messages waiting for Submit. */
export function queued(flow: Flow, doc?: FlowDoc): number {
  return flow.threads.filter((t) => !doc || t.doc === doc).flatMap((t) => t.messages).filter((m) => m.state === "queued").length;
}

/** The step shown for the one chosen: a step not reached yet (or gone) falls back to the item. */
export function shownStep(flow: Flow | null, step: Step): Step {
  return reached(flow?.stage ?? "read").includes(step) ? step : "item";
}

/** The state of the session behind `step` (the docket's for the item step), if Herdr knows it. */
export function stateFor(states: AgentState[], item: Item, step: Step): AgentState["status"] | null {
  const mode = modeOf(step);
  const s = mode
    ? states.find((x) => x.slug === item.slug && x.mode === mode)
    : states.find((x) => !x.slug && x.docket === item.docket?.name);
  return s?.status ?? null;
}

/** What the header says about the session behind a step. */
export function statusText(step: Step, status: AgentState["status"] | null): string {
  const doing = step === "plan" ? "planning" : step === "artifact" ? "building" : "working";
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
