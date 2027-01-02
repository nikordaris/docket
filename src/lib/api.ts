import { Channel, invoke } from "@tauri-apps/api/core";
import type { Selection } from "./selection";

export type Tags = Record<string, string>;
/** Docket's own status. Sync sets `triage` on new items and opening a session sets `in_progress`; the
 * rest is up to you or Claude. `declined` is an archive you can revive from. */
export type Status = "triage" | "todo" | "in_progress" | "done" | "declined";
/** Every status, in process order. The one definition both queue views read (the board's columns
 * left to right, the list's groups bottom to top) and every status pick lists; custom statuses,
 * when they come, replace this list rather than adding another. */
export const STATUSES: Status[] = ["triage", "todo", "in_progress", "done", "declined"];
export const STATUS_LABEL: Record<Status, string> = {
  triage: "Triage",
  todo: "Todo",
  in_progress: "In progress",
  done: "Done",
  declined: "Declined",
};
/** Shown in the queue unless you ask for done or declined ones. */
export const isActive = (s: Status) => s !== "done" && s !== "declined";
/** What the source says. It never changes `status`; you decide what a closed item means. */
export type SourceState = "open" | "closed";

/** What the user is looking at, for the orchestrator's `get_focus`: the view, the docket shown, the
 * item selected and, on Settings, its section. */
export interface Focus {
  view: "item" | "docket" | "all" | "settings";
  docket: string | null;
  item: string | null;
  section: string | null;
}

export interface Item {
  slug: string;
  source: string;
  id: string;
  title: string;
  updatedAt: string;
  tags: Tags;
  userTags: Tags;
  payload: unknown;
  status: Status;
  sourceState: SourceState;
  session: string | null;
  /** The docket the item is in `dirs` are what its
   * workspace prepared when the item was opened; empty until then. `null` only for old items
   * whose docket is gone. */
  docket: { name: string; cwd: string; dirs: string[] } | null;
}

export interface DocTab {
  name: string;
  content: string;
}

export interface Session {
  agent: string;
  cwd: string;
}

/** How a docket's syncs are going. */
export interface SyncStatus {
  lastSync: number | null;
  lastError: string | null;
  lastReport: { added: number; updated: number; closed: number } | null;
}

export interface ConfigField {
  key: string;
  label: string;
  type: "text" | "choices";
  placeholder: string;
  /** A line under the field that says how to fill it in. */
  help: string;
  /** Text fields: ready-made values, offered in a select with "Custom", which shows the field itself. */
  presets: { value: string; label: string }[];
  /** With `presets`: what the field holds when the user switches to "Custom". */
  customDefault: string | null;
  options: { value: string; label: string }[];
  /** Choices: the value is the picked values joined by commas. */
  multiple: boolean;
  default: string | null;
  required: boolean;
}

/** What a plugin would list with some settings: its first few items, and how many it listed. */
export interface SourcePreview {
  items: { id: string; title: string; url: string | null }[];
  total: number;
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
  /** Its folder. */
  dir: string;
  /** It comes with Docket: it can be turned off, not removed. */
  bundled: boolean;
  /** The dockets made from it, in words. While there are any, it can't be removed. */
  usedBy: string[];
}

/** A workspace: a folder of yours where items are worked on, the agent that works on them, and the rules it
 * works under there. Its dockets fill it with items. Docket keeps those rules in `workspaces/<name>/`. */
export interface Workspace {
  /** Its id and folder name. Show `titleOf` it (`names.ts`). */
  name: string;
  /** What you call it, when that isn't `name`. */
  title?: string;
  /** Your folder, where the work happens. */
  folder: string;
  /** Who works on its items. The one entry is `build`: one agent takes an item from plan to review. */
  agents: Record<string, string>;
  /** Where Docket keeps its instructions, permissions, rules and skills. */
  dir: string;
  /** Each item gets a git worktree. Otherwise they all work in `folder` itself. */
  worktrees: boolean;
  /** Why items can't be worked on there, such as the folder being gone. */
  problem: string | null;
  /** What the items open in it are called. While there are any, its folder can't change. */
  openItems: string[];
}

/** An agent: what a session is for and what it may do. Its folder, `agents/<name>/`, is in Claude Code's formats. */
export interface AgentInfo {
  name: string;
  description: string;
  model: string | null;
  dir: string;
  /** One of Docket's own: it can be edited, not removed. */
  builtin: boolean;
  /** The workspaces that run it. While there are any, it can't be removed. */
  usedBy: string[];
  /** Why its files can't be used, if they can't. */
  error: string | null;
}

