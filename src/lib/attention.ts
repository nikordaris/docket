/** An item's attention status: what it needs from you, worked out from its docs and its sessions,
 * never set by hand. The side panel shows it on each row and the item tab in its header. Pure.
 *
 * Inputs: the item's status (yours), its `Progress` (from its docs: `flow::progress` for every row,
 * `progressOf` for the open item's flow), what its Claude sessions are doing (`agent-status`,
 * every session with the item's slug, older task sessions included) and where its code stands
 * (`itemCode`, read in the background by `code.rs`; see `lib/code.ts`).
 *
 * The first rule that holds wins:
 * 1. done: you set the item done or declined.
 * 2. none: the work hasn't started (no brief submitted, no plan, no doc). Most of a list is here,
 *    and triage already has its own badge, so "needs you" stays rare enough to stand out.
 * 3. needs you: a session waits on a dialog.
 * 4. running: a session works.
 * 5. needs you: the plan waits for your approval.
 * 6. needs you: its code needs you (`codeReasons`: CI failed, conflicts, changes requested or new
 *    review comments, accepted but not pushed or no pull request, ready to merge, far behind its
 *    base, all merged). A working session wins over this, since it may be fixing it.
 * 7. blocked externally: you accepted the work, and it waits on what's outside Docket (its pull
 *    request's review and CI, which stay quiet while pending) until you set the item done.
 * 8. ready to verify: Claude stopped building and the item doc waits for your review.
 * 9. needs you: the work started but no session runs and nothing waits for review (reopen it or
 *    submit again).
 *
 * `flow::attention` in Rust is the same rules, for the orchestrator's tools: change both, and the
 * cases in both tests. */
import type { AgentState, CodeState, Item, Progress } from "./api";
import { codeReasons } from "./code";

export type Attention = "running" | "needs_you" | "blocked" | "verify" | "done";

export const ATTENTION_LABEL: Record<Attention, string> = {
  running: "Running",
  needs_you: "Needs you",
  blocked: "Blocked externally",
  verify: "Ready to verify",
  done: "Done",
};

export function attention(
  item: Pick<Item, "slug" | "status">,
  progress: Progress | null | undefined,
  states: AgentState[],
  code?: CodeState | null,
): Attention | null {
  if (item.status === "done" || item.status === "declined") return "done";
  const p = progress;
  if (!p || !(p.started || p.briefSubmitted || p.plan || p.doc)) return null;
  const mine = states.filter((s) => s.slug === item.slug);
  if (mine.some((s) => s.status === "blocked")) return "needs_you";
  if (mine.some((s) => s.status === "working")) return "running";
  if (p.plan && !p.approved) return "needs_you";
  if (codeReasons(code, p.accepted, false).length > 0) return "needs_you";
  if (p.accepted) return "blocked";
  const reviewOpen = p.approved || (!p.plan && p.doc);
  if (reviewOpen && p.doc) return "verify";
  return "needs_you";
}

/** The status dot for each (classes in `App.css`, as `lib/dots.ts`). */
export function attentionDot(a: Attention | null): string {
  switch (a) {
    case "running":
      return "busy pulse";
    case "needs_you":
      return "err";
    case "blocked":
      return "paused";
    default:
      return "ok";
  }
}
