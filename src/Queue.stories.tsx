import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { Queue, ALL_DOCKETS } from "./Queue";
import { codeState, defaultState, pullRequest, slugOf } from "./mocks/fixtures";
import type { Progress } from "./lib/api";
import type { State } from "./mocks/fixtures";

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

/** Everything picked, grouped by status in process order from the bottom: triage last, then todo
 * and in progress above it; done and declined on top, folded, so the archive doesn't crowd out
 * active items. */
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

const everything = ByStatus.args!.items!;
/** The board is the queue at its widest: as wide as the docket panel gets past the threshold. */
const wide = [(Story: () => React.ReactNode) => <div style={{ width: 1000, height: "100vh", display: "flex", flexDirection: "column" }}>{Story()}</div>];
const allPicked = () => {
  localStorage.setItem(FILTER_KEY, JSON.stringify({ q: "", status: "all", sources: [], sort: "status" }));
  return () => localStorage.removeItem(FILTER_KEY);
};

/** The wide panel: a column per Docket status but declined (the archive: a card's status pick
 * declines it), left to right in process order, a lane per workspace. With the default filter,
 * done is an empty drop target that says the filter hides it. */
export const Board: Story = { decorators: wide, args: { items, workspaces: s.workspaces, dockets: s.dockets, docket: "web-app", layout: "board" } };

/** A card picked: its tags, `edit tags` and status pick, as on a list row. */
export const BoardSelected: Story = { decorators: wide, args: { ...Board.args, home: false, selected: slugOf(s, "Checkout") } };

/** Cards carry the list's "needs you" lines and attention badges. */
export const BoardNeedsYou: Story = { decorators: wide, args: { ...Board.args, states: NeedsYou.args!.states, progress: Attention.args!.progress } };

/** Everything picked: done fills in; declined items still have no column. */
export const BoardEverything: Story = { decorators: wide, args: { ...Board.args, items: everything }, beforeEach: allPicked };

/** The status pick on one status: every other column is an empty drop target. */
export const BoardFilteredStatus: Story = {
  decorators: wide,
  args: { ...Board.args, items: everything },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({ q: "", status: "triage", sources: [], sort: "status" }));
    return () => localStorage.removeItem(FILTER_KEY);
  },
};

export const Empty: Story = { args: { items: [], workspaces: [], dockets: [], docket: ALL_DOCKETS } };

/** The workspace headers' controls: filter, refresh (sync the workspace's dockets now) and new
 * docket, one set of icon buttons. web-app's refresh skips its paused docket, Design reviews. */
export const RefreshIdle: Story = { args: { items, workspaces: s.workspaces, dockets: s.dockets, docket: "web-app" } };

const refresh = (workspace: string): Story["play"] => async ({ canvasElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: `Sync ${workspace}'s dockets now` }));
};

/** Refreshing: the icon spins and the button is disabled until every sync finishes. */
export const RefreshSyncing: Story = {
  ...RefreshIdle,
  parameters: { demo: { state: (st: State) => void (st.syncs = { "web-app": { delayMs: Infinity } }) } },
  play: refresh("web-app"),
};

/** A refresh finished: what came in, under the header, for a few seconds. */
export const RefreshFinished: Story = {
  ...RefreshIdle,
  parameters: { demo: { state: (st: State) => void (st.syncs = { "web-app": { report: { added: 2, updated: 0, closed: 1 } } }) } },
  play: async (ctx) => {
    await refresh("web-app")!(ctx);
    await within(ctx.canvasElement).findByText("2 new, 1 closed");
  },
};

/** A refresh whose sync failed: the docket and its error, until closed with ×. */
export const RefreshError: Story = {
  ...RefreshIdle,
  parameters: { demo: { state: (st: State) => void (st.syncs = { api: { error: "gh: HTTP 502 from api.github.com (retrying in 5m)" } }) } },
  play: async (ctx) => {
    await refresh("api")!(ctx);
    await within(ctx.canvasElement).findByRole("button", { name: "Close api's sync errors" });
  },
};
