import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "./App";
import type { DemoParams } from "../.storybook/preview";
import { addTags, docket, setStatus, slugOf, workspace, type State } from "./mocks/fixtures";
import { allPlayed, approval, prompt, result, say, shell, toolCall, trustDialog, welcome, you, type Transcripts } from "./mocks/term";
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
/** Where the orchestrator runs. */
const HOME = "~/.docket/sessions/orchestrator";
/** Slugs the fixtures give: `<docket>-<number in hex, 12 wide>`. */
const CHECKOUT = "web-app-00000000019c";

/** Wait for every scripted terminal to finish playing. */
async function transcriptsDone() {
  await waitFor(() => expect(allPlayed(window.__shots)).toBe(true), { timeout: 15000 });
}

/** A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started. */
export const DocketOverview: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] },
  }),
};

/** A new install: Claude doesn't trust the Docket folder yet, so the panel offers to trust it once. */
export const TrustDocketFolder: Story = {
  parameters: demo({ state: (s) => void (s.trust = { path: s.trust.path, state: "untrusted", by: null }), storage: WEB }),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText("Trust ~/.docket in Claude?");
  },
};

/** Trusting it: Claude itself opens in the Docket folder, and the user answers its own question. */
export const TrustDocketFolderOpen: Story = {
  parameters: demo({
    state: (s) => void (s.trust = { path: s.trust.path, state: "untrusted", by: null }),
    storage: WEB,
    transcripts: { trust: [trustDialog("/Users/demo/.docket")] },
  }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByText("Open Claude in ~/.docket"));
    await transcriptsDone();
  },
};

const triage = (s: State): Transcripts => {
  const deps = slugOf(s, "Bump vite");
  const dark = slugOf(s, "Dark mode");
  const readme = slugOf(s, "README");
  return {
    "agent:dk-orchestrator": [
      welcome(HOME),
      you("Triage the new PRs, and close the README issue: Maria fixed it in #405."),
      toolCall("docket - get_focus"),
      result('docket: "web-app", item: null'),
      toolCall("docket - list_items", 'docket: "web-app", status: "triage"'),
      result("2 items: #409 Dark mode for the settings pages, #405 Bump vite"),
      toolCall("docket - tag_item", `docket: "web-app", slug: "${deps}", tags: {"area": "deps"}`, (st) => {
        addTags(st, deps, { area: "deps" });
        setStatus(st, deps, "todo");
        changed();
      }),
      result("Tagged #405 area=deps; status todo"),
      toolCall("docket - tag_item", `docket: "web-app", slug: "${dark}", tags: {"area": "ui", "review": "me"}`, (st) => {
        addTags(st, dark, { area: "ui", review: "me" });
        setStatus(st, dark, "todo");
        changed();
      }),
      result("Tagged #409 area=ui, review=me; status todo"),
      toolCall("docket - set_item_status", `docket: "web-app", slug: "${readme}", status: "done"`, (st) => {
        setStatus(st, readme, "done");
        changed();
      }),
      result("#377 is done"),
      say("Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done."),
      prompt(),
    ],
  };
};

/** Before: the orchestrator is asked to triage the docket shown. */
export const OrchestratorTriageBefore: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: { "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()] },
  }),
  play: async () => transcriptsDone(),
};

/** After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
 * queue followed. */
export const OrchestratorTriageAfter: Story = {
  parameters: demo({ storage: WEB, transcripts: triage }),
  play: async ({ canvasElement }) => {
    await transcriptsDone();
    const c = within(canvasElement);
    // The closed issue leaves the queue; the two PRs move to Todo.
    await waitFor(() => expect(c.queryByText("README: local setup is out of date")).toBeNull());
  },
};

/** The orchestrator asks before deleting a docket (`delete_docket` needs approval). */
export const DeleteDocketApproval: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [
        welcome(HOME),
        you("We don't review design-system PRs here any more. Delete that docket."),
        toolCall("docket - list_dockets", ""),
        result("web-app (github, every 5m)\ndesign-reviews (github, paused)\napi (github, every 5m)"),
        approval("docket - delete_docket", 'name: "design-reviews"'),
      ],
    },
  }),
  play: async () => transcriptsDone(),
};

/** Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
 * own item); the breadcrumb goes back to Docket. Sessions in the panel header lists the item's sessions. */