/** Whose file `configFile` opens. */
export type ConfigOwner = "agent" | "workspace";

/** A docket: a queue of work items in a workspace, filled from a service by one plugin with some settings. */
export interface Docket {
  /** Its id and folder name. Show `titleOf` it (`names.ts`). */
  name: string;
  /** What you call it, when that isn't `name`. */
  title?: string;
  /** The workspace it's in, where its items are worked on. It never changes. */
  workspace: string;
  /** The plugin that finds its items. It never changes. */
  plugin: string;
  /** The plugin's settings. */
  config: Record<string, string>;
  paused: boolean;
  /** The plugin is installed, valid and enabled. */
  pluginReady: boolean;
  intervalSeconds: number | null;
  status: SyncStatus;
}

/** A folder the file explorer shows for an item (what Claude can see). */
export interface Root {
  label: string;
  path: string;
}

/** What the main area shows: the current docket's page (or every docket's, when none is picked), the
 * selected item, Settings, a docket's page (by name, to link to it), a workspace, or the form to add a workspace or a docket (to `workspace`). */
export type Page =
  | { kind: "home" }
  | { kind: "item" }
  | { kind: "settings" }
  | { kind: "new-workspace" }
  | { kind: "new-docket"; workspace: string }
  | { kind: "docket"; name: string }
  | { kind: "workspace"; name: string };

export type Author = "you" | "claude";
/** The item doc: one versioned doc per item, shared by you and the item's session. */
export const ITEM_DOC = "doc.md";
/** The plan: the worker's Markdown plan for the item's work, which you comment on and approve. */
export const PLAN_DOC = "plan.md";
/** The brief: what you want from the item. Each doc has its own history. */
export const BRIEF_DOC = "brief.md";
/** One of the docs with a history. */
export type HistoryDoc = typeof ITEM_DOC | typeof BRIEF_DOC | typeof PLAN_DOC;
/** The docs you and Claude both write and comment on. */
export type SharedDoc = typeof ITEM_DOC | typeof PLAN_DOC;

export interface Message {
  id: string;
  author: Author;
  body: string;
  at: number;
  /** `queued` until you press Submit; `submitted` until the session has it. */
  state: "queued" | "submitted" | "delivered";
}

/** A comment thread on the item doc or the plan, attached to a passage of it. */
export interface Thread {
  id: string;
  doc: SharedDoc;
  quote: string;
  heading?: string;
  by: Author;
  /** `question`: Claude asking about a preference, with what it would pick. */
  kind: "comment" | "question";
  pick?: string;
  resolved: boolean;
  /** Left open on a plan when it locked, in older items: kept to read, closed to new messages. */
  readonly: boolean;
  messages: Message[];
}

export const threadOpen = (t: Thread) => !t.resolved && !t.readonly;

/** Where an item's work stands, by its docs alone (`flow::Progress`): enough for its attention
 * status (`lib/attention.ts`) without reading the docs. */
export interface Progress {
  started: boolean;
  briefSubmitted: boolean;
  /** Claude presented a plan. */
  plan: boolean;
  /** There's an item doc. */
  doc: boolean;
  /** You approved the plan. */
  approved: boolean;
  /** You accepted the work, and the item doc is still what you accepted. */
  accepted: boolean;
}

/** Where an item's code stands (`code::CodeState`, `items/<slug>/code.json`), as the background
 * watcher last read it. See `lib/code.ts`. */
export interface CodeState {
  /** What its worktree is on, or was last seen on. */
  branch?: string;
  /** A detached HEAD with commits on no branch: its short commit. */
  detached?: string;
  worktree: boolean;
  /** The branch is still in your repo. */
  local: boolean;
  /** What it pushes to; absent when never pushed. */
  upstream?: string;
  ahead: number;
  behind: number;
  /** The base branch, e.g. `origin/main`. */
  base?: string;
  behindBase: number;
  uncommitted: number;
  prs: Pr[];
  /** The pull requests are as last read: GitHub couldn't be read since. */
  stale: boolean;
  githubError?: string;
  gitError?: string;
  seenAt?: string;
  changedAt: number;
  /** Pull requests the item's session reported that the watcher hasn't read (yet, or ever, when
   * they aren't on GitHub): links with their title. */
  reported?: ReportedPr[];
}

