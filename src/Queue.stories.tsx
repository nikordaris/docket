import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Queue, ALL_DOCKETS } from "./Queue";
import { codeState, defaultState, pullRequest, slugOf } from "./mocks/fixtures";
import type { Progress } from "./lib/api";

/** The docket panel's queue: each workspace as one list of the items its dockets bring in, with its
 * own search, status pick and source chips. */
const meta: Meta<typeof Queue> = {
  title: "Components/Queue",
  component: Queue,
  decorators: [(Story) => <div style={{ width: 320, height: "100vh", display: "flex", flexDirection: "column" }}>{Story()}</div>],
  args: { onDocket: fn(), onWorkspace: fn(), onNewDocket: fn(), onSelect: fn(), home: true, selected: null },
};
export default meta;
type Story = StoryObj<typeof Queue>;

const s = defaultState();
// The web-app workspace's second docket (paused) brought in a review too, so its list merges two sources.
const review = s.items[1];
const items = [...s.items, { ...review, slug: "design-review-41", id: "acme/design-system#41", title: "Tokens: new spacing scale", updatedAt: new Date(Date.now() - 50 * 60000).toISOString(), docket: { name: "design-reviews", cwd: "", dirs: [] }, tags: { ...review.tags, url: "https://github.com/acme/design-system/pull/41" } }];
const FILTER_KEY = "docket.filters.web-app";
const OPEN_KEY = "docket.filtersOpen";

export const Docket: Story = { args: { items, workspaces: s.workspaces, dockets: s.dockets, docket: "web-app" } };

/** An item picked: its tags, `edit tags` and its status. */
export const ItemSelected: Story = {
  args: { items: s.items, workspaces: s.workspaces, dockets: s.dockets, docket: "web-app", home: false, selected: slugOf(s, "Checkout") },
};

/** Items whose session waits on a dialog: a "needs you" line on each, with Claude's reason. */
export const NeedsYou: Story = {
  args: {
    items: s.items,
    workspaces: s.workspaces, dockets: s.dockets,
    docket: "web-app",
    states: [
      { agent: "dk-checkout", slug: slugOf(s, "Checkout"), status: "blocked", kind: "permission", msg: "Bash(npm test -- cart)" },
      { agent: "dk-rate-limit", slug: slugOf(s, "Rate-limit"), status: "blocked", kind: "question" },
    ],
  },
};

const progress = (over: Partial<Progress> = {}): Progress => ({ started: true, briefSubmitted: true, plan: true, doc: false, approved: false, accepted: false, ...over });

/** Each item's attention status, from its docs and its sessions: running, needs you (a dialog, or
 * a plan to approve), ready to verify, blocked externally (accepted, waiting on GitHub). Items
 * not started show none, and done ones only their status. */
export const Attention: Story = {
  args: {
    items: s.items,
    workspaces: s.workspaces, dockets: s.dockets,
    docket: "web-app",
    progress: {
      [slugOf(s, "Checkout")]: progress({ approved: true }),
      [slugOf(s, "Rate-limit")]: progress(),
      [slugOf(s, "Search results")]: progress({ approved: true, doc: true }),
      [slugOf(s, "README")]: progress({ approved: true, doc: true, accepted: true }),
    },
    states: [{ agent: "dk-checkout", slug: slugOf(s, "Checkout"), status: "working" }],
  },
};

/** Items whose code needs you, each with its reason: CI failed on one, accepted work never pushed on
 * another. A pull request waiting on review stays quiet (blocked externally). */
export const CodeNeedsYou: Story = {
  args: {
    items: s.items,
    workspaces: s.workspaces, dockets: s.dockets,
    docket: "web-app",
    progress: {
      [slugOf(s, "Checkout")]: progress({ approved: true, doc: true }),
      [slugOf(s, "Search results")]: progress({ approved: true, doc: true, accepted: true }),
      [slugOf(s, "README")]: progress({ approved: true, doc: true, accepted: true }),
    },
    code: {
      [slugOf(s, "Checkout")]: codeState("checkout-keep-cart", { prs: [pullRequest("acme/web-app", 431, "Keep the cart", { ci: { state: "failing", failing: [{ name: "test" }] } })] }),
      [slugOf(s, "Search results")]: codeState("search-results", { upstream: undefined }),
      [slugOf(s, "README")]: codeState("readme", { prs: [pullRequest("acme/web-app", 440, "README", { ci: { state: "pending", failing: [] } })] }),
    },
  },
};

/** A workspace narrowed to one source and searched, its filters open: the other workspaces keep their own, closed. */
export const Filtered: Story = {
  args: { items, workspaces: s.workspaces, dockets: s.dockets, docket: "web-app" },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({ q: "tokens", status: "", sources: ["design-reviews"] }));
    localStorage.setItem(OPEN_KEY, JSON.stringify(["web-app"]));
    return () => {
      localStorage.removeItem(FILTER_KEY);
      localStorage.removeItem(OPEN_KEY);
    };
  },
};

/** Everything picked, grouped by status: in progress, triage and todo open; done and declined
 * folded, so the archive doesn't crowd out active items. */
export const ByStatus: Story = {
  args: {
    items: [
      ...items,
      { ...review, slug: "design-review-38", id: "acme/design-system#38", title: "Retire the old button", status: "done", docket: { name: "design-reviews", cwd: "", dirs: [] } },
      { ...review, slug: "design-review-35", id: "acme/design-system#35", title: "Dark mode for charts", status: "declined", docket: { name: "design-reviews", cwd: "", dirs: [] } },
    ],
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
  },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({ q: "", status: "all", sources: [], sort: "status" }));
    localStorage.setItem(OPEN_KEY, JSON.stringify(["web-app"]));
    return () => {
      localStorage.removeItem(FILTER_KEY);
      localStorage.removeItem(OPEN_KEY);
    };
  },
};

export const Empty: Story = { args: { items: [], workspaces: [], dockets: [], docket: ALL_DOCKETS } };
