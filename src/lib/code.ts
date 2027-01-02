/** Where an item's code stands, for the Code strip (`CodePanel.tsx`) and the attention status. Pure.
 *
 * The background watcher (`code.rs`) reads each open item's branch and pull requests into a
 * `CodeState`. `codeReasons` says what in it needs you; everything else (CI pending, waiting on
 * reviewers, unpushed work while Claude builds, uncommitted changes, a little drift) shows on the item
 * only. It is the twin of `code::reasons` in Rust: change both, and the cases in both tests. */
import type { CodeState, Pr } from "./api";

/** A branch at least this far behind its base needs you (`code::DRIFT_LIMIT`). */
export const DRIFT_LIMIT = 50;

export type ReasonKind =
  | "ci_failed"
  | "conflicts"
  | "changes_requested"
  | "new_comments"
  | "not_pushed"
  | "no_pr"
  | "ready_to_merge"
  | "drift"
  | "merged";

export interface Reason {
  kind: ReasonKind;
  text: string;
}

const isOpen = (p: Pr) => p.state === "open" || p.state === "draft";

/** `main` from `origin/main`. */
export const shortBase = (b: string | undefined) => (b ? b.slice(b.indexOf("/") + 1) : "the base branch");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What in `c` needs you. `accepted`: you accepted the work; `working`: a session is at work (and may
 * be pushing). */
export function codeReasons(c: CodeState | null | undefined, accepted: boolean, working: boolean): Reason[] {
  if (!c) return [];
  const out: Reason[] = [];
  const r = (kind: ReasonKind, text: string) => out.push({ kind, text });
  if (c.prs.length > 0 && c.prs.every((p) => p.state === "merged")) {
    r("merged", `merged (${c.prs.map((p) => `#${p.number}`).join(", ")}): set the item done?`);
    return out;
  }
  const base = shortBase(c.base);
  for (const p of c.prs.filter(isOpen)) {
    const n = p.number;
    if (p.ci.state === "failing") {
      const names = p.ci.failing.map((k) => k.name);
      r("ci_failed", names.length ? `#${n}: CI failed (${names.join(", ")})` : `#${n}: CI failed`);
    }
    if (p.mergeable === "conflicts") r("conflicts", `#${n} conflicts with ${base}`);
    if (p.review === "changes_requested") r("changes_requested", `#${n}: changes requested`);
    if (p.newComments > 0) r("new_comments", `#${n}: ${plural(p.newComments, "new review comment")}`);
    if (p.state === "open" && p.review === "approved" && (p.ci.state === "passing" || p.ci.state === "none") && p.mergeable === "clean") {
      r("ready_to_merge", `#${n} is approved and green: ready to merge`);
    }
  }
  if (accepted && !working) {
    const built = !!c.branch || !!c.detached;
    if (c.detached || (c.branch && !c.upstream && c.prs.length === 0)) r("not_pushed", "accepted, but the work isn't pushed");
    else if (c.ahead > 0) r("not_pushed", `accepted, but ${plural(c.ahead, "commit")} aren't pushed`);
    else if (built && !c.prs.some(isOpen)) r("no_pr", "accepted, but there's no open pull request");
  }
  if (c.branch && c.behindBase >= DRIFT_LIMIT) r("drift", `the branch is ${c.behindBase} commits behind ${base}`);
  return out;
}

/** A pull request's state in a word or two, for the Code strip. */
export function prLabel(p: Pr): string {
  if (p.state !== "open") return p.state;
  switch (p.review) {
    case "approved":
      return "approved";
    case "changes_requested":
      return "changes requested";
    case "review_required":
      return "review required";
    default:
      return "open";
  }
}

/** The CI result in words: "CI failing: lint, test". */
export function ciLabel(p: Pr): string | null {
  switch (p.ci.state) {
    case "failing":
      return p.ci.failing.length ? `CI failing: ${p.ci.failing.map((k) => k.name).join(", ")}` : "CI failing";
    case "pending":
      return "CI pending";
    case "passing":
      return "CI passing";
    default:
      return null;
  }
}

/** What the branch's push state says, in words: "never pushed", "2 to push", "1 behind origin". */
export function pushLabel(c: CodeState): string | null {
  if (c.detached) return `commits on no branch (${c.detached})`;
  if (!c.branch) return null;
  if (!c.local) return "not in your repo";
  if (!c.upstream) return "never pushed";
  const parts = [];
  if (c.ahead) parts.push(`${c.ahead} to push`);
  if (c.behind) parts.push(`${c.behind} behind ${c.upstream}`);
  return parts.length ? parts.join(", ") : "pushed";
}

/** A GitHub link for `branch` from a pull request's URL or the item's repo. */
export function branchUrl(c: CodeState, repo: string | undefined): string | null {
  if (!c.branch || !c.upstream) return null;
  const fromPr = c.prs[0]?.url.match(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\//)?.[1];
  const root = fromPr ?? (repo ? `https://github.com/${repo}` : null);
  return root ? `${root}/tree/${c.branch}` : null;
}

/** How a pull request's link reads: `#12` in the item's repo (`repo`, `owner/name`) or when it has none, else
 * `owner/name#12`; null when `url` isn't a GitHub pull request. */
export function prRef(url: string, repo: string | undefined): string | null {
  const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/.exec(url);
  if (!m) return null;
  return !repo || m[1].toLowerCase() === repo.toLowerCase() ? `#${m[2]}` : `${m[1]}#${m[2]}`;
}