export const ItemSession: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.files": "1" },
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [`chat:${slug}`]: [
          welcome(`~/.docket/workspaces/web-app/worktrees/${slug}`),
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
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    await userEvent.click(await c.findByRole("button", { name: /Sessions/ }));
    expect(await c.findByRole("button", { name: /Worker/ })).toBeTruthy();
    await transcriptsDone();
    await c.findByText("needs=test");
  },
};

/** Claude, building, waits on a tool-use dialog in the item's own session: the header says why, and
 * the panel shows the session, ready to answer. A comment you added meanwhile stays queued:
 * "No, keep building" sends it once Claude stops. */
export const ItemSessionDialog: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "review" }) },
    state: (s) => {
      s.agents = s.agents.map((a) => (a.slug === CHECKOUT && !a.task ? { ...a, status: "blocked", kind: "permission", msg: "Bash(npm test -- cart)" } : a));
    },
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [`chat:${slug}`]: [
          welcome(`~/.docket/workspaces/web-app/worktrees/${slug}`),
          toolCall("Edit", "src/cart.ts"),
          result("Updated src/cart.ts with 6 additions"),
          say("Run the cart tests"),
          approval("Bash", "npm test -- cart"),
        ],
      };
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Needs you");
    await c.findByText("No, keep building sends them once Claude stops");
    expect(c.queryByRole("button", { name: /^Submit/ })).toBeNull();
    // The panel already shows the waiting session, so there's nothing for Answer to bring up.
    expect(c.queryByRole("button", { name: "Answer" })).toBeNull();
    await transcriptsDone();
  },
};

/** The same session while you're in the Docket chat: the item's row says "needs you" and why, and
 * the item's Answer brings its session back to the panel, to answer the dialog. */
export const ItemAnswer: Story = {
  parameters: ItemSessionDialog.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    expect(canvasElement.querySelector(".needs-you")?.textContent).toContain("npm test");
    await userEvent.click(await c.findByRole("button", { name: "Docket chat" }));
    await userEvent.click(await c.findByRole("button", { name: "Answer" }));
    await waitFor(() => expect(c.queryByRole("button", { name: "Answer" })).toBeNull());
    await transcriptsDone();
  },
};

/** A session from before an item had one session (`-plan`, `-build`), still listed under the item's
 * Sessions until you end the item. Picked, the panel shows it read-only (Docket › item › build). Its
 * grid is much taller than the panel (a big terminal drove it last); the view follows Claude's
 * cursor, so the question shows. */
export const ItemOldSession: Story = {
  parameters: demo({
    storage: WEB,
    state: (s) => {
      const slug = slugOf(s, "Checkout");
      s.agents.push({ agent: `dk-${slug}-build`, slug, task: "build", status: "blocked", kind: "permission", msg: "Bash(gh api repos/acme/web-app/issues/412/timeline)" });
    },
    grids: (s) => ({ [`agent:dk-${slugOf(s, "Checkout")}-build`]: { cols: 200, rows: 120 } }),
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [`agent:dk-${slug}-build`]: [
          welcome(`~/.docket/workspaces/web-app/worktrees/${slug}`),
          toolCall("Read", "src/cart.ts"),
          result(Array.from({ length: 90 }, (_, i) => `${String(i + 1).padStart(3)}  // cart.ts line ${i + 1}`).join("\n")),
          say("Look for existing PRs on the issue"),
          approval("Bash", "gh api repos/acme/web-app/issues/412/timeline"),
        ],
      };
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: /Sessions/ }));
    await userEvent.click(await c.findByRole("button", { name: /build/ }));
    await c.findByRole("button", { name: "build" });
    await transcriptsDone();
    const view = () => canvasElement.querySelector("section.chat .term.watch") as HTMLElement;
    await waitFor(() => expect(view().scrollTop).toBeGreaterThan(0));
  },
};

/** The same old session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
 * for the terminal. Watch switches back. */
export const ItemOldSessionType: Story = {
  parameters: ItemOldSession.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: /Sessions/ }));
    await userEvent.click(await c.findByRole("button", { name: /build/ }));
    await userEvent.click(await c.findByRole("button", { name: "Type" }));
    await c.findByRole("button", { name: "Watch" });
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    await transcriptsDone();
  },
};

/** On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
 * is and passes the item's worker a message. */
export const OrchestratorOnItem: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "review" }) },
    transcripts: (s) => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [
          welcome(HOME),
          you("Where is this one at? Ask it to add a test for the expired-token path."),
          toolCall("docket - get_focus"),
          result(`docket: "web-app", item: "${slug}" (Checkout: keep the cart when the session expires, in progress)`),
          toolCall("docket - message_item", `docket: "web-app", slug: "${slug}", text: "Add a test for the expired-token path."`),
          result(`sent: "${slug}"`),
          say("It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it."),
          prompt(),
        ],
      };
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: "Docket chat" }));
    await transcriptsDone();
  },
};

