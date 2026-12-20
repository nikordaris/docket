import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "./App";
import type { DemoParams } from "../.storybook/preview";
import { addTags, setStatus, slugOf, type State } from "./mocks/fixtures";
import { allPlayed, approval, prompt, result, say, shell, toolCall, welcome, you, type Transcripts } from "./mocks/term";
import { emit } from "@tauri-apps/api/event";

/** The whole app against the fake backend: what you see in Docket, with scripted Claude sessions. */
const meta: Meta<typeof App> = {
  title: "Screens/App",
  component: App,
};
export default meta;
type Story = StoryObj<typeof App>;

const demo = (d: DemoParams) => ({ demo: d });
const changed = () => void emit("items-changed");
/** Open the web-app docket, with its Claude panel. */
const WEB = { "docket.docket": "web-app" };
/** Slugs the fixtures give: `<docket>-<number in hex, 12 wide>`. */
const CHECKOUT = "web-app-00000000019c";

/** Wait for every scripted terminal to finish playing. */
async function transcriptsDone() {
  await waitFor(() => expect(allPlayed(window.__shots)).toBe(true), { timeout: 15000 });
}

/** A docket with nothing playing yet: the Claude panel has just started. */
export const DocketOverview: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), prompt()] },
  }),
};

const triage = (s: State): Transcripts => {
  const deps = slugOf(s, "Bump vite");
  const dark = slugOf(s, "Dark mode");
  const readme = slugOf(s, "README");
  return {
    "agent:dk-docket-web-app": [
      welcome("~/.docket/dockets/web-app"),
      you("Triage the new PRs, and close the README issue: Maria fixed it in #405."),
      toolCall("docket - list_items", 'status: "triage"'),
      result("2 items: #409 Dark mode for the settings pages, #405 Bump vite"),
      toolCall("docket - tag_item", `slug: "${deps}", tags: {"area": "deps"}`, (st) => {
        addTags(st, deps, { area: "deps" });
        setStatus(st, deps, "todo");
        changed();
      }),
      result("Tagged #405 area=deps; status todo"),
      toolCall("docket - tag_item", `slug: "${dark}", tags: {"area": "ui", "review": "me"}`, (st) => {
        addTags(st, dark, { area: "ui", review: "me" });
        setStatus(st, dark, "todo");
        changed();
      }),
      result("Tagged #409 area=ui, review=me; status todo"),
      toolCall("docket - set_item_status", `slug: "${readme}", status: "done"`, (st) => {
        setStatus(st, readme, "done");
        changed();
      }),
      result("#377 is done"),
      say("Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done."),
      prompt(),
    ],
  };
};

/** Before: the docket's own Claude session is asked to triage. (#6) */
export const DocketSessionBefore: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()] },
  }),
  play: async () => transcriptsDone(),
};

/** After: it tagged the PRs and closed the issue through Docket's MCP server; the queue followed. (#6) */
export const DocketSessionAfter: Story = {
  parameters: demo({ storage: WEB, transcripts: triage }),
  play: async ({ canvasElement }) => {
    await transcriptsDone();
    const c = within(canvasElement);
    // The closed issue leaves the queue; the two PRs move to Todo.
    await waitFor(() => expect(c.queryByText("README: local setup is out of date")).toBeNull());
  },
};

/** The docket session asks before removing a source (`delete_source` needs approval). (#6) */
export const DeleteSourceApproval: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-docket-web-app": [
        welcome("~/.docket/dockets/web-app"),
        you("We don't review design-system PRs here any more. Remove that source."),
        toolCall("docket - list_sources"),
        result("web-app (github, every 5m)\ndesign-reviews (github, paused)"),
        approval("docket - delete_source", 'name: "design-reviews"'),
      ],
    },
  }),
  play: async () => transcriptsDone(),
};

/** An item's doc, with the Claude panel open on the item's session, which tags its own item. (#6) */
export const ItemSession: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.files": "1", "docket.itemChat": "1", "docket.views": JSON.stringify({ [CHECKOUT]: "doc" }) },
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        [`chat:${slug}`]: [
          welcome(`~/.docket/dockets/web-app/web-app/worktrees/${slug}`),
          you("Review this PR. Anything missing before it merges?"),
          toolCall("Read", "src/cart.ts"),
          result("Read 4 lines"),
          say("The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes."),
          toolCall("docket - tag_item", 'tags: {"needs": "test"}', (st) => {
            addTags(st, slug, { needs: "test" });
            changed();
          }),
          result("Tagged this item needs=test"),
          say("I tagged the item `needs=test`. Want me to write the test in the worktree?"),
          prompt(),
        ],
        [`shell:${slug}`]: [shell(`web-app/worktrees/${slug.slice(-6)}`, "git log --oneline -3", "a1f3c9e Restore the cart after re-login\n7be21d0 Save the cart per user\n5c0d4aa Merge main"), shell(`web-app/worktrees/${slug.slice(-6)}`)],
      };
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await transcriptsDone();
    await c.findByText("needs=test");
  },
};