/** A pull request the item's session reported with `report_prs`. */
export interface ReportedPr {
  url: string;
  title: string;
  reportedAt: string;
}

export interface Pr {
  number: number;
  /** `owner/name`, from its URL. */
  repo: string;
  title: string;
  url: string;
  state: "open" | "draft" | "merged" | "closed";
  review?: "approved" | "changes_requested" | "review_required";
  mergeable: "clean" | "conflicts" | "blocked" | "behind" | "unknown";
  ci: { state: "none" | "pending" | "passing" | "failing"; failing: { name: string; url?: string }[] };
  /** Reviews and comments by others since you last looked. */
  newComments: number;
}

/** Every watched item's code, by slug, and the app-wide problem reading GitHub. */
export interface CodeView {
  items: Record<string, CodeState>;
  problem?: string;
}

/** The item doc and its threads. */
export interface Flow {
  /** The session was started: by submitting the brief, or Start before there were briefs. */
  started: boolean;
  /** The item doc's text, once it has one. */
  doc: string | null;
  /** The text when you last looked. */
  seen: string | null;
  /** Who wrote each line of `doc`. */
  authors: Author[];
  /** The plan (`plan.md`), once the session presents it; what of it you last saw; who wrote each line. */
  plan: string | null;
  planSeen: string | null;
  planAuthors: Author[];
  /** The threads on the item doc and the plan (each names its `doc`). */
  threads: Thread[];
  /** The brief (`brief.md`): what you want from the item. It starts as the source's copy of the item. */
  brief: string | null;
  /** The brief as you last submitted it to the session; none before the first submit. */
  briefSubmitted: string | null;
  /** The permission mode you approved the plan with (`acceptEdits` or `default`); null while the session plans. */
  mode: string | null;
  /** You accepted the work as the item doc is now. */
  accepted: boolean;
  /** You edited the item doc since Claude last wrote it, and haven't sent the edits ("No, keep building"). */
  docEdited: boolean;
}

/** How you approve the plan: Claude's own choices when a plan is ready (`PLAN_APPROVALS`). */
export type Approval = "accept-edits" | "manual-edits" | "clear-accept-edits";

/** Claude Code's plan approval choices, in its words, the default first. */
export const PLAN_APPROVALS: { approval: Approval; label: string; detail: string }[] = [
  { approval: "accept-edits", label: "Yes, auto-accept edits", detail: "Claude builds the plan in this session, and edits files without asking." },
  { approval: "manual-edits", label: "Yes, manually approve edits", detail: "Claude builds the plan in this session, and asks before each edit." },
  { approval: "clear-accept-edits", label: "Yes, clear context and auto-accept edits", detail: "A fresh session builds the plan from the plan doc, and edits files without asking." },
];

/** One version of the item doc. Every change is one; restoring an old one adds another. */
export interface Version {
  id: string;
  author: Author;
  /** Seconds since the epoch. */
  at: number;
  summary: string;
}

export interface NewComment {
  /** The item doc when left out. */
  doc?: SharedDoc;
  quote: string;
  heading?: string | null;
  body: string;
}

/** What a Claude session is doing: an item's, or the orchestrator's. */
export interface AgentState {
  /** The Herdr agent: what the Claude panel attaches to. */
  agent: string;
  slug?: string;
  /** A session under the item's worker: its worker task. Absent for the worker itself. */
  task?: string;
  orchestrator?: boolean;
  status: "idle" | "working" | "blocked" | "done" | "unknown";
  /** Why it's blocked: `permission`, `question` or `auth`, when Claude said. */
  kind?: string;
  /** What it's waiting on, in Claude's words (e.g. "trust this folder"), when it said. */
  msg?: string;
}

export type TermSpec = { kind: "chat"; slug: string } | { kind: "shell"; slug: string } | { kind: "agent"; agent: string }
  | { kind: "home" }
  | { kind: "settings-shell" }
  | { kind: "docket-shell"; name: string }
  /** Claude itself in the Docket folder, to answer its trust dialog there once (`claude_trust.rs`). */
  | { kind: "trust" };

/** What a watched Claude session sends (see `observeStart`). */
export type ObserveEvent =
  | { type: "size"; cols: number; rows: number }
  | { type: "data"; data: string }
  | { type: "reset" }
  | { type: "end"; reason: string };

