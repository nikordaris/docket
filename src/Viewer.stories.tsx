import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DocView } from "./Viewer";
import { FileEditor } from "./FileEditor";
import { PluginReview } from "./PluginReview";
import { defaultState, slugOf } from "./mocks/fixtures";

/** What the viewer shows: an item's rendered document, a file in the editor, a plugin to review. */
const meta: Meta = {
  title: "Components/Viewer",
  decorators: [(Story) => <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>{Story()}</div>],
};
export default meta;
type Story = StoryObj;

const s = defaultState();
const doc = s.docs[slugOf(s, "Checkout")][0];

export const Document: Story = { render: () => <DocView doc={doc} onSelect={fn()} /> };

const code = 'export function restoreCart(id: string) {\n  // Keep the cart across expired sessions.\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? "[]");\n}\n';
const tab = { path: "/w/src/cart.ts", label: "web-app/src/cart.ts", content: code, saved: code, readOnly: false, diskChanged: null, problem: null };
const editor = { onEdit: fn(), onSave: fn(), onReload: fn(), onKeep: fn(), onSelect: fn() };

export const File: Story = { render: () => <FileEditor tab={tab} {...editor} /> };
export const FileUnsaved: Story = { render: () => <FileEditor tab={{ ...tab, content: code + "\nexport const VERSION = 2;\n" }} {...editor} /> };
export const FileChangedOnDisk: Story = {
  render: () => <FileEditor tab={{ ...tab, content: code + "// mine\n", diskChanged: code + "// theirs\n" }} {...editor} />,
};
export const FileBinary: Story = { render: () => <FileEditor tab={{ ...tab, path: "/w/logo.png", label: "logo.png", problem: "binary" }} {...editor} /> };
export const FileReadOnly: Story = { render: () => <FileEditor tab={{ ...tab, readOnly: true }} {...editor} /> };

export const PluginToReview: Story = {
  render: () => (
    <div className="page">
      <PluginReview
        title="Review Linear"
        intro={<p>Docket runs this plugin's code on your machine. Read it before you enable it.</p>}
        files={s.pluginFiles["source:linear"]}
        openFile="plugin.json"
        onEnable={fn()}
        onCancel={fn()}
      />
    </div>
  ),
};
