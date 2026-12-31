import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import type { ReactNode } from "react";
import { NewWorkspacePage, WorkspacePage } from "./Workspaces";
import { DocketPage, NewDocketPage } from "./Dockets";
import { AllDocketsPage } from "./Home";
import { SettingsPage } from "./Settings";
import { defaultState, docket, type State } from "./mocks/fixtures";

/** The main area's pages, each on its own. They load from the fake backend. */
const meta: Meta = {
  title: "Components/Pages",
  decorators: [(Story) => <div style={{ height: "100vh", overflow: "auto" }}>{Story() as ReactNode}</div>],
};
export default meta;
type Story = StoryObj;

const items = defaultState().items;

export const Docket: Story = { render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} /> };
/** Its last sync failed. */
export const DocketSyncError: Story = { render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} /> };
export const DocketPaused: Story = { render: () => <DocketPage name="design-reviews" items={items} onOpen={fn()} onGone={fn()} /> };
/** Changing a docket's name and what it brings in. */
export const DocketEdit: Story = {
  ...Docket,
  parameters: { demo: { state: (s: State) => void (s.dockets.find((d) => d.name === "web-app")!.title = "Web app & design") } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByText(/GitHub · every/);
    await userEvent.click(await c.findByRole("button", { name: "Edit" }));
  },
};
/** Adding a docket to a workspace. Any name will do: the id comes from it. */
export const NewDocket: Story = {
  render: () => <NewDocketPage workspace="notes" onCreated={fn()} onCancel={fn()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Design PRs & issues");
  },
};
/** Testing a GitHub search query before creating the docket: the first few items it brings in. */
const testQuery = (query: string, shows: string | RegExp): Story => ({
  render: () => <NewDocketPage workspace="notes" onCreated={fn()} onCancel={fn()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Bugs");
    await userEvent.type(c.getByLabelText("Repository"), "acme/web-app");
    await userEvent.selectOptions(c.getByLabelText("Query"), "Custom");
    const field = c.getByLabelText("Custom query");
    await userEvent.clear(field);
    await userEvent.type(field, query);
    await userEvent.click(c.getByRole("button", { name: "Test" }));
    await c.findByText(shows);
  },
});
export const NewDocketTest: Story = testQuery("is:issue label:bug -label:wontfix", "First 5 of 12 items");
/** Custom shows the query field, starting from the plugin's custom default. */
export const NewDocketCustom: Story = {
  render: () => <NewDocketPage workspace="notes" onCreated={fn()} onCancel={fn()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Mine");
    await userEvent.type(c.getByLabelText("Repository"), "acme/web-app");
    await userEvent.selectOptions(c.getByLabelText("Query"), "Custom");
    await c.findByLabelText("Custom query");
  },
};
/** A query that finds nothing. */
export const NewDocketTestEmpty: Story = testQuery("is:issue label:nomatch", "No items match.");
/** A query GitHub rejects: its message, as a sync would show it. */
export const NewDocketTestError: Story = testQuery("(is:pr label:bug", /invalid syntax/);
/** Every workspace and its dockets at a glance. */
export const AllDockets: Story = { render: () => <AllDocketsPage items={items} onOpen={fn()} /> };
export const AllDocketsEmpty: Story = {
  render: () => <AllDocketsPage items={[]} onOpen={fn()} />,
  parameters: { demo: { state: (s: State) => void Object.assign(s, { items: [], dockets: [], workspaces: [] }) } },
};
export const Workspace: Story = { render: () => <WorkspacePage name="web-app" onOpen={fn()} onFile={fn()} onGone={fn()} /> };
/** Its folder isn't a git repo, so the two items open there share it. */
export const WorkspacePlainFolder: Story = {
  render: () => <WorkspacePage name="notes" onOpen={fn()} onFile={fn()} onGone={fn()} />,
  parameters: {
    demo: {
      state: (s: State) => {
        s.dockets.push(docket("notes", "launch", { repo: "acme/launch", query: "is:issue assignee:@me" }, { title: "Launch tasks" }));
        for (const i of s.items.slice(-2)) i.docket = { ...i.docket!, name: "launch", dirs: ["/Users/demo/Documents/Launch"] };
      },
    },
  },
};
/** Its folder is gone. */
export const WorkspaceProblem: Story = { render: () => <WorkspacePage name="design-system" onOpen={fn()} onFile={fn()} onGone={fn()} /> };
export const WorkspaceEdit: Story = {
  ...Workspace,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Edit" }));
    await c.findByRole("option", { name: "careful-build" });
  },
};

/** Settings, one section at a time. */
const settings = (section: string, state?: (s: State) => void): Story => ({
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: { demo: { storage: { "docket.settings.section": section }, state } },
});
export const SettingsWorkspaces: Story = settings("workspaces");
export const SettingsAgents: Story = settings("agents");
export const SettingsPlugins: Story = settings("plugins");
export const SettingsTools: Story = settings("tools");

/** Adding a workspace: pick its folder, and it's called what the folder is. */
export const NewWorkspace: Story = {
  render: () => <NewWorkspacePage onCreated={fn()} onCancel={fn()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Choose…" }));
    await c.findByDisplayValue("mobile-app");
  },
};

/** Removing a workspace that has dockets is refused, and says which. */
export const SettingsWorkspaceInUse: Story = {
  ...settings("workspaces"),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const row = (await c.findByRole("button", { name: "Design reviews" })).closest("tr") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await c.findByText(/web-app is in use by docket web-app, docket Design reviews/);
  },
};

/** Settings → Tools on a Mac that isn't set up: hc missing, gh not logged in, git and an extra
 * PATH folder set by hand. */
export const SettingsToolProblems: Story = {
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: {
    demo: {
      storage: { "docket.settings.section": "tools" },
      state: (s: State) => {
        const t = (n: string) => s.tools.find((x) => x.name === n)!;
        Object.assign(t("hc"), { path: null, version: null, problem: "Not found on PATH" });
        Object.assign(t("gh"), { problem: "Not logged in to GitHub: run `gh auth login` in a terminal" });
        Object.assign(t("git"), { configured: "/opt/homebrew/bin/git", path: "/opt/homebrew/Cellar/git/2.52.0/bin/git", version: "git version 2.52.0" });
        s.toolSettings = { tools: { git: "/opt/homebrew/bin/git" }, extraPath: ["~/.local/bin"] };
      },
    },
  },
};

/** Settings → Tools mid-check: every row is listed, and gh's GitHub login check (a network call) is
 * still running. */
export const SettingsToolsChecking: Story = {
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: { demo: { storage: { "docket.settings.section": "tools" }, state: (s: State) => void (s.toolsPending = ["gh"]) } },
};
