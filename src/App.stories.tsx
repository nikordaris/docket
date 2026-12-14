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
const RATE_LIMIT = "api-000000000058";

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

/** An item on its Artifact step, with the Claude panel open on the build session, which tags its own item. (#6) */
export const ItemSession: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.files": "1", "docket.itemChat": "1", "docket.steps": JSON.stringify({ [CHECKOUT]: "artifact" }) },
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        [`chat:${slug}:build`]: [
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

/** An item not planned yet, with the Claude panel open: on the item step it shows the docket's session. */
export const ItemNoSession: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.itemChat": "1" },
    transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), prompt()] },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("README: local setup is out of date"));
    await c.findByText("Docket · web-app");
    await c.findByRole("button", { name: "Build plan" });
  },
};


/** The item tab on the Item step: an issue with no PR yet, with Build plan, and Build and Review greyed out. */
export const ItemFlowRead: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("README: local setup is out of date"));
    await c.findByRole("button", { name: "Build plan" });
  },
};

/** An issue with a stack of three PRs and someone else's PR: rows in the side panel, and the item
 * tab's switcher open on them. */
export const ItemPrStack: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Search results flicker when typing fast"));
    await userEvent.click(await c.findByRole("button", { name: /#401/ }));
    await c.findByRole("listbox", { name: "Show pull request" });
  },
};

/** Someone else's PR, built elsewhere: it opens on Review, with nothing planned here and Review PR to
 * ask the review session to review it. */
export const ItemReviewImport: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByRole("button", { name: "Review PR" });
    await c.findByText(/No summary yet/);
  },
};

/** Review of the first PR in a stack: Claude's summary of it. */
export const ItemReviewSummary: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Search results flicker when typing fast"));
    await userEvent.click(await c.findByRole("button", { name: /^Review(?! PR)/ }));
    await c.findByText("Search: debounce the input");
  },
};

/** Review: the selected PR's changes, file by file. */
export const ItemReviewChanges: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Search results flicker when typing fast"));
    await userEvent.click(await c.findByRole("button", { name: /^Review(?! PR)/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Changes/ }));
    await c.findByText("src/lib/useDebounced.ts");
  },
};

/** Review: comments on lines of the changes, one already posted to GitHub, and Submit. */
export const ItemReviewThreads: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Search results flicker when typing fast"));
    await userEvent.click(await c.findByRole("button", { name: /^Review(?! PR)/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Changes/ }));
    await c.findByText("250 ms feels slow on a fast connection. Could the wait be a prop?");
  },
};

/** Review: the Submit dialog for someone else's pull request (approve, request changes, comment, or ask Claude). */
export const ItemReviewSubmit: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Search results flicker when typing fast"));
    await userEvent.click(await c.findByRole("button", { name: /PRs ▾/ }));
    await userEvent.click(within(await c.findByRole("listbox", { name: "Show pull request" })).getByRole("option", { name: /#396/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Review(?! PR)/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Changes/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Submit review/ }));
    await c.findByRole("dialog");
  },
};

/** Review: every PR merged, so a banner says so. The item stays in progress until you press Mark done. */
export const ItemReviewMerged: Story = {
  parameters: demo({
    storage: WEB,
    state: (s: State) => {
      const i = s.items.find((x) => x.title.startsWith("Dark mode"))!;
      for (const p of (i.payload as { prs: { state: string }[] }).prs) p.state = "merged";
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByText(/is merged\. Done is yours to decide\./);
  },
};

/** Planning: the plan draft with Edit and Implement, and a thread on it. */
export const ItemFlowPlan: Story = {
  parameters: demo({ storage: { "docket.docket": "api", "docket.steps": JSON.stringify({ [RATE_LIMIT]: "plan" }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByRole("button", { name: "Implement" });
    await c.findByText("Plan: rate-limit the public search endpoint");
  },
};

/** Building: the Artifact, new since you looked, with Claude writing and a question waiting. */
export const ItemFlowArtifact: Story = {
  parameters: demo({ storage: { ...WEB, "docket.steps": JSON.stringify({ [CHECKOUT]: "artifact" }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
  },
};

/** An issue built here with no pull request yet: Publish has the build session open one, which takes it to Review. */
export const ItemFlowPublish: Story = {
  parameters: demo({
    storage: WEB,
    state: (s) => {
      const readme = slugOf(s, "README");
      s.items.find((i) => i.slug === readme)!.status = "in_progress";
      s.flows[readme] = {
        stage: "build",
        planLockedAt: null,
        plan: "# Plan: fix the local setup docs\n",
        artifact: "# README setup fixed\n\nThe setup section now matches `npm run dev`.\n",
        docs: {},
        threads: [],
      };
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("README: local setup is out of date"));
    await userEvent.click(await c.findByRole("button", { name: /^Build/ }));
    await userEvent.click(await c.findByRole("button", { name: "Publish" }));
    // The fake build session opens #420, and Review opens.
    await waitFor(() => expect(c.getByRole("button", { name: /^Review/ })).toBeEnabled(), { timeout: 3000 });
  },
};

/** Build's Changes: what the build changed in the worktree, committed or not, to comment on before
 * Publish. The comment queues until Submit, which sends it to the build session. */
export const ItemFlowBuildChanges: Story = {
  parameters: ItemFlowPublish.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("README: local setup is out of date"));
    await userEvent.click(await c.findByRole("button", { name: /^Build/ }));
    await userEvent.click(await c.findByRole("button", { name: /^Changes/ }));
    await userEvent.click(await c.findByRole("button", { name: "Comment on README.md line 6" }));
    await userEvent.type(await c.findByPlaceholderText("Comment on this line…"), "Say where the label is defined.");
    await userEvent.click(await c.findByRole("button", { name: "Add" }));
    await c.findByText(/1 unsent comment/);
  },
};

/** Threads beside the Artifact in every state; replying to Claude's question queues it until Submit. */
export const ItemFlowThreads: Story = {
  parameters: demo({ storage: { ...WEB, "docket.steps": JSON.stringify({ [CHECKOUT]: "artifact" }) } }),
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

/** A docket's skills (what Docket's events run), open from its file tree to edit. */
export const DocketSkills: Story = {
  parameters: demo({ storage: { ...WEB, "docket.files": "1" }, transcripts: { "agent:dk-docket-web-app": [welcome("~/.docket/dockets/web-app"), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText(".claude"));
    await userEvent.click(await c.findByText("skills"));
    await userEvent.click(await c.findByText("on-plan-requested"));
    await userEvent.click(await c.findByText("SKILL.md"));
    await c.findByText(/The user pressed Build plan/);
  },
};

/** Herdr isn't installed: a banner says sessions can't start and links to Settings. */
export const SetupNeeded: Story = {
  parameters: demo({
    storage: WEB,
    state: (s) => {
      Object.assign(s.tools.find((t) => t.name === "herdr")!, { path: null, version: null, problem: "Not found on PATH" });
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
