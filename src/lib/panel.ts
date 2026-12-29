/** What the Claude panel shows, and the breadcrumb in its header. Pure.
 *
 * It follows the active tab (`tabs.ts`): an item's tab shows its worker, the Settings tab the
 * Settings session (which edits Docket's plugins and settings), anything else the orchestrator.
 *
 * The panel is where every Claude chat happens. It shows the orchestrator (the app-wide chat), or the
 * selected item's worker (the chat about that item), or an agent session under the worker, shown
 * read-only: the user stays in the worker's chat, opens an agent only when they choose to, and types
 * into one only to answer a dialog. Selecting an item switches the
 * panel to its worker; the breadcrumb goes back to the orchestrator, and Sessions in the panel
 * header lists the item's sessions to pick from.
 *
 * A blocked session carries Claude's reason (`kind`, `msg`). `blockedSessions` and `reasonText` say
 * which of an item's sessions need you and why, for its row and header, and `answerTarget` is the
 * session Answer opens: the worker when it's blocked, else the first blocked task. */
import type { AgentState, Item } from "./api";

export type PanelTarget =
  | { kind: "orchestrator" }
  | { kind: "settings" }
  | { kind: "worker"; slug: string }
  | { kind: "task"; slug: string; agent: string; task: string };

export const ORCHESTRATOR: PanelTarget = { kind: "orchestrator" };
export const SETTINGS_SESSION: PanelTarget = { kind: "settings" };

/** `target`, or the orchestrator when it belongs to an item that isn't the one open. */
export function shownTarget(target: PanelTarget, item: Item | null): PanelTarget {
  return target.kind === "orchestrator" || target.kind === "settings" || target.slug === item?.slug ? target : ORCHESTRATOR;
}

export interface Crumb {
  label: string;
  /** What assistive tech reads, when the label alone is ambiguous ("Docket" is also the queue). */
  aria?: string;
  title: string;
  target: PanelTarget;
  current: boolean;
}

/** Docket › the open item's worker › the task shown, as far as applies; Docket › Settings on the
 * Settings tab. */
export function crumbs(target: PanelTarget, item: Item | null, settings = false): Crumb[] {
  const t = shownTarget(target, item);
  const out: Crumb[] = [{ label: "Docket", aria: "Docket chat", title: "The orchestrator: Docket's chat about every docket and the app", target: ORCHESTRATOR, current: t.kind === "orchestrator" }];
  if (settings) {
    out.push({ label: "Settings", aria: "Settings chat", title: "The Settings session: writes plugins and changes Docket's settings", target: SETTINGS_SESSION, current: t.kind === "settings" });
    return out;
  }
  if (!item) return out;
  out.push({ label: item.title, title: `${item.title}: the item's worker`, target: { kind: "worker", slug: item.slug }, current: t.kind === "worker" });
  if (t.kind === "task") out.push({ label: t.task, title: `The ${t.task} session under the worker (read-only)`, target: t, current: true });
  return out;
}

/** One session in the item's tree: the worker at the root, the sessions it runs under it. */
export interface SessionNode {
  target: PanelTarget;
  label: string;
  agent: string;
  status: AgentState["status"];
  /** Why it's blocked, when it is (see `reasonText`). */
  reason?: string;
  children: SessionNode[];
}

/** The item's running sessions as a tree, or null when its worker isn't running. Sessions under a
 * worker that has gone still show, under a worker marked `unknown`. */
export function sessionTree(states: AgentState[], item: Item): SessionNode | null {
  const mine = states.filter((s) => s.slug === item.slug);
  const worker = mine.find((s) => !s.task);
  const tasks = mine.filter((s) => s.task);
  if (!worker && !tasks.length) return null;
  return {
    target: { kind: "worker", slug: item.slug },
    label: "Worker",
    agent: worker?.agent ?? "",
    status: worker?.status ?? "unknown",
    reason: worker?.status === "blocked" ? reasonText(worker) : undefined,
    children: tasks.map((s) => ({
      target: { kind: "task", slug: item.slug, agent: s.agent, task: s.task! },
      label: s.task!,
      agent: s.agent,
      status: s.status,
      reason: s.status === "blocked" ? reasonText(s) : undefined,
      children: [],
    })),
  };
}

/** Whether two targets are the same session. */
export function sameTarget(a: PanelTarget, b: PanelTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "orchestrator" || a.kind === "settings") return true;
  if (a.kind === "worker") return a.slug === (b as typeof a).slug;
  return a.agent === (b as typeof a).agent;
}

const KIND_TEXT: Record<string, string> = {
  permission: "Asking permission",
  question: "Has a question",
  auth: "Needs you to sign in",
};

/** Why a blocked session waits on you: Claude's own words, else a phrase for its kind. */
export function reasonText(s: Pick<AgentState, "kind" | "msg">): string {
  return s.msg?.trim() || (s.kind && KIND_TEXT[s.kind]) || "Waiting on you";
}

/** The item's sessions that are blocked on a dialog: its worker first, then its tasks in order. */
export function blockedSessions(states: AgentState[], item: Item): AgentState[] {
  const mine = states.filter((s) => s.slug === item.slug && s.status === "blocked");
  return [...mine.filter((s) => !s.task), ...mine.filter((s) => s.task)];
}

/** Which session a blocked one is, as the row and header name it. */
export function sessionLabel(s: AgentState): string {
  return s.task ?? "the item's session";
}

/** What Answer opens: the item's first blocked session (see `blockedSessions`), or null. */
export function answerTarget(states: AgentState[], item: Item): PanelTarget | null {
  const s = blockedSessions(states, item)[0];
  if (!s) return null;
  return s.task ? { kind: "task", slug: item.slug, agent: s.agent, task: s.task } : { kind: "worker", slug: item.slug };
}
