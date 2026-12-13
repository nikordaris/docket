import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import type { ReactNode } from "react";
import { SourcePage } from "./Sources";
import { WorkspacePage } from "./Workspaces";
import { DocketPage, NewDocketPage } from "./Dockets";
import { SettingsPage } from "./Settings";
import { defaultState } from "./mocks/fixtures";

/** The main area's pages, each on its own. They load from the fake backend. */
const meta: Meta = {
  title: "Components/Pages",
  decorators: [(Story) => <div style={{ height: "100vh", overflow: "auto" }}>{Story() as ReactNode}</div>],
};
export default meta;
type Story = StoryObj;

const items = defaultState().items;

export const Docket: Story = { render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} /> };
export const DocketSettingUp: Story = { render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} /> };
export const NewDocket: Story = { render: () => <NewDocketPage onCreated={fn()} onCancel={fn()} /> };
export const Source: Story = {
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />,
};
export const SourceSyncError: Story = { render: () => <SourcePage docket="api" name="api" onOpen={fn()} onDocket={fn()} onGone={fn()} /> };
export const NewSource: Story = { render: () => <SourcePage docket="web-app" name={null} onOpen={fn()} onDocket={fn()} onGone={fn()} /> };
export const Workspace: Story = { render: () => <WorkspacePage docket="web-app" name="web-app" onDocket={fn()} onGone={fn()} /> };
export const WorkspaceFailed: Story = {
  render: () => <WorkspacePage docket="web-app" name="design-system" onDocket={fn()} onGone={fn()} />,
};
export const WorkspaceCreating: Story = { render: () => <WorkspacePage docket="api" name="api" onDocket={fn()} onGone={fn()} /> };
export const Settings: Story = { render: () => <SettingsPage /> };
