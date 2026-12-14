/** An item's pull requests, as its source lists them in `payload.prs`. Pure. */
import type { Item } from "./api";

export type PrState = "open" | "draft" | "merged" | "closed";
export type PrReview = "approved" | "changes_requested" | "pending";
export type PrChecks = "passing" | "failing" | "pending" | "";

export interface PrInfo {
  number: number;
  title: string;
  url: string;
  branch: string;
  base: string;
  author: string;
  role: "author" | "reviewer";
  state: PrState;
  review: PrReview;
  checks: PrChecks;
  updatedAt: string;
}

const STATES: PrState[] = ["open", "draft", "merged", "closed"];

/** The item's PRs in the source's order (stacks bottom first). Entries without a number are skipped. */
export function itemPrs(item: Item): PrInfo[] {
  const raw = (item.payload as { prs?: unknown } | null)?.prs;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object" && typeof (p as { number?: unknown }).number === "number")
    .map((p) => ({
      number: p.number as number,
      title: String(p.title ?? ""),
      url: String(p.url ?? ""),
      branch: String(p.branch ?? ""),
      base: String(p.base ?? ""),
      author: String(p.author ?? ""),
      role: p.role === "author" ? "author" : "reviewer",
      state: STATES.includes(p.state as PrState) ? (p.state as PrState) : "open",
      review: p.review === "approved" || p.review === "changes_requested" ? p.review : "pending",
      checks: p.checks === "passing" || p.checks === "failing" || p.checks === "pending" ? p.checks : "",
      updatedAt: String(p.updatedAt ?? ""),
    }));
}

/** How deep each PR sits in its stack: 0 for one on a branch no other PR of the item is on. */
export function stackDepths(prs: PrInfo[]): Map<number, number> {
  const byBranch = new Map(prs.map((p) => [p.branch, p]));
  const out = new Map<number, number>();
  for (const p of prs) {
    let d = 0;
    const seen = new Set([p.number]);
    for (let b = byBranch.get(p.base); b && !seen.has(b.number); b = byBranch.get(b.base)) {
      seen.add(b.number);
      d++;
    }
    out.set(p.number, d);
  }
  return out;
}

/** The PR shown for an item: the one you picked, if it's still there, else the source's starting PR. */
export function selectedPr(item: Item, prs: PrInfo[], picked: number | undefined): PrInfo | null {
  return prs.find((p) => p.number === picked) ?? prs.find((p) => String(p.number) === item.tags.pr) ?? prs[0] ?? null;
}

/** The status chip: what state the PR is in, with its review once it's open. */
export function prStatus(p: PrInfo): { label: string; kind: string } {
  if (p.state === "merged") return { label: "merged", kind: "merged" };
  if (p.state === "closed") return { label: "closed", kind: "closed" };
  if (p.state === "draft") return { label: "draft", kind: "draft" };
  if (p.review === "approved") return { label: "approved", kind: "approved" };
  if (p.review === "changes_requested") return { label: "changes requested", kind: "changes" };
  return { label: "open", kind: "open" };
}

export const CHECKS_TEXT: Record<Exclude<PrChecks, "">, string> = { passing: "Checks pass", failing: "Checks fail", pending: "Checks running" };

/** Why the item looks finished at its source, if it does: every pull request merged or closed, or
 * the source closed it. Only a hint: Done is yours to set. */
export function finishedAtSource(item: Item, prs: PrInfo[]): string | null {
  if (prs.length && prs.every((p) => p.state === "merged" || p.state === "closed"))
    return prs.length === 1 ? `#${prs[0].number} is ${prs[0].state}.` : "All its pull requests are merged or closed.";
  if (item.sourceState === "closed") return "The source closed it.";
  return null;
}