/** An item not started yet, its Sessions menu open: no sessions yet. Submit the brief in the tab, or
 * open the worker in the panel first. */
export const ItemNoSession: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await userEvent.click(await c.findByRole("button", { name: /Sessions/ }));
    await c.findByRole("button", { name: "Open session" });
    await c.findByRole("button", { name: "Open the session in the Claude panel" });
    await c.findByRole("button", { name: "Submit brief" });
  },
};

/** While a session is ending (deleting its folders takes a while), the panel says so and offers
 * nothing for it: no Open, End session or Start over. */
export const ItemEndingSession: Story = {
  parameters: demo({ state: (s) => void (s.endPending = true), storage: WEB, transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: "End session" }));
    await c.findByText("Ending the item's session…");
    expect(c.queryByRole("button", { name: /(re)?open session|end session|start over/i })).toBeNull();
  },
};

/** Ending a started item's session keeps the item where it was: no Submit brief again, and Open
 * session picks it up. */
export const ItemEndSession: Story = {
  parameters: demo({ storage: WEB, transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await waitFor(() => expect(c.queryByRole("button", { name: "Submit brief" })).toBeNull());
    await userEvent.click(await c.findByRole("button", { name: "End session" }));
    await c.findByRole("button", { name: /(Re)?open session/i });
    expect(c.queryByRole("button", { name: "Submit brief" })).toBeNull();
  },
};

/** Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
 * brief, comes back. */
export const ItemStartOver: Story = {
  parameters: demo({ storage: WEB, transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await userEvent.click(await c.findByRole("button", { name: "Start over" }));
    await c.findByRole("button", { name: "Submit brief" });
    await waitFor(() => expect(c.queryByText("Checkout keeps the cart across expired sessions")).toBeNull());
    expect(c.queryByRole("button", { name: "Start over" })).toBeNull();
  },
};

/** The item tab before any work: the brief, started from the PR's description, with Edit and
 * Submit brief, which starts the item's worker. */
export const ItemNotStarted: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByText(/Claude starts planning when you submit the brief/);
    await c.findByRole("button", { name: "Submit brief" });
  },
};

/** The brief of an item Claude is still planning, edited since it was submitted: the change is
 * marked, and Submit brief sends the session only that. Once there's a plan, the brief is read-only. */
export const ItemBriefChanged: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "brief" }) },
    state: (s) => {
      const f = s.flows[CHECKOUT];
      // No plan yet: Claude is still planning from the brief.
      Object.assign(f, { plan: null, planSeen: null, mode: null, doc: null, seen: null, accepted: false });
      f.brief = `${f.briefSubmitted ?? ""}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`;
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Changed since you submitted it.");
    await c.findByRole("button", { name: "Submit brief" });
    (await c.findByText(/Show a notice when the cart was restored/)).scrollIntoView({ block: "center" });
  },
};

/** The plan, waiting for you: what Claude presented in plan mode, with its new line marked and your
 * thread on it. The main button, "Yes, auto-accept edits", approves it with Claude's first choice; Review stays locked until you do. */
export const ItemPlan: Story = {
  parameters: demo({ storage: { "docket.docket": "api", "docket.views": JSON.stringify({ "api-000000000058": "plan" }), "docket.layout": JSON.stringify({ chat: 260 }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByText(/is waiting for you/);
    await c.findByText("Plan: rate-limit the public search endpoint");
    await c.findByRole("button", { name: "Yes, auto-accept edits" });
  },
};

/** The approve button's other choices: Claude Code's own plan approval options, in its words. With
 * an unsent reply on the plan, "No, keep planning" sends it, in place of the comments' Submit. */
export const ItemPlanApprovals: Story = {
  parameters: ItemPlan.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", { name: "Reply" }));
    await userEvent.type(await c.findByPlaceholderText("Reply…"), "Keep partner limits for a follow-up.");
    await userEvent.click(await c.findByRole("button", { name: "Add" }));
    await c.findByText("No, keep planning sends them");
    await userEvent.click(await c.findByRole("button", { name: "Other ways to approve the plan" }));
    await c.findByRole("menuitem", { name: /Yes, manually approve edits/ });
    await c.findByRole("menuitem", { name: /No, keep planning/ });
  },
};

/** An approved plan: Claude builds it in the mode you chose, and Review is open. */
export const ItemPlanRunning: Story = {
  parameters: demo({ storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "plan" }), "docket.layout": JSON.stringify({ chat: 260 }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText(/You approved the plan: Claude builds it and auto-accepts edits/);
  },
};

/** Building: Plan is done and Review is current, "Building" while Claude works. The item doc shows
 * what was built so far, new since you looked, and a question waiting. */
export const ItemDoc: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await c.findByText(/Claude is building the plan/);
  },
};

