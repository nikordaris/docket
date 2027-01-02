import { describe, expect, it } from "vitest";
import type { CodeState, Pr } from "./api";
import { branchUrl, ciLabel, codeReasons, DRIFT_LIMIT, prLabel, pushLabel } from "./code";

const pr = (number: number, state: Pr["state"], over: Partial<Pr> = {}): Pr => ({
  number, repo: "o/n", title: "Fix it", url: `https://github.com/o/n/pull/${number}`, state, mergeable: "unknown",
  ci: { state: "none", failing: [] }, newComments: 0, ...over,
});
const pushed = (over: Partial<CodeState> = {}): CodeState => ({
  branch: "b", worktree: true, local: true, upstream: "origin/b", ahead: 0, behind: 0, base: "origin/main",
  behindBase: 0, uncommitted: 0, prs: [], stale: false, changedAt: 0, ...over,
});
const kinds = (c: CodeState, accepted = false, working = false) => codeReasons(c, accepted, working).map((r) => r.kind);
const failing = { state: "failing" as const, failing: [{ name: "test" }] };

/** The same cases as `what_needs_you_and_what_stays_quiet` in `code.rs`. */
describe("codeReasons", () => {
  it("stays quiet about what doesn't need you", () => {
    expect(codeReasons(null, true, false)).toEqual([]);
    expect(kinds(pushed({ upstream: undefined, ahead: 3, uncommitted: 2 }))).toEqual([]);
    expect(kinds(pushed({ prs: [pr(1, "open", { ci: { state: "pending", failing: [] }, review: "review_required" })] }), true)).toEqual([]);
    expect(kinds(pushed({ behindBase: DRIFT_LIMIT - 1 }))).toEqual([]);
    expect(kinds(pushed({ upstream: undefined }), true, true)).toEqual([]);
  });

  it("says what needs you, with the pull request", () => {
    expect(codeReasons(pushed({ prs: [pr(4, "open", { ci: failing })] }), false, false)[0]).toEqual({ kind: "ci_failed", text: "#4: CI failed (test)" });
    expect(codeReasons(pushed({ prs: [pr(4, "open", { mergeable: "conflicts" })] }), false, false)[0].text).toBe("#4 conflicts with main");
    expect(kinds(pushed({ prs: [pr(4, "open", { review: "changes_requested" })] }))).toEqual(["changes_requested"]);
    expect(codeReasons(pushed({ prs: [pr(4, "draft", { newComments: 2 })] }), false, false)[0].text).toBe("#4: 2 new review comments");
    const green = pr(4, "open", { review: "approved", mergeable: "clean", ci: { state: "passing", failing: [] } });
    expect(kinds(pushed({ prs: [green] }))).toEqual(["ready_to_merge"]);
    expect(kinds(pushed({ prs: [{ ...green, state: "draft" }] }))).toEqual([]);
    expect(kinds(pushed({ prs: [{ ...green, mergeable: "blocked" }] }))).toEqual([]);
    expect(kinds(pushed({ upstream: undefined }), true)).toEqual(["not_pushed"]);
    expect(kinds({ ...pushed(), branch: undefined, detached: "abc" }, true)).toEqual(["not_pushed"]);
    expect(codeReasons(pushed({ ahead: 2, prs: [pr(4, "open")] }), true, false)[0].text).toBe("accepted, but 2 commits aren't pushed");
    expect(kinds(pushed(), true)).toEqual(["no_pr"]);
    expect(kinds(pushed({ prs: [pr(4, "closed")] }), true)).toEqual(["no_pr"]);
    expect(codeReasons(pushed({ behindBase: 80 }), false, false)[0].text).toBe("the branch is 80 commits behind main");
    expect(codeReasons(pushed({ prs: [pr(4, "merged"), pr(5, "merged")], behindBase: 90 }), true, false)).toEqual([
      { kind: "merged", text: "merged (#4, #5): set the item done?" },
    ]);
    expect(kinds(pushed({ prs: [pr(4, "merged"), pr(5, "open", { ci: failing })] }))).toEqual(["ci_failed"]);
  });
});

describe("labels", () => {
  it("words the branch, the pull request and CI", () => {
    expect(pushLabel(pushed({ upstream: undefined }))).toBe("never pushed");
    expect(pushLabel(pushed({ ahead: 2, behind: 1 }))).toBe("2 to push, 1 behind origin/b");
    expect(pushLabel(pushed())).toBe("pushed");
    expect(pushLabel(pushed({ local: false }))).toBe("not in your repo");
    expect(pushLabel({ ...pushed(), branch: undefined, detached: "abc1234" })).toBe("commits on no branch (abc1234)");
    expect(prLabel(pr(1, "open", { review: "changes_requested" }))).toBe("changes requested");
    expect(prLabel(pr(1, "merged"))).toBe("merged");
    expect(ciLabel(pr(1, "open", { ci: { state: "failing", failing: [{ name: "lint" }, { name: "test" }] } }))).toBe("CI failing: lint, test");
    expect(ciLabel(pr(1, "open"))).toBeNull();
    expect(branchUrl(pushed({ prs: [pr(1, "open")] }), undefined)).toBe("https://github.com/o/n/tree/b");
    expect(branchUrl(pushed(), "o/n")).toBe("https://github.com/o/n/tree/b");
    expect(branchUrl(pushed({ upstream: undefined }), "o/n")).toBeNull();
  });
});