/** One program Docket needs (`hc`, `claude`, `git`, `python3`, `gh`) as the app finds it. */
export interface ToolCheck {
  name: string;
  purpose: string;
  /** Sessions can't open without it. */
  required: boolean;
  /** Its path can be set in Settings. `claude` can't: sessions start the one on your PATH. */
  configurable: boolean;
  /** The path set in `~/.docket/settings.json`, if any. */
  configured: string | null;
  /** The program that runs. */
  path: string | null;
  version: string | null;
  /** What's wrong or left to do; `null` when it's ready. */
  problem: string | null;
  /** How to install it. */
  install: string;
  /** The program has been run. `false`: found on disk, its version and login check still to come. */
  checked: boolean;
  /** When the result was found (seconds since 1970), or `null` before it's checked. Results are reused:
   * a version while the program is unchanged, the GitHub login for 15 minutes. */
  checkedAt: number | null;
}

/** `~/.docket/settings.json`: tool name → program path, and folders put before the login shell's PATH. */
/** Whether Claude Code trusts the Docket folder, so item sessions start without its trust dialog.
 * `unknown`: Claude's config couldn't be read. `by` is the trusted folder that covers it. */
export interface ClaudeTrust {
  path: string;
  state: "trusted" | "untrusted" | "unknown";
  by: string | null;
}

export interface ToolSettings {
  tools: Record<string, string>;
  extraPath: string[];
}

/** Whether `main` has something newer than this app (`src-tauri/src/update.rs`). `off`: this build
 * doesn't update itself, as with `npm run dev`. */
export type UpdateStatus =
  | { state: "off" }
  | { state: "current" }
  /** `count` commits are new (0 when `main` moved back); `titles` are the latest few. */
  | { state: "available"; commit: string; count: number; titles: string[] }
  | { state: "updating"; commit: string; step: string }
  | { state: "failed"; commit: string; message: string; log: string };

export const effectiveTags = (i: Item): Tags => ({ ...i.tags, ...i.userTags });

