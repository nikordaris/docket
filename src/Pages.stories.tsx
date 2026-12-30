import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import type { ReactNode } from "react";
import { SourcePage } from "./Sources";
import { WorkspacePage } from "./Workspaces";
import { DocketPage, NewDocketPage } from "./Dockets";
import { SettingsPage } from "./Settings";
import { defaultState, type State } from "./mocks/fixtures";

/** The main area's pages, each on its own. They load from the fake backend. */
const meta: Meta = {
  title: "Components/Pages",
  decorators: [(Story) => <div style={{ height: "100vh", overflow: "auto" }}>{Story() as ReactNode}</div>],
};
export default meta;
type Story = StoryObj;

const items = defaultState().items;

export const Docket: Story = { render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} /> };
/** Its source failed to sync. */
export const DocketSyncError: Story = { render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} /> };
/** A docket shown by the name you typed, being renamed. */
export const DocketRename: Story = {
  render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} />,
  parameters: { demo: { state: (s: State) => void (s.dockets.find((d) => d.name === "web-app")!.title = "Web app & design") } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Rename" }));
  },
};
export const NewDocket: Story = { render: () => <NewDocketPage onCreated={fn()} onCancel={fn()} /> };
export const Source: Story = {
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />,
};
export const SourceSyncError: Story = { render: () => <SourcePage docket="api" name="api" onOpen={fn()} onDocket={fn()} onGone={fn()} /> };
export const NewSource: Story = { render: () => <SourcePage docket="web-app" name={null} onOpen={fn()} onDocket={fn()} onGone={fn()} /> };
/** Any name will do: the id comes from it. */
export const NewSourceNamed: Story = {
  ...NewSource,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Design PRs & issues");
  },
};
/** Editing a source, with the workspace its items are worked in. */
export const SourceEdit: Story = {
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Edit" }));
    await c.findByRole("option", { name: "Design system" });
  },
};
export const Workspace: Story = { render: () => <WorkspacePage name="web-app" onFile={fn()} onGone={fn()} /> };
/** Its folder isn't a git repo, so items share it. */
export const WorkspacePlainFolder: Story = { render: () => <WorkspacePage name="notes" onFile={fn()} onGone={fn()} /> };
/** Its folder is gone. */
export const WorkspaceProblem: Story = { render: () => <WorkspacePage name="design-system" onFile={fn()} onGone={fn()} /> };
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
export const SettingsSources: Story = settings("sources");
export const SettingsWorkspaces: Story = settings("workspaces");
export const SettingsAgents: Story = settings("agents");
export const SettingsPlugins: Story = settings("plugins");
export const SettingsTools: Story = settings("tools");

/** Adding a workspace: pick its folder, and it's called what the folder is. */
export const SettingsNewWorkspace: Story = {
  ...settings("workspaces"),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Add workspace" }));
    await userEvent.click(await c.findByRole("button", { name: "Choose…" }));
    await c.findByDisplayValue("mobile-app");
  },
};

/** Removing a workspace that a source uses is refused, and says which. */
export const SettingsWorkspaceInUse: Story = {
  ...settings("workspaces"),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const row = (await c.findByRole("button", { name: "web-app" })).closest("tr") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await c.findByText(/web-app is in use by source web-app\/web-app/);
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
