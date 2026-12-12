import { Channel, invoke } from "@tauri-apps/api/core";
import type { Selection } from "./selection";

export type Tags = Record<string, string>;
export type ItemState = "open" | "closed_at_source" | "done";

export interface Item {
  slug: string;
  source: string;
  id: string;
  title: string;
  updatedAt: string;
  tags: Tags;
  userTags: Tags;
  payload: unknown;
  state: ItemState;
  session: string | null;
  /** The workspace whose docket the item is in (its source belongs to that workspace). `dirs` are what
   * the workspace's plugins prepared when the item was opened; empty until then. `null` only for old
   * items whose source is gone. */
  workspace: { name: string; cwd: string; dirs: string[] } | null;
}

export interface DocTab {
  name: string;
  content: string;
}

export interface Session {
  agent: string;
  cwd: string;
}

export type PluginKind = "source" | "workspace";

export interface SourceStatus {
  lastSync: number | null;
  lastError: string | null;
  lastReport: { added: number; updated: number; closed: number } | null;
}

/** A queue source: one use of a source plugin, with settings. It fills its workspace's docket. */
export interface SourceInfo {
  workspace: string;
  name: string;
  plugin: string;
  config: Record<string, string>;
  paused: boolean;
  /** The plugin is installed, valid and enabled. */
  pluginReady: boolean;
  intervalSeconds: number | null;
  status: SourceStatus;
}

export interface ConfigField {
  key: string;
  label: string;
  type: "text" | "choices";
  placeholder: string;
  options: { value: string; label: string }[];
  /** Choices: the value is the picked values joined by commas. */
  multiple: boolean;
  default: string | null;
  required: boolean;
}

export interface PluginInfo {
  id: string;
  name: string | null;
  enabled: boolean;
  changed: boolean;
  env: string[];
  config: ConfigField[];
  intervalSeconds: number | null;
  manifestError: string | null;
}

/** One plugin added to a workspace; it owns `workspaces/<workspace>/<name>/`. */
export interface PluginInstance {
  name: string;
  plugin: string;
  config: Record<string, string>;
  status: "creating" | "ready" | "error";
  error: string | null;
}

/** A project folder with plugins added to it, and a docket filled by its sources. */
export interface Workspace {
  name: string;
  plugins: PluginInstance[];
}

/** Which docket the queue shows: every workspace's merged, or one workspace's. */
export type DocketFilter = { kind: "all" } | { kind: "workspace"; name: string };

/** Ready to open items in: every plugin in it has finished setting up. */
export const workspaceReady = (w: Workspace) => w.plugins.every((p) => p.status === "ready");

/** A folder the file explorer shows for an item (what Claude can see). */
export interface Root {
  label: string;
  path: string;
}

/** What the queue screen's main area shows: the docket home, the selected item, or a workspace page, or a
 * workspace's source page (`name: null` is "new"). */
export type Page =
  | { kind: "home" }
  | { kind: "item" }
  | { kind: "settings" }
  | { kind: "workspace"; name: string | null }
  | { kind: "source"; workspace: string; name: string | null };

export type TermSpec = { kind: "chat"; slug: string } | { kind: "shell"; slug: string } | { kind: "agent"; agent: string }
  | { kind: "home" }
  | { kind: "settings-shell" }
  | { kind: "workspace-shell"; name: string };

export const effectiveTags = (i: Item): Tags => ({ ...i.tags, ...i.userTags });

export const api = {
  listItems: () => invoke<Item[]>("list_items"),
  readDocs: (slug: string) => invoke<DocTab[]>("read_docs", { slug }),
  /** Also grants the webview file access to these folders. */
  itemRoots: (slug: string) => invoke<Root[]>("item_roots", { slug }),
  setUserTags: (slug: string, tags: Tags) => invoke<void>("set_user_tags", { slug, tags }),
  setDone: (slug: string, done: boolean) => invoke<void>("set_done", { slug, done }),
  saveSelection: (slug: string, selection: Selection) => invoke<void>("save_selection", { slug, selection }),
  readSelection: (slug: string) => invoke<Selection | null>("read_selection", { slug }),
  clearSelection: (slug: string) => invoke<void>("clear_selection", { slug }),
  /** Opens in the item's workspace, whose plugins prepare it then (e.g. a worktree). */
  openItem: (slug: string) => invoke<Session>("open_item", { slug }),
  /** End the item's Claude session and release its workspace folders (e.g. delete the worktree). It
   * stays in its docket. Resolves to cleanup failures, if any. */
  closeItem: (slug: string, force = false) => invoke<string[]>("close_item", { slug, force }),
  sessionAlive: (slug: string) => invoke<boolean>("session_alive", { slug }),
  ptySpawn: (term: TermSpec, cols: number, rows: number, onData: (s: string) => void) => {
    const ch = new Channel<string>();
    ch.onmessage = onData;
    return invoke<number>("pty_spawn", { term, cols, rows, onData: ch });
  },
  ptyWrite: (id: number, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: number, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  ptyKill: (id: number) => invoke<void>("pty_kill", { id }),
  listPlugins: (kind: PluginKind) => invoke<PluginInfo[]>("list_plugins", { kind }),
  pluginFiles: (kind: PluginKind, id: string) => invoke<DocTab[]>("read_plugin_files", { kind, id }),
  enablePlugin: (kind: PluginKind, id: string) => invoke<void>("enable_plugin", { kind, id }),
  disablePlugin: (kind: PluginKind, id: string) => invoke<void>("disable_plugin", { kind, id }),
  listSources: () => invoke<SourceInfo[]>("list_sources"),
  createSource: (workspace: string, name: string, plugin: string, config: Record<string, string>) =>
    invoke<void>("create_source", { workspace, name, plugin, config }),
  setSourcePaused: (workspace: string, name: string, paused: boolean) => invoke<void>("set_source_paused", { workspace, name, paused }),
  deleteSource: (workspace: string, name: string) => invoke<void>("delete_source", { workspace, name }),
  syncNow: (workspace: string, name: string) => invoke<void>("sync_now", { workspace, name }),
  listWorkspaces: () => invoke<Workspace[]>("list_workspaces"),
  createWorkspace: (name: string) => invoke<void>("create_workspace", { name }),
  /** Delete a workspace with its docket, sources, clones and worktrees. Refused while an item in it has a session. */
  deleteWorkspace: (name: string) => invoke<void>("delete_workspace", { name }),
  addWorkspacePlugin: (workspace: string, name: string, plugin: string, config: Record<string, string>) =>
    invoke<void>("add_workspace_plugin", { workspace, name, plugin, config }),
  retryWorkspacePlugin: (workspace: string, name: string) => invoke<void>("retry_workspace_plugin", { workspace, name }),
  removeWorkspacePlugin: (workspace: string, name: string) => invoke<void>("remove_workspace_plugin", { workspace, name }),
  /** Start the Settings Claude session (plugin writing), or reuse the live one. Resolves to its agent name. */
  openSettingsSession: () => invoke<string>("open_settings_session"),
  /** Start the Docket Claude session (the home context), or reuse the live one. Resolves to its agent name. */
  openDocketSession: () => invoke<string>("open_docket_session"),
};