export const api = {
  listItems: () => invoke<Item[]>("list_items"),
  readDocs: (slug: string) => invoke<DocTab[]>("read_docs", { slug }),
  /** Also grants the webview file access to these folders. */
  itemRoots: (slug: string) => invoke<Root[]>("item_roots", { slug }),
  /** A docket context's explorer root: the docket's folder, or the Docket folder for every docket
   * (`null`). Also grants the webview file access to it. */
  docketRoots: (name: string | null) => invoke<Root[]>("docket_roots", { name }),
  setUserTags: (slug: string, tags: Tags) => invoke<void>("set_user_tags", { slug, tags }),
  setStatus: (slug: string, status: Status) => invoke<void>("set_status", { slug, status }),
  saveSelection: (slug: string, selection: Selection) => invoke<void>("save_selection", { slug, selection }),
  readSelection: (slug: string) => invoke<Selection | null>("read_selection", { slug }),
  clearSelection: (slug: string) => invoke<void>("clear_selection", { slug }),
  /** Open the item's Claude session, in its workspace, which prepares it then (e.g. a
   * worktree). */
  openItem: (slug: string) => invoke<Session>("open_item", { slug }),
  /** End the item's Claude session and release its workspace's folders (e.g. delete the worktree). It
   * stays in its docket. Resolves to cleanup failures, if any. */
  closeItem: (slug: string, force = false) => invoke<string[]>("close_item", { slug, force }),
  /** End the item's session, as `closeItem`, and forget its worker's work: worker tasks, the item doc (its
   * history stays), notes, threads and the outbox. The item and its source copy stay. */
  startOver: (slug: string, force = false) => invoke<string[]>("start_over", { slug, force }),
  /** Whether the item's Claude session runs. */
  sessionAlive: (slug: string) => invoke<boolean>("session_alive", { slug }),
  /** The item doc, what you've seen of it, who wrote each line, and its threads. */
  readFlow: (slug: string) => invoke<Flow>("read_flow", { slug }),
  /** Every item's progress, by slug, for the side panel's attention statuses. */
  itemProgress: () => invoke<Record<string, Progress>>("item_progress"),
  /** Where each item's branch and pull requests stand (`lib/code.ts`). */
  itemCode: () => invoke<CodeView>("item_code"),
  /** You opened the item's pull request from its Code strip: its review comments so far aren't new. */
  codeSeen: (slug: string) => invoke<void>("code_seen", { slug }),
  /** Open the item's session and, the first time, send it its opening prompt. */
  startItem: (slug: string) => invoke<Session>("start_item", { slug }),
  /** Save your edit of the brief as a new version; it isn't sent until you submit it. */
  saveBrief: (slug: string, text: string) => invoke<void>("save_brief", { slug, text }),
  /** Save the brief and submit it to the item's session: the first submit starts it with the whole
   * brief, later ones send what changed. Opens the session. */
  submitBrief: (slug: string, text: string) => invoke<Session>("submit_brief", { slug, text }),
  /** Approve the plan with one of Claude's choices, and the session builds it: the same session leaves
   * plan mode in that permission mode, or a new one starts when you clear context. Resolves to
   * whether a new session started. */
  submitPlan: (slug: string, approval: Approval) => invoke<boolean>("submit_plan", { slug, approval }),
  /** "No, keep planning": submit your queued comments with word to revise the plan. Resolves to how many went. */
  keepPlanning: (slug: string) => invoke<number>("keep_planning", { slug }),
  /** "Accept": you accept the work as the item doc says it is now. */
  acceptWork: (slug: string) => invoke<void>("accept_work", { slug }),
  /** "No, keep building": send your comments on the item doc and your edits to it; the session changes
   * the code to match. Resolves to how many comments went. */
  keepBuilding: (slug: string) => invoke<number>("keep_building", { slug }),
  /** Save your edit of the item doc (or the plan) as a new version. */
  saveDoc: (slug: string, text: string, doc: SharedDoc = ITEM_DOC) => invoke<void>("save_doc", { slug, text, doc }),
  /** You've looked at the item doc (or the plan): nothing in it is new any more. */
  markSeen: (slug: string, doc: SharedDoc = ITEM_DOC) => invoke<void>("mark_seen", { slug, doc }),
  /** Every version of one of the item's docs (the item doc by default), newest first. */
  docHistory: (slug: string, doc: HistoryDoc = ITEM_DOC) => invoke<Version[]>("doc_history", { slug, doc }),
  /** One of the item's docs at a version. */
  docVersion: (slug: string, id: string, doc: HistoryDoc = ITEM_DOC) => invoke<string>("doc_version", { slug, id, doc }),
  /** Restore an earlier version of one of the item's docs, as a new version by you. */
  restoreDoc: (slug: string, id: string, doc: HistoryDoc = ITEM_DOC) => invoke<void>("restore_doc", { slug, id, doc }),
  addComment: (slug: string, comment: NewComment) => invoke<Thread>("add_comment", { slug, comment }),
  replyComment: (slug: string, thread: string, body: string) => invoke<Thread>("reply_comment", { slug, thread, body }),
  /** Resolve a thread (accepting Claude's answer or pick is the same). Only you can. */
  resolveThread: (slug: string, thread: string) => invoke<Thread>("resolve_thread", { slug, thread }),
  /** Delete one of your messages that isn't submitted yet. */
  discardComment: (slug: string, message: string) => invoke<void>("discard_comment", { slug, message }),
  /** Send every queued comment and reply. Resolves to how many went. */
  submitComments: (slug: string) => invoke<number>("submit_comments", { slug }),
  /** What each Claude session is doing; changes come as `agent-status` events. */
  agentStatuses: () => invoke<AgentState[]>("agent_statuses"),
  ptySpawn: (term: TermSpec, cols: number, rows: number, onData: (s: string) => void) => {
    const ch = new Channel<string>();
    ch.onmessage = onData;
    return invoke<number>("pty_spawn", { term, cols, rows, onData: ch });
  },
  ptyWrite: (id: number, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: number, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  ptyKill: (id: number) => invoke<void>("pty_kill", { id }),
  /** Watch a Claude session read-only: it never types, resizes or takes the terminal from anyone. */
  observeStart: (term: TermSpec, cols: number, rows: number, onEvent: (e: ObserveEvent) => void) => {
    const ch = new Channel<ObserveEvent>();
    ch.onmessage = onEvent;
    return invoke<number>("observe_start", { term, cols, rows, onEvent: ch });
  },
  observeStop: (id: number) => invoke<void>("observe_stop", { id }),
  listPlugins: () => invoke<PluginInfo[]>("list_plugins"),
  pluginFiles: (id: string) => invoke<DocTab[]>("read_plugin_files", { id }),
  enablePlugin: (id: string) => invoke<void>("enable_plugin", { id }),
  disablePlugin: (id: string) => invoke<void>("disable_plugin", { id }),
  /** Make a plugin from a starter, off until it's enabled. */
  createPlugin: (id: string) => invoke<void>("create_plugin", { id }),
  /** Refused while a docket uses it. */
  removePlugin: (id: string) => invoke<void>("remove_plugin", { id }),
  listDockets: () => invoke<Docket[]>("list_dockets"),
  /** `title` is any name; resolves to the docket's `name`, the id made from it. */
  createDocket: (workspace: string, title: string, plugin: string, config: Record<string, string>) =>
    invoke<string>("create_docket", { workspace, title, plugin, config }),
  /** Call it something else (`null` keeps the name), and change the settings in `config`. Changed settings sync again. */
  updateDocket: (name: string, title: string | null, config: Record<string, string>) => invoke<void>("update_docket", { name, title, config }),
  setDocketPaused: (name: string, paused: boolean) => invoke<void>("set_docket_paused", { name, paused }),
  syncNow: (docket: string) => invoke<void>("sync_now", { docket }),
  /** Run an enabled plugin's `list` with settings no docket has yet, and see its first few items. Writes nothing. */
  previewSource: (plugin: string, config: Record<string, string>) => invoke<SourcePreview>("preview_source", { plugin, config }),
  /** Delete a docket with its items, their notes and their worktrees. Refused while an item in it has
   * a session. */
  deleteDocket: (name: string) => invoke<void>("delete_docket", { name }),
  listWorkspaces: () => invoke<Workspace[]>("list_workspaces"),
  /** `title` is any name; resolves to the workspace's `name`, the id made from it. `folder` must exist. */
  createWorkspace: (title: string, folder: string) => invoke<string>("create_workspace", { title, folder }),
  /** Call it something else. Its `name` and folder stay. */
  renameWorkspace: (name: string, title: string) => invoke<void>("rename_workspace", { name, title }),
  /** Refused while an item is open in it. */
  setWorkspaceFolder: (name: string, folder: string) => invoke<void>("set_workspace_folder", { name, folder }),
  /** Which agent works on its items, from their next session. */
  setWorkspaceAgent: (name: string, agent: string) => invoke<void>("set_workspace_agent", { name, agent }),
  /** Refused while it has dockets. Your folder stays as it is. */
  removeWorkspace: (name: string) => invoke<void>("remove_workspace", { name }),
  listAgents: () => invoke<AgentInfo[]>("list_agents"),
  /** Make agent `name`, a copy of `from`. */
  createAgent: (name: string, from: string) => invoke<void>("create_agent", { name, from }),
  /** Refused while a workspace runs it. */
  removeAgent: (name: string) => invoke<void>("remove_agent", { name }),
  /** The full path of an agent's or a workspace's file, made if it isn't there, to open in the editor. */
  configFile: (owner: ConfigOwner, name: string, path: string) => invoke<string>("config_file", { owner, name, path }),
  /** Start the orchestrator, the app-wide Claude session, or reuse the live one. Resolves to its agent name. */
  openOrchestrator: () => invoke<string>("open_orchestrator"),
  /** Tell the orchestrator what the user is looking at. */
  setFocus: (focus: Focus) => invoke<void>("set_focus", { ...focus }),
  /** Each tool Docket needs, as found on disk. Instant: runs nothing. Tools whose last results are
   * still good come back complete (`checked`). */
  locateTools: () => invoke<ToolCheck[]>("locate_tools"),
  /** Check each tool (version, GitHub login). Each result goes to `onResult` as it finishes; the GitHub
   * login is a network call, so it's usually last. Reuses results still good unless `force`. Resolves
   * when all are done. */
  checkSetup: (onResult: (c: ToolCheck) => void, force = false) => {
    const ch = new Channel<ToolCheck>();
    ch.onmessage = onResult;
    return invoke<void>("check_setup", { force, onResult: ch });
  },
  /** Changes come as `update-status` events. */
  updateStatus: () => invoke<UpdateStatus>("update_status"),
  /** Build the latest `main` in the background and restart into it. Resolves at once; progress and
   * failure come as `update-status` events. */
  installUpdate: () => invoke<void>("install_update"),
  getToolSettings: () => invoke<ToolSettings>("get_tool_settings"),
  /** Whether Claude trusts the Docket folder. Read-only: only Claude's own dialog records trust. */
  claudeTrust: () => invoke<ClaudeTrust>("claude_trust"),
  /** Save and apply to everything started from now on. Resolves to where each tool is now (from disk). */
  saveToolSettings: (settings: ToolSettings) => invoke<ToolCheck[]>("save_tool_settings", { settings }),
};
