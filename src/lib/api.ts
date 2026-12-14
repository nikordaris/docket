import { Channel, invoke } from "@tauri-apps/api/core";
import type { Selection } from "./selection";

export type Tags = Record<string, string>;
/** Docket's own status. Sync sets `triage` on new items and opening a session sets `in_progress`; the
 * rest is up to you or Claude. `declined` is an archive you can revive from. */
export type Status = "triage" | "todo" | "in_progress" | "done" | "declined";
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
  /** The docket the item is in (its source belongs to that docket). `dirs` are what the docket's
   * workspace plugins prepared when the item was opened; empty until then. `null` only for old items
   * whose source is gone. */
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

export type PluginKind = "source" | "workspace";

export interface SourceStatus {
  lastSync: number | null;
  lastError: string | null;
  lastReport: { added: number; updated: number; closed: number } | null;
}

/** A queue source: one use of a source plugin, with settings. It fills its docket. */
export interface SourceInfo {
  docket: string;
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

/** One workspace plugin added to a docket; it owns `dockets/<docket>/<name>/`. */
export interface PluginInstance {
  name: string;
  plugin: string;
  config: Record<string, string>;
  status: "creating" | "ready" | "error";
  error: string | null;
}

/** A docket: a queue of work items filled by its sources, and the folder they're worked in, with
 * workspace plugins (a git repo, for example) added to it. */
export interface Docket {
  name: string;
  plugins: PluginInstance[];
}

/** A folder the file explorer shows for an item (what Claude can see). */
export interface Root {
  label: string;
  path: string;
}

/** What the main area shows: the current docket's page (or every docket's, when none is picked), the
 * selected item, Settings, the new-docket form, or one of a docket's sources (`name: null` is "new"). */
export type Page =
  | { kind: "home" }
  | { kind: "item" }
  | { kind: "settings" }
  | { kind: "new-docket" }
  | { kind: "source"; docket: string; name: string | null }
  | { kind: "workspace"; docket: string; name: string };

/** What the item tab shows: the item itself (issue or PR); under Build its plan, its Artifact, the
 * build's changes in its worktrees, or a pull request's description; under Review a pull request's
 * summary or its changes. */
export type Step = "item" | "plan" | "artifact" | "build-changes" | "description" | "summary" | "changes";
/** How far the item's flow has got: reading it, shaping the plan, building (the plan is locked). */
export type Stage = "read" | "plan" | "build";
/** One of an item's Claude sessions: planning, build, and review (for pull requests that aren't yours). */
export type Mode = "plan" | "build" | "review";

/** A pull request's description, diff and review summary (each `null` until there is one). */
export interface PrDocs {
  description: string | null;
  diff: string | null;
  review: string | null;
}
export type Author = "you" | "claude";
export const PLAN_DOC = "plan.md";
export const ARTIFACT_DOC = "artifact.md";
export type FlowDoc = typeof PLAN_DOC | typeof ARTIFACT_DOC;
/** A pull request's review summary and its changes, in `prs/<n>/`. */
export const REVIEW_DOC = "review.md";
export const DIFF_DOC = "changes.diff";
/** The build's changes in the item's worktrees against their base branch (the Build step's Changes). */
export const BUILD_DIFF = "build.diff";
export type ThreadDoc = FlowDoc | typeof BUILD_DIFF | typeof REVIEW_DOC | typeof DIFF_DOC;

/** The diff line a thread is on: `new` for added and unchanged lines, `old` for removed ones. */
export interface LineRef {
  path: string;
  side: "new" | "old";
  line: number;
}

/** What you do with a pull request's comments: reviewers post them (or ask Claude); authors send
 * them to Claude or post them as a comment. */
export type ReviewAction = "comment" | "approve" | "request_changes" | "ask_agent" | "send_to_agent" | "comment_on_pr";

export interface Message {
  id: string;
  author: Author;
  body: string;
  at: number;
  /** `queued` until you press Submit; `submitted` until the session has it; `posted` once its skill
   * posted it to the source. */
  state: "queued" | "submitted" | "delivered" | "posted";
}

/** A comment thread on the plan, the Artifact, or a pull request's summary or changes, attached to a
 * passage (or a diff line) of it. */
export interface Thread {
  id: string;
  doc: ThreadDoc;
  /** The pull request, for threads on its summary or changes. */
  pr?: string;
  /** For threads on the changes: the line (`quote` is its text). */
  line?: LineRef;
  /** Where its skill posted it, once it did. */
  posted?: string;
  quote: string;
  heading?: string;
  by: Author;
  /** `question`: Claude asking about a preference, with what it would pick. */
  kind: "comment" | "question";
  pick?: string;
  resolved: boolean;
  /** On the plan, left open when it locked: kept to read, closed to new messages. */
  readonly: boolean;
  messages: Message[];
}

export const threadOpen = (t: Thread) => !t.resolved && !t.readonly;

export interface Flow {
  stage: Stage;
  planLockedAt: number | null;
  plan: string | null;
  artifact: string | null;
  /** Per doc: the text when you last looked, and who wrote each line. */
  docs: Partial<Record<FlowDoc, { seen: string; authors: Author[] }>>;
  threads: Thread[];
}

export interface NewComment {
  doc: ThreadDoc;
  quote: string;
  heading?: string | null;
  body: string;
  pr?: string;
  line?: LineRef;
}

/** Why Implement wants a confirmation. */
export interface Unsettled {
  openThreads: number;
  unsent: number;
}

/** What a Claude session is doing: an item's planning or build session, or a docket's. */
export interface AgentState {
  slug?: string;
  mode?: Mode;
  docket?: string;
  status: "idle" | "working" | "blocked" | "done" | "unknown";
}

export type TermSpec = { kind: "chat"; slug: string; mode?: Mode } | { kind: "shell"; slug: string; step?: "artifact" } | { kind: "agent"; agent: string }
  | { kind: "home" }
  | { kind: "settings-shell" }
  | { kind: "docket-shell"; name: string };

/** One program Docket needs (`herdr`, `claude`, `git`, `python3`, `gh`) as the app finds it. */
export interface ToolCheck {
  name: string;
  purpose: string;
  /** Sessions can't open without it. */
  required: boolean;
  /** Its path can be set in Settings. `claude` can't: Herdr starts it from your shell's PATH. */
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
export interface ToolSettings {
  tools: Record<string, string>;
  extraPath: string[];
}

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
  /** Open one of the item's Claude sessions (without a mode: the one that fits its stage), in its docket,
   * whose workspace plugins prepare it then (e.g. a worktree). */
  openItem: (slug: string, mode?: Mode) => invoke<Session>("open_item", { slug, mode }),
  /** End the item's Claude session and release its workspace plugins' folders (e.g. delete the worktree). It
   * stays in its docket. Resolves to cleanup failures, if any. */
  closeItem: (slug: string, force = false) => invoke<string[]>("close_item", { slug, force }),
  /** Whether one of the item's Claude sessions runs (without a mode: any). */
  sessionAlive: (slug: string, mode?: Mode) => invoke<boolean>("session_alive", { slug, mode }),
  readFlow: (slug: string) => invoke<Flow>("read_flow", { slug }),
  /** Move to the Plan step and start the planning session, which drafts the plan. */
  buildPlan: (slug: string) => invoke<Session>("build_plan", { slug }),
  /** Lock the plan and start the build session. Resolves to what's unsettled (and does nothing) unless
   * nothing is or `force`. */
  implement: (slug: string, force = false) => invoke<Unsettled | null>("implement", { slug, force }),
  /** Ask the session that works on pull request `pr` to write its review summary; returns that session. */
  requestReview: (slug: string, pr: string) => invoke<Mode>("request_review", { slug, pr }),
  /** Publish, on Build: the build session publishes the work (its `on-publish-requested` skill), which
   * by default opens the pull request that takes the item to Review. */
  publish: (slug: string) => invoke<void>("publish", { slug }),
  prDocs: (slug: string, pr: string) => invoke<PrDocs>("pr_docs", { slug, pr }),
  /** Diff the item's worktrees against their base branch now (committed or not, new files too). */
  buildChanges: (slug: string) => invoke<string>("build_changes", { slug }),
  /** Save your edit of the plan (only before it locks). */
  saveDoc: (slug: string, doc: FlowDoc, text: string) => invoke<void>("save_doc", { slug, doc, text }),
  /** You've looked at `doc`: nothing in it is new any more. */
  markSeen: (slug: string, doc: FlowDoc) => invoke<void>("mark_seen", { slug, doc }),
  addComment: (slug: string, comment: NewComment) => invoke<Thread>("add_comment", { slug, comment }),
  replyComment: (slug: string, thread: string, body: string) => invoke<Thread>("reply_comment", { slug, thread, body }),
  /** Resolve a thread (accepting Claude's answer or pick is the same). Only you can. */
  resolveThread: (slug: string, thread: string) => invoke<Thread>("resolve_thread", { slug, thread }),
  /** Delete one of your messages that isn't submitted yet. */
  discardComment: (slug: string, message: string) => invoke<void>("discard_comment", { slug, message }),
  /** Discard every unsent message on pull request `pr`, or with none on the plan and the Artifact. */
  discardUnsent: (slug: string, pr?: string) => invoke<number>("discard_unsent", { slug, pr: pr ?? null }),
  /** Send every queued comment and reply. Resolves to how many went. */
  submitComments: (slug: string) => invoke<number>("submit_comments", { slug }),
  restartSession: (slug: string, mode: Mode) => invoke<void>("restart_session", { slug, mode }),
  submitReview: (slug: string, pr: string, action: ReviewAction, body: string | null) =>
    invoke<number>("submit_review", { slug, pr, action, body }),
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
  listPlugins: (kind: PluginKind) => invoke<PluginInfo[]>("list_plugins", { kind }),
  pluginFiles: (kind: PluginKind, id: string) => invoke<DocTab[]>("read_plugin_files", { kind, id }),
  enablePlugin: (kind: PluginKind, id: string) => invoke<void>("enable_plugin", { kind, id }),
  disablePlugin: (kind: PluginKind, id: string) => invoke<void>("disable_plugin", { kind, id }),
  listSources: () => invoke<SourceInfo[]>("list_sources"),
  createSource: (docket: string, name: string, plugin: string, config: Record<string, string>) =>
    invoke<void>("create_source", { docket, name, plugin, config }),
  setSourcePaused: (docket: string, name: string, paused: boolean) => invoke<void>("set_source_paused", { docket, name, paused }),
  /** Its triage items go with it; the rest stay, detached (their source becomes `<name> (removed)`). */
  deleteSource: (docket: string, name: string) => invoke<{ removed: number; kept: number }>("delete_source", { docket, name }),
  updateSourceConfig: (docket: string, name: string, config: Record<string, string>) =>
    invoke<void>("update_source_config", { docket, name, config }),
  updateWorkspaceConfig: (docket: string, name: string, config: Record<string, string>) =>
    invoke<void>("update_workspace_config", { docket, name, config }),
  syncNow: (docket: string, name: string) => invoke<void>("sync_now", { docket, name }),
  listDockets: () => invoke<Docket[]>("list_dockets"),
  createDocket: (name: string) => invoke<void>("create_docket", { name }),
  /** Delete a docket with its items, sources, clones and worktrees, and end its Claude session.
   * Refused while an item in it has a session. */
  deleteDocket: (name: string) => invoke<void>("delete_docket", { name }),
  addWorkspacePlugin: (docket: string, name: string, plugin: string, config: Record<string, string>) =>
    invoke<void>("add_workspace_plugin", { docket, name, plugin, config }),
  retryWorkspacePlugin: (docket: string, name: string) => invoke<void>("retry_workspace_plugin", { docket, name }),
  removeWorkspacePlugin: (docket: string, name: string) => invoke<void>("remove_workspace_plugin", { docket, name }),
  /** Start the Settings Claude session (plugin writing), or reuse the live one. Resolves to its agent name. */
  openSettingsSession: () => invoke<string>("open_settings_session"),
  /** Start docket `name`'s Claude session, or reuse the live one. Resolves to its agent name. */
  openDocketSession: (name: string) => invoke<string>("open_docket_session", { name }),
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
  getToolSettings: () => invoke<ToolSettings>("get_tool_settings"),
  /** Save and apply to everything started from now on. Resolves to where each tool is now (from disk). */
  saveToolSettings: (settings: ToolSettings) => invoke<ToolCheck[]>("save_tool_settings", { settings }),
};
