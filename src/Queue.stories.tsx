import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Queue, ALL_DOCKETS } from "./Queue";
import { defaultState, slugOf } from "./mocks/fixtures";

/** The docket panel's queue: every docket as a foldable group of its items. */
const meta: Meta<typeof Queue> = {
  title: "Components/Queue",
  component: Queue,
  decorators: [(Story) => <div style={{ width: 320, height: "100vh", display: "flex", flexDirection: "column" }}>{Story()}</div>],
  args: { onDocket: fn(), onSelect: fn(), home: true, selected: null },
};
export default meta;
type Story = StoryObj<typeof Queue>;

const s = defaultState();

export const Docket: Story = { args: { items: s.items, dockets: s.dockets, docket: "web-app" } };

/** An item picked: its tags, `edit tags` and its status. */
export const ItemSelected: Story = {
  args: { items: s.items, dockets: s.dockets, docket: "web-app", home: false, selected: slugOf(s, "Checkout") },
};

/** Sessions waiting on a dialog: a "needs you" line per blocked session, with Claude's reason. */
export const NeedsYou: Story = {
  args: {
    items: s.items,
    dockets: s.dockets,
    docket: "web-app",
    states: [
      { agent: "dk-checkout", slug: slugOf(s, "Checkout"), status: "working" },
      { agent: "dk-checkout-plan", slug: slugOf(s, "Checkout"), task: "plan", status: "blocked", kind: "permission", msg: "Bash(gh api repos/acme/web-app/issues/412/timeline)" },
      { agent: "dk-checkout-build", slug: slugOf(s, "Checkout"), task: "build", status: "blocked", kind: "question" },
    ],
  },
};

export const Empty: Story = { args: { items: [], dockets: [], docket: ALL_DOCKETS } };