/** Claude stopped building: what it built waits for you. Accept it, or comment on it or edit it and
 * keep building; "No, keep building" sends your edits and comments. */
export const ItemReview: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "review" }) },
    state: (s) => {
      s.agents = s.agents.map((a) => (a.slug === CHECKOUT ? { ...a, status: "idle" } : a));
      s.flows[CHECKOUT].docEdited = true;
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText(/review what it built/);
    await userEvent.click(await c.findByRole("button", { name: "Other ways to finish the review" }));
    await c.findByRole("menuitem", { name: /No, keep building/ });
  },
};

/** Claude's doc cites code and its notes: a link to a file opens it in a tab, at its line. */
export const ItemDocLinks: Story = {
  parameters: demo({
    storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "review" }) },
    state: (s) => {
      const dir = s.items.find((i) => i.slug === CHECKOUT)!.docket!.dirs[0];
      s.files[`${dir}/src/cart.ts`] = `${"// Saved carts.\n".repeat(80)}${s.files[`${dir}/src/cart.ts`]}`;
      s.flows[CHECKOUT].doc += `\n## Evidence\n| Criterion | Where |\n| --- | --- |\n| The cart is restored | [\`cart.ts:81\`](${dir}/src/cart.ts#L81) |\n| The tests pass | [notes/test-runs.md](notes/test-runs.md) |\n`;
    },
  }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    // This demo has no such note: the doc says so and stays.
    await userEvent.click(await c.findByRole("link", { name: "notes/test-runs.md" }));
    await c.findByText(/Can't open notes\/test-runs\.md/);
  },
};

/** The file a doc's link opened, at the line it named. */
export const ItemDocLinkOpened: Story = {
  parameters: ItemDocLinks.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("link", { name: "cart.ts:81" }));
    await c.findByText(/restoreCart/);
  },
};

/** The item doc's history, from History on the Review step: every version with who made it; an older
 * one shown against the current doc, ready to restore as a new version. */
export const ItemDocHistory: Story = {
  parameters: demo({ storage: { ...WEB, "docket.views": JSON.stringify({ [CHECKOUT]: "review" }) } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", { name: "History" }));
    await userEvent.click(await c.findByText("Started the build notes"));
    await c.findByRole("button", { name: "Restore this version" });
  },
};

/** The plan doc has its own history: each version Claude wrote or you edited, shown against the
 * current plan, ready to restore. */
export const ItemPlanHistory: Story = {
  parameters: ItemPlan.parameters,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", { name: "History" }));
    await userEvent.click(await c.findByText("Edited the plan"));
    await c.findByRole("button", { name: "Restore this version" });
  },
};

/** Threads beside the item doc in every state; replying to Claude's question queues it until "No,
 * keep building" sends it, once Claude stops. */
export const ItemFlowThreads: Story = {
  parameters: demo({ storage: WEB }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    const question = (await c.findByText(/I've gone with 7 days/)).closest(".thread") as HTMLElement;
    await userEvent.click(within(question).getByRole("button", { name: "Reply" }));
    await userEvent.type(within(question).getByPlaceholderText("Reply…"), "14 days: people come back after a fortnight.");
    await userEvent.click(within(question).getByRole("button", { name: "Add" }));
    await c.findByText("2 unsent comments");
  },
};

/** An agent, open from the file tree to edit: a Claude Code subagent file, with Claude settings beside it. */
export const AgentFiles: Story = {
  parameters: demo({ storage: { ...WEB, "docket.files": "1", "docket.settings.section": "tools", "docket.openTabs": JSON.stringify(["settings"]), "docket.activeTab": "settings" }, transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] } }),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("agents"));
    await userEvent.click(await c.findByText("build"));
    await userEvent.click(await c.findByText("AGENTS.md"));
    // CodeMirror renders only the lines in view and splits each line into highlight spans, so match
    // whole lines near the top: the prompt body is out of view.
    const line = (re: RegExp) => c.findByText((_, el) => !!el?.classList.contains("cm-line") && re.test(el.textContent ?? ""));
    await line(/^name: build$/);
    await line(/^description: Works on the item in its workspace with you/);
    await c.findByText("settings.json");
  },
};

/** hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings. */
export const SetupNeeded: Story = {
  parameters: demo({
    storage: WEB,
    state: (s) => {
      Object.assign(s.tools.find((t) => t.name === "hc")!, { path: null, version: null, problem: "Not found on PATH" });
    },
    transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] },
  }),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole("alert");
    await transcriptsDone();
  },
};

/** Settings, with the orchestrator still in the panel: it wrote a plugin and asks before enabling it. */
export const Settings: Story = {
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [
        welcome(HOME),
        you("Write a source plugin for Linear issues assigned to me, and turn it on."),
        toolCall("Write", "~/.docket/source-plugins/linear/plugin.py"),
        result("Wrote 64 lines"),
        say("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets `LINEAR_API_KEY`."),
        approval("docket - enable_plugin", 'id: "linear"'),
      ],
    },
  }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  },
};

/** A workspace's page, with its dockets. */
export const WorkspacePage: Story = {
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:web-app"]),
      "docket.activeTab": "workspace:web-app",
    },
  }),
};

/** A workspace whose folder is gone. */
export const WorkspaceError: Story = {
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:design-system"]),
      "docket.activeTab": "workspace:design-system",
    },
  }),
};

/** Nothing yet: the first-run state. The orchestrator is already there to make the first workspace. */
export const Empty: Story = {
  parameters: demo({
    state: (s) => {
      s.items = [];
      s.dockets = [];
      s.workspaces = [];
    },
    transcripts: {
      "agent:dk-orchestrator": [
        welcome(HOME),
        you("Set up ~/work/web-app, with its PRs."),
        toolCall("docket - create_workspace", 'title: "Web app", folder: "~/work/web-app"', (st) => {
          st.workspaces.push(workspace("web-app", { title: "Web app" }));
          void emit("dockets-changed");
        }),
        result('Made workspace "web-app"'),
        toolCall("docket - create_docket", 'workspace: "web-app", title: "Web PRs", plugin: "github", config: { repo: "acme/web-app" }', (st) => {
          st.dockets.push(docket("web-app", "web-prs", { repo: "acme/web-app", events: "pr-all" }, { title: "Web PRs" }));
          void emit("dockets-changed");
        }),
        result('Made docket "web-prs"'),
        say("Workspace `Web app` works in ~/work/web-app, and docket `Web PRs` is bringing in the repo's pull requests."),
        prompt(),
      ],
    },
  }),
  play: async () => transcriptsDone(),
};

/** Something landed on `main`: the popup that offers it. */
export const UpdateAvailable: Story = {
  parameters: demo({
    state: (s) => {
      s.update = {
        state: "available",
        commit: "9f1c2ab",
        count: 7,
        titles: [
          "Show why a session needs you, and Answer the one that's waiting",
          "Plan in Claude's plan mode",
          "Track an item as Brief, Plan, Review",
          "Show the worker plan as a graph",
          "Make the worker plan data",
        ],
      };
    },
    storage: WEB,
    transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] },
  }),
};

/** The update is building, after a click on Update. */
export const Updating: Story = {
  ...UpdateAvailable,
  play: async ({ canvasElement }) => {
    const popup = await within(canvasElement).findByRole("status", { name: "Update available" });
    await userEvent.click(within(popup).getByRole("button", { name: "Update" }));
    await within(canvasElement).findByRole("status", { name: "Updating Docket" });
  },
};

/** Later folds the popup into a button in the bottom bar. */
export const UpdateFolded: Story = {
  ...UpdateAvailable,
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Later" }));
    await within(canvasElement).findByRole("button", { name: "Update" });
  },
};

/** The new commit didn't build; the app you had keeps running. */
export const UpdateFailed: Story = {
  parameters: demo({
    state: (s) => {
      s.update = {
        state: "failed",
        commit: "9f1c2ab",
        message: "==> Building the app\nerror[E0425]: cannot find value `stor` in this scope\n  --> src/app.rs:228:5\nerror: could not compile `docket` (lib) due to 1 previous error",
        log: "/Users/me/Library/Application Support/dev.docket.app/update.log",
      };
    },
    storage: WEB,
    transcripts: { "agent:dk-orchestrator": [welcome(HOME), prompt()] },
  }),
};
