import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodePanel } from "./CodePanel";
import { codeState, pullRequest } from "./mocks/fixtures";

/** The item's Code strip, under the tracker: its branch and pull requests as the background watcher
 * last read them. What needs you is red; what doesn't (CI pending, waiting on review, a little drift)
 * stays muted. */
const meta: Meta<typeof CodePanel> = {
  title: "Components/CodePanel",
  component: CodePanel,
  decorators: [(Story) => <div style={{ width: 760, border: "1px solid var(--line)", background: "var(--panel)" }}>{Story()}</div>],
  args: { slug: "web-app-00000000019c", repo: "acme/web-app" },
};
export default meta;
type Story = StoryObj<typeof CodePanel>;

const REPO = "acme/web-app";
const PR = (o: Parameters<typeof pullRequest>[3] = {}) => pullRequest(REPO, 431, "Keep the cart when the session expires", o);

/** Built but never pushed: the branch is only in your repo, with a file not committed. */
export const Unpushed: Story = {
  args: { code: codeState("checkout-keep-cart", { upstream: undefined, uncommitted: 1, behindBase: 3 }) },
};

/** Pushed with a commit more to push, and an open pull request whose CI failed: each failing check
 * links to its run. */
export const FailingCi: Story = {
  args: {
    code: codeState("checkout-keep-cart", {
      ahead: 1,
      prs: [PR({ ci: { state: "failing", failing: [{ name: "test", url: "https://github.com/acme/web-app/actions/runs/1" }, { name: "lint", url: "https://github.com/acme/web-app/actions/runs/2" }] } })],
    }),
  },
};

/** The pull request conflicts with main, which moved 64 commits on, with changes requested and new
 * comments. */
export const Conflicted: Story = {
  args: {
    code: codeState("checkout-keep-cart", {
      behindBase: 64,
      prs: [PR({ mergeable: "conflicts", review: "changes_requested", newComments: 3, ci: { state: "passing", failing: [] } })],
    }),
  },
};

/** Approved and green: ready to merge. */
export const ApprovedAndGreen: Story = {
  args: { code: codeState("checkout-keep-cart", { prs: [PR({ review: "approved", ci: { state: "passing", failing: [] } })] }) },
};

/** Waiting on review with CI running: shown, but nothing needs you. */
export const WaitingOnReview: Story = {
  args: { code: codeState("checkout-keep-cart", { prs: [PR({ ci: { state: "pending", failing: [] } })] }) },
};

/** A stack: the item's branch merged, the next one still open as a draft. */
export const Merged: Story = {
  args: {
    code: codeState("checkout-keep-cart", { worktree: false, local: false, prs: [PR({ state: "merged", review: "approved" }), pullRequest(REPO, 433, "Cart: tests", { state: "draft" })] }),
  },
};

/** gh's login expired: one problem for the app, and the pull requests as last read. */
export const LoggedOut: Story = {
  args: {
    code: codeState("checkout-keep-cart", { stale: true, prs: [PR({ ci: { state: "pending", failing: [] } })] }),
    problem: "Not logged in to GitHub: run `gh auth login` in a terminal",
  },
};