/** The same session, watched read-only: Watch swaps typing for herdr-core's observer, which
 * never types into or resizes the session. Type switches back. (#51) */
export const ItemSessionWatch: Story = {
  parameters: ItemSession.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: "Watch" }));
    await c.findByRole("button", { name: "Type" });
    await waitFor(() => expect(canvasElement.querySelector(".term.watch")).not.toBeNull());
    await transcriptsDone();
  },
};

/** An item not started yet, with the Claude panel open: Start in the tab, or open the session to talk first. */
export const ItemNoSession: Story = {
  parameters: demo({ storage: { ...WEB, "docket.itemChat": "1" } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByRole("button", { name: "Open session" });
    await c.findByRole("button", { name: "Start" });
  },
};

/** The item tab before any work: the PR, with Start, and the Doc and History views. */
export const ItemNotStarted: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByRole("button", { name: "Start" });
  },
};

/** Planning: the item doc with the plan draft, Claude's new line marked, Edit, and a thread on it. */
export const ItemDocPlanning: Story = {
  parameters: demo({ storage: { "docket.docket": "api" } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByText("Plan: rate-limit the public search endpoint");
    await c.findByRole("button", { name: "Edit" });
  },
};

/** Building: the item doc, with what was built so far new since you looked, and a question waiting. */
export const ItemDoc: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
  },
};

/** The item doc's history: every version with who made it; an older one shown against the current doc,
 * ready to restore as a new version. */
export const ItemDocHistory: Story = {
  parameters: demo({ storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "history" }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByText("Wrote the plan"));
    await c.findByRole("button", { name: "Restore this version" });
  },
};

/** Threads beside the item doc in every state; replying to Claude's question queues it until Submit. */
export const ItemFlowThreads: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    const question = (await c.findByText(/I've gone with 7 days/)).closest(".thread") as HTMLElement;
    await userEvent.click(within(question).getByRole("button", { name: "Reply" }));
    await userEvent.type(within(question).getByPlaceholderText("Reply…"), "14 days: people come back after a fortnight.");
    await userEvent.click(within(question).getByRole("button", { name: "Add" }));
    await c.findByRole("button", { name: "Submit (2)" });
  },
};

/** A docket's agents, open from its file tree to edit: what each session may do, and its prompt. */
export const DocketAgents: Story = {
  parameters: demo({ storage: { ...WEB, "docket.files": "1" }, transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("agents"));
    await userEvent.click(await c.findByText("plan.md"));
    // CodeMirror renders only the lines in view and splits each line into highlight spans, so match
    // whole lines near the top: the prompt body is out of view.
    const line = (re: RegExp) => c.findByText((_, el) => !!el?.classList.contains("cm-line") && re.test(el.textContent ?? ""));
    await line(/^description: Researches the item and writes the plan/);
    await line(/^filesystem: read$/);
  },
};

/** hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings. */
export const SetupNeeded: Story = {
  parameters: demo({
    storage: WEB,
    state: (s) => {
      Object.assign(s.tools.find((t) => t.name === "hc")!, { path: null, version: null, problem: "Not found on PATH" });
    },
    transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), prompt()] },
  }),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole("alert");
    await transcriptsDone();
  },
};

/** Settings, with the plugin-writing Claude session. */
export const Settings: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-settings": [
        welcome("~/.docket"),
        you("Write a source plugin for Linear issues assigned to me."),
        toolCall("Write", "source-plugins/linear/plugin.py"),
        result("Wrote 64 lines"),
        say("The Linear plugin is ready to review in Settings. It needs `LINEAR_API_KEY`."),
        prompt(),
      ],
    },
  }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  },
};

/** A source's page, with its sync status. */
export const SourcePage: Story = {
  parameters: demo({
    storage: {
      ...WEB,
      "docket.docketTabs": JSON.stringify({ "docket:web-app": ["source:web-app"] }),
      "docket.active": JSON.stringify({ "docket:web-app": "source:web-app" }),
    },
  }),
};

/** A workspace that failed to set up, with its error and Retry. */
export const WorkspaceError: Story = {
  parameters: demo({
    storage: {
      ...WEB,
      "docket.docketTabs": JSON.stringify({ "docket:web-app": ["workspace:design-system"] }),
      "docket.active": JSON.stringify({ "docket:web-app": "workspace:design-system" }),
    },
  }),
};

/** No dockets yet: the first-run state. */
export const Empty: Story = {
  parameters: demo({
    state: (s) => {
      s.items = [];
      s.dockets = [];
      s.sources = [];
    },
  }),
};
