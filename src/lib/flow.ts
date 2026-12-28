/** The item tab's views and the item's session, as the item tab needs them. Pure. */
import { threadOpen, type AgentState, type Flow, type Item } from "./api";

/** What the item tab shows: the brief you submit to the worker, the worker plan, the item doc, the source's copy of the
 * item, the doc's history, or the item's sessions (its worker and the sessions under it; the Claude
 * panel shows the one picked). */
export type View = "brief" | "plan" | "doc" | "item" | "history" | "session";
export const VIEWS: View[] = ["brief", "plan", "doc", "item", "history", "session"];

/** The brief has changes you haven't submitted to the worker. */
export function briefChanged(flow: Flow): boolean {
  return flow.briefSubmitted !== null && flow.brief !== null && flow.brief !== flow.briefSubmitted;
}

/** "Issue" or "PR", from the source's tags. */
export function sourceKind(item: Item): string {
  const k = item.tags.kind ?? "";
  return k === "pr" ? "PR" : k === "issue" ? "Issue" : "Item";
}

/** The doc changed since you last looked. */
export function unread(flow: Flow): boolean {
  return flow.doc !== null && flow.doc !== (flow.seen ?? "");
}

export function openThreads(flow: Flow): number {
  return flow.threads.filter((t) => threadOpen(t) && t.kind !== "question").length;
}

export function openQuestions(flow: Flow): number {
  return flow.threads.filter((t) => threadOpen(t) && t.kind === "question").length;
}

/** Your messages waiting for Submit. */
export function queued(flow: Flow): number {
  return flow.threads.flatMap((t) => t.messages).filter((m) => m.state === "queued").length;
}

/** The view shown: the one chosen, else the doc once there is one, else the brief until the worker
 * starts, else the item. */
export function shownView(flow: Flow | null, view: View | undefined): View {
  if (view && VIEWS.includes(view)) return view;
  if (flow?.doc) return "doc";
  return flow && !flow.started ? "brief" : "item";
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
