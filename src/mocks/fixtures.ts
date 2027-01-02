/** A fake Docket for Storybook: the state the mock backend (`backend.ts`) answers from. Stories
 * start from `defaultState()` and change what they need. Nothing here touches a real store. */
import type { AgentInfo, AgentState, CodeState, CodeView, ConfigField, Pr, DocTab, Docket, Flow, Item, PluginInfo, Status, Thread, ToolCheck, ToolSettings, ClaudeTrust, UpdateStatus, Version, Workspace } from "../lib/api";
import type { Selection } from "../lib/selection";
import githubManifest from "../../source-plugins/github/plugin.json";
// Docket's own agents, as a new install gets them.
import BUILD_AGENT from "../../src-tauri/defaults/agents/build/AGENTS.md?raw";
import BUILD_SETTINGS from "../../src-tauri/defaults/agents/build/settings.json?raw";

/** Where the fake store lives; only used to build paths. */
export const HOME = "/Users/demo/.docket";
/** Stories render at this time, so "2h ago" stays the same in every screenshot. */
export const NOW = Date.parse("2026-12-10T17:00:00Z");

export interface State {
  items: Item[];
  dockets: Docket[];
  /** `openItems` is worked out from the items when listed. */
  workspaces: Workspace[];
  /** The agents to pick from; `usedBy` is worked out from the workspaces when listed. */
  agentList: AgentInfo[];
  plugins: PluginInfo[];
  pluginFiles: Record<string, DocTab[]>;
  docs: Record<string, DocTab[]>;
  selections: Record<string, Selection | null>;
  /** A virtual file system: file path → contents. Folders are implied by the paths. */
  files: Record<string, string>;
  /** What the native folder picker returns; `null` is cancelled. */
  pickedFolder: string | null;
  /** What `plugin:dialog|ask` answers (the native confirm dialog). */
  ask: boolean;
  /** What Settings → Tools shows (the app runs each tool to find this). */
  tools: ToolCheck[];
  toolSettings: ToolSettings;
  /** Whether Claude trusts the Docket folder (trusted by default, so the panel starts the orchestrator). */
  trust: ClaudeTrust;
  /** Whether there's an update to this app. */
  update: UpdateStatus;
  /** Tools whose check never finishes, to show a row still checking. */
  toolsPending?: string[];
  /** Ending a session never finishes, to show one ending: Claude has exited, its folders remain. */
  endPending?: boolean;
  /** Each item's doc and threads; items not listed have no doc yet. */
  flows: Record<string, Flow>;
  /** Each item doc's versions, newest first, with their text. */
  versions: Record<string, { version: Version; text: string }[]>;
  /** What each Claude session is doing. */
  agents: AgentState[];
  /** Where each item's branch and pull requests stand (`code.rs`), and the problem reading GitHub. */
  code: CodeView;
  /** What syncing a docket does, by docket: how long it takes (`Infinity` never finishes), what it
   * reports, or the error it fails with. Dockets not listed sync at once and find nothing new. */
  syncs?: Record<string, { delayMs?: number; report?: { added: number; updated: number; closed: number }; error?: string }>;
}

/** An item's code: on branch `branch`, pushed, up to date, no pull request yet. */
export const codeState = (branch: string, o: Partial<CodeState> = {}): CodeState => ({
  branch,
  worktree: true,
  local: true,
  upstream: `origin/${branch}`,
  ahead: 0,
  behind: 0,
  base: "origin/main",
  behindBase: 0,
  uncommitted: 0,
  prs: [],
  stale: false,
  changedAt: 0,
  ...o,
});

/** Pull request `number` of `repo`, open, waiting on review, CI not run. */
export const pullRequest = (repo: string, number: number, title: string, o: Partial<Pr> = {}): Pr => ({
  number,
  repo,
  title,
  url: `https://github.com/${repo}/pull/${number}`,
  state: "open",
  review: "review_required",
  mergeable: "clean",
  ci: { state: "none", failing: [] },
  newComments: 0,
  ...o,
});

/** An item at the start: not started, no doc. */
export const emptyFlow = (): Flow => ({
  started: false,
  doc: null,
  seen: null,
  authors: [],
  plan: null,
  planSeen: null,
  planAuthors: [],
  threads: [],
  brief: null,
  briefSubmitted: null,
  mode: null,
  accepted: false,
  docEdited: false,
});

const tool = (name: string, purpose: string, path: string, version: string, install: string, o: Partial<ToolCheck> = {}): ToolCheck => ({
  name,
  purpose,
  required: true,
  configurable: true,
  configured: null,
  path,
  version,
  problem: null,
  install,
  checked: true,
  checkedAt: NOW / 1000 - 4 * 60,
  ...o,
});

/** Every tool found and working, as on a set-up Mac. */
export const readyTools = (): ToolCheck[] => [
  tool("hc", "herdr-core: runs the Claude sessions, so they outlive the app", "/Users/demo/.local/bin/herdr-core", "hc 0.1.23", "curl -fsSL https://releases.herdr.dev/core/install.sh | sh"),
  tool("claude", "Claude Code, started in each session", "/Users/demo/.local/share/claude/versions/2.1.332", "2.1.332 (Claude Code)", "Install Claude Code: https://claude.com/claude-code", { configurable: false }),
  tool("git", "Makes a worktree for each item", "/usr/bin/git", "git version 2.50.1 (Apple Git-155)", "xcode-select --install"),
  tool("python3", "Runs the bundled plugins and session hooks", "/usr/bin/python3", "Python 3.9.6", "xcode-select --install"),
  tool("gh", "Reads GitHub for the GitHub plugin", "/opt/homebrew/Cellar/gh/2.106.1/bin/gh", "gh version 2.106.1 (2026-12-03)", "brew install gh && gh auth login", { required: false }),
];

const secs = (minutes: number) => Math.floor(NOW / 1000) - minutes * 60;
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

type ManifestField = { key: string; label: string; type?: string; placeholder?: string; help?: string; presets?: { value: string; label: string }[]; customDefault?: string; options?: { value: string; label: string }[]; multiple?: boolean; default?: string; required?: boolean };
const fields = (config: ManifestField[]): ConfigField[] =>
  config.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type === "choices" ? "choices" : "text",
    placeholder: f.placeholder ?? "",
    help: f.help ?? "",
    presets: f.presets ?? [],
    customDefault: f.customDefault ?? null,
    options: f.options ?? [],
    multiple: f.multiple ?? false,
    default: f.default ?? null,
    required: f.required ?? true,
  }));

const docketDir = (name: string) => `${HOME}/dockets/${name}`;
/** `agents/`, as a new install gets it. */
const agentFiles = {
  [`${HOME}/agents/build/AGENTS.md`]: BUILD_AGENT,
  [`${HOME}/agents/build/settings.json`]: BUILD_SETTINGS,
};
const agent = (name: string, description: string, o: Partial<AgentInfo> = {}): AgentInfo => ({
  name,
  description,
  model: null,
  dir: `${HOME}/agents/${name}`,
  builtin: false,
  usedBy: [],
  error: null,
  ...o,
});
export const pluginInfo = (id: string, o: Partial<PluginInfo> = {}): PluginInfo => ({
  id,
  name: null,
  enabled: false,
  changed: false,
  env: [],
  config: [],
  intervalSeconds: null,
  manifestError: null,
  dir: id === "github" ? `${HOME}/.internal/plugins/${id}` : `${HOME}/source-plugins/${id}`,
  bundled: false,
  usedBy: [],
  ...o,
});
export const workspace = (name: string, o: Partial<Workspace> = {}): Workspace => ({
  name,
  folder: `/Users/demo/work/${name}`,
  agents: { build: "build" },
  dir: `${HOME}/workspaces/${name}`,
  worktrees: true,
  problem: null,
  openItems: [],
  ...o,
});
export const docket = (workspace: string, name: string, config: Record<string, string>, o: Partial<Docket> = {}): Docket => ({
  name,
  workspace,
  plugin: "github",
  config,
  paused: false,
  pluginReady: true,
  intervalSeconds: 300,
  status: { lastSync: null, lastError: null, lastReport: null },
  ...o,
});
export const itemDir = (slug: string) => `${HOME}/items/${slug}`;

function pr(
  docket: string,
  repo: string,
  n: number,
  title: string,
  extra: Partial<Item> & { author?: string; minutes?: number; kind?: "pr" | "issue" } = {},
): Item {
  const { author = "nikordaris", minutes = 60, kind = "pr", ...rest } = extra;
  const slug = `${docket}-${n.toString(16).padStart(12, "0")}`;
  return {
    slug,
    source: "github",
    id: `${repo}#${n}`,
    title,
    updatedAt: ago(minutes),
    tags: {
      author,
      kind,
      [kind]: String(n),
      repo,
      url: `https://github.com/${repo}/${kind === "pr" ? "pull" : "issues"}/${n}`,
    },
    userTags: {},
    payload: null,
    status: "triage",
    sourceState: "open",
    session: null,
    docket: { name: docket, cwd: `${docketDir(docket)}/items/${slug}`, dirs: [] },
    ...rest,
  };
}

/** The default demo: two dockets with items in every status, and dockets and workspaces in every state. */
export function defaultState(): State {
  const web = "web-app";
  const api = "api";
  const items: Item[] = [
    pr(web, "acme/web-app", 412, "Checkout: keep the cart when the session expires", {
      status: "in_progress",
      minutes: 12,
      session: "dk-3f9a1c2b7d10",
      userTags: { priority: "high" },
    }),
    pr(web, "acme/web-app", 409, "Dark mode for the settings pages", { minutes: 95, author: "jules" }),
    pr(web, "acme/web-app", 405, "Bump vite from 8.0.14 to 8.0.16", { minutes: 300, author: "dependabot" }),
    pr(web, "acme/web-app", 398, "Search results flicker when typing fast", { kind: "issue", status: "todo", minutes: 1440, author: "maria" }),
    pr(web, "acme/web-app", 377, "README: local setup is out of date", { kind: "issue", status: "todo", minutes: 2880 }),
    pr(web, "acme/web-app", 361, "Add an e2e test for password reset", { status: "done", minutes: 4320, sourceState: "closed" }),
    pr(api, "acme/api", 88, "Rate-limit the public search endpoint", { status: "in_progress", minutes: 40, author: "sam" }),
    pr(api, "acme/api", 86, "Orders: idempotency keys for POST /orders", { minutes: 180, userTags: { review: "me" } }),
    pr(api, "acme/api", 79, "Flaky test: webhook retries", { kind: "issue", status: "declined", minutes: 10080, sourceState: "closed" }),
  ];
  // The in-progress item has a worktree of its workspace's repo.
  const live = items[0];
  live.docket!.dirs = [`${HOME}/workspaces/web-app/worktrees/${live.slug}`];

  const docs: Record<string, DocTab[]> = {};
  for (const i of items) docs[i.slug] = [{ name: "item.md", content: docFor(i) }];
  docs[live.slug].push({
    name: "review.md",
    content: "# Review notes\n\n- Cart is restored from `localStorage` after re-login.\n- Missing: a test for the expired-token path.\n",
  });

  const files: Record<string, string> = {
    ["/Users/demo/work/web-app/README.md"]: "# web-app\n\nThe acme storefront.\n",
    ["/Users/demo/work/web-app/src/cart.ts"]: "export function restoreCart(id: string) {\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? \"[]\");\n}\n",
    [`${docketDir(web)}/docket.json`]:
      '{\n  "name": "web-app",\n  "workspace": "web-app",\n  "plugin": "github",\n  "config": { "repo": "acme/web-app", "query": "assignee:@me" }\n}\n',
    ...agentFiles,
    [`${HOME}/workspaces/web-app/AGENTS.md`]: "Follow the repo's CLAUDE.md. Its publishing rules win over Docket's.\n",
    [`${HOME}/workspaces/web-app/settings.json`]: '{\n  "permissions": {\n    "allow": ["Bash(npm test:*)"],\n    "ask": ["Bash(npm publish:*)"]\n  }\n}\n',
    [`${HOME}/workspaces/web-app/rules/tests.md`]: "Every fix comes with a test that failed before it.\n",
    [`${HOME}/workspaces/web-app/skills/on-work-accepted/SKILL.md`]: "---\nname: on-work-accepted\ndescription: Publish accepted work.\n---\nPublish as the repo's CONTRIBUTING.md says.\n",
    [`${live.docket!.dirs[0]}/src/cart.ts`]: "export function restoreCart(id: string) {\n  // Keep the cart across expired sessions.\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? \"[]\");\n}\n",
    [`${live.docket!.dirs[0]}/package.json`]: '{\n  "name": "web-app",\n  "private": true\n}\n',
  };
  for (const i of items) for (const d of docs[i.slug]) files[`${itemDir(i.slug)}/${d.name}`] = d.content;

  // Checkout is being built (its plan approved, its item doc with what was built so far and a
  // question from Claude); the rate-limit item is being planned (a plan draft and your comment on it).
  const planning = items[6];
  const rateLimitAuthors = RATE_LIMIT_PLAN.split("\n").map((l) => (l.startsWith("- **Use middleware") ? "you" : "claude") as "you" | "claude");
  const copy = (slug: string) => docs[slug]?.find((d) => d.name === "item.md")?.content ?? null;
  const flows: Record<string, Flow> = {
    [live.slug]: {
      started: true,
      doc: CHECKOUT_ARTIFACT,
      seen: CHECKOUT_ARTIFACT_SEEN,
      authors: [],
      plan: CHECKOUT_PLAN,
      planSeen: CHECKOUT_PLAN,
      planAuthors: [],
      threads: CHECKOUT_THREADS,
      brief: copy(live.slug),
      briefSubmitted: copy(live.slug),
      mode: "acceptEdits",
      accepted: false,
      docEdited: false,
    },
    [planning.slug]: {
      started: true,
      doc: null,
      seen: null,
      authors: [],
      plan: RATE_LIMIT_PLAN,
      // Claude added the API-key line since you looked; the middleware line is yours.
      planSeen: RATE_LIMIT_PLAN.replace(RATE_LIMIT_KEYS, ""),
      planAuthors: rateLimitAuthors,
      threads: [RATE_LIMIT_THREAD],
      brief: copy(planning.slug),
      briefSubmitted: copy(planning.slug),
      mode: null,
      accepted: false,
      docEdited: false,
    },
  };
  const v = (id: string, author: "you" | "claude", minutes: number, summary: string, text: string) => ({
    version: { id, author, at: Math.floor(NOW / 1000) - minutes * 60, summary },
    text,
  });
  const versions: Record<string, { version: Version; text: string }[]> = {
    [live.slug]: [
      v("c3a1f0e9b2d4c6a8e0f1a2b3c4d5e6f708192a3b", "claude", 4, "Recorded the cart restore and the expired-token notice", CHECKOUT_ARTIFACT),
      v("b2f0e9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a392", "claude", 38, "Started the build notes", CHECKOUT_ARTIFACT_SEEN),
    ],
    [`${live.slug}:plan.md`]: [v("a1e9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a39281", "claude", 70, "Wrote the plan", CHECKOUT_PLAN)],
    // The plan's versions: you added the middleware decision, then Claude the API-key limit.
    [`${planning.slug}:plan.md`]: [
      v("f6d5c4b3a2918071f6e5d4c3b2a1908f7e6d5c4b", "claude", 3, "Added per-key limits", RATE_LIMIT_PLAN),
      v("e5c4b3a2918070f6e5d4c3b2a1908f7e6d5c4b3a", "you", 12, "Edited the plan", RATE_LIMIT_PLAN.replace(RATE_LIMIT_KEYS, "")),
      v("d4b3a2918070f6e5d4c3b2a1908f7e6d5c4b3a29", "claude", 25, "Wrote the plan", RATE_LIMIT_PLAN.replace(RATE_LIMIT_KEYS, "").replace(/^- \*\*Use middleware.*\n/m, "")),
    ],
    [`${live.slug}:brief.md`]: [
      v("1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d", "you", 80, "Started the brief from the item", copy(live.slug) ?? ""),
    ],
  };
  const agents: AgentState[] = [
    { agent: `dk-${live.slug}`, slug: live.slug, status: "working" },
    { agent: `dk-${planning.slug}`, slug: planning.slug, status: "idle" },
    { agent: "dk-orchestrator", orchestrator: true, status: "idle" },
  ];
  // Checkout is being built on a branch that isn't pushed yet: quiet, shown on the item.
  const code: CodeView = { items: { [live.slug]: codeState("checkout-keep-cart", { upstream: undefined, uncommitted: 2, behindBase: 3 }) } };

  return {
    items,
    dockets: [
      docket("api", api, { repo: "acme/api", query: "is:pr" }, { status: { lastSync: secs(9), lastError: "gh: HTTP 502 from api.github.com (retrying in 5m)", lastReport: null } }),
      docket("web-app", web, { repo: "acme/web-app", query: "assignee:@me" }, { status: { lastSync: secs(4), lastError: null, lastReport: { added: 2, updated: 3, closed: 1 } } }),
      docket("web-app", "design-reviews", { repo: "acme/design-system", query: "is:pr review-requested:@me" }, { title: "Design reviews", paused: true, status: { lastSync: secs(26 * 60), lastError: null, lastReport: null } }),
    ],
    workspaces: [
      workspace("api"),
      workspace("design-system", {
        title: "Design system",
        worktrees: false,
        problem: "there is no folder /Users/demo/work/design-system",
      }),
      workspace("notes", { title: "Launch notes", folder: "/Users/demo/Documents/Launch", worktrees: false }),
      workspace("web-app", { agents: { build: "careful-build" } }),
    ],
    agentList: [
      agent("build", "Works on the item from start to finish: plans, builds and tests.", { builtin: true }),
      agent("careful-build", "Builds with tests first, and asks before every push.", { model: "opus" }),
      agent("reviewer", "Checks the work against each criterion."),
    ],
    plugins: [
      pluginInfo("github", { name: githubManifest.name, enabled: true, config: fields(githubManifest.config), intervalSeconds: 300, bundled: true }),
      pluginInfo("linear", { name: "Linear", changed: true, env: ["LINEAR_API_KEY"], intervalSeconds: 600 }),
    ],
    pluginFiles: {
      linear: [
        { name: "plugin.json", content: '{\n  "apiVersion": 1,\n  "id": "linear",\n  "name": "Linear",\n  "exec": "./plugin.py"\n}\n' },
        { name: "plugin.py", content: "#!/usr/bin/env python3\n# Lists Linear issues assigned to you.\n" },
      ],
    },
    docs,
    selections: {},
    files,
    ask: true,
    pickedFolder: "/Users/demo/work/mobile-app",
    tools: readyTools(),
    toolSettings: { tools: {}, extraPath: [] },
    trust: { path: HOME, state: "trusted", by: HOME },
    code,
    update: { state: "current" },
    flows,
    versions,
    agents,
  };
}

const CHECKOUT_PLAN = `# Plan: keep the cart when the session expires

## Approach
Save the cart per user on every change, and restore it after the user signs in again.

## Decisions
- **Store it in \`localStorage\`, keyed by user id.** No server change is needed, and the cart is small.
- **Restore in \`src/cart.ts\` → \`restoreCart()\`**, called from the sign-in callback.

## Files
- \`src/cart.ts\`: \`restoreCart\`, \`saveCart\`
- \`src/auth/callback.ts\`: call \`restoreCart\` after sign-in
`;

const CHECKOUT_ARTIFACT_SEEN = `# Checkout keeps the cart across expired sessions

## What was built
The cart is saved to \`localStorage\` under \`cart:<user id>\` on every change, and restored by the sign-in callback.

## Decisions
- **Restore in the sign-in callback, not on page load.** Page load runs before the user id is known.
`;

const CHECKOUT_ARTIFACT = `${CHECKOUT_ARTIFACT_SEEN}- **Drop carts older than 7 days.** An old cart can hold prices that changed.

## Changed from the plan
- Restoring merges with any items added while signed out, instead of replacing them.
`;

const CHECKOUT_QUESTION: Thread = {
  id: "t1",
  doc: "doc.md",
  quote: "Drop carts older than 7 days.",
  heading: "Decisions",
  by: "claude",
  kind: "question",
  pick: "7 days: long enough for a weekend, short enough that prices rarely change.",
  resolved: false,
  readonly: false,
  messages: [
    { id: "m1", author: "claude", body: "How long should a saved cart live? I've gone with 7 days and kept building.", at: NOW / 1000 - 5 * 60, state: "delivered" },
  ],
};

// Threads in every state: Claude's question, your unsent comment, an answered one you accepted, one
// whose passage was rewritten, and one on the plan, answered and accepted.
const CHECKOUT_THREADS: Thread[] = [
  CHECKOUT_QUESTION,
  {
    id: "t2",
    doc: "doc.md",
    quote: "merges with any items added while signed out",
    heading: "Changed from the plan",
    by: "you",
    kind: "comment",
    resolved: false,
    readonly: false,
    messages: [{ id: "m2", author: "you", body: "What happens to duplicates? Add the quantities?", at: NOW / 1000 - 60, state: "queued" }],
  },
  {
    id: "t3",
    doc: "doc.md",
    quote: "Page load runs before the user id is known.",
    heading: "Decisions",
    by: "you",
    kind: "comment",
    resolved: true,
    readonly: false,
    messages: [
      { id: "m3", author: "you", body: "Is that true on the mobile web build too?", at: NOW / 1000 - 30 * 60, state: "delivered" },
      { id: "m4", author: "claude", body: "Yes: both builds sign in through the same callback.", at: NOW / 1000 - 29 * 60, state: "delivered" },
    ],
  },
  {
    id: "t4",
    doc: "doc.md",
    quote: "The cart is saved on every keystroke.",
    heading: "What was built",
    by: "you",
    kind: "comment",
    resolved: false,
    readonly: false,
    messages: [
      { id: "m5", author: "you", body: "Every keystroke seems like a lot.", at: NOW / 1000 - 25 * 60, state: "delivered" },
      { id: "m6", author: "claude", body: "Agreed: it now saves on every change to the cart instead. I've rewritten that line.", at: NOW / 1000 - 24 * 60, state: "delivered" },
    ],
  },
  {
    id: "t5",
    doc: "plan.md",
    quote: "No server change is needed, and the cart is small.",
    heading: "Decisions",
    by: "you",
    kind: "comment",
    resolved: true,
    readonly: false,
    messages: [
      { id: "m7", author: "you", body: "Do we hit the localStorage quota with big carts?", at: NOW / 1000 - 50 * 60, state: "delivered" },
      { id: "m8", author: "claude", body: "No: a 50-item cart is about 6 KB, far under the 5 MB quota.", at: NOW / 1000 - 49 * 60, state: "delivered" },
    ],
  },
];

const RATE_LIMIT_KEYS = "- **An API key raises it to 600 a minute.** Partners call search from their servers.\n";

const RATE_LIMIT_PLAN = `# Plan: rate-limit the public search endpoint

## Existing work
- [acme/api#88](https://github.com/acme/api/pull/88) (this item), branch \`sam/search-rate-limit\` by @sam, updated 2 days
  ago: a fixed limit of 60 a minute in the search route itself. Changes requested; CI passing.
- **Pick up on \`sam/search-rate-limit\`**: keep its tests, and move the limit into middleware as below.

## Approach
A token bucket per client IP in front of \`GET /search\`, in the existing middleware chain.

## Decisions
- **Use middleware, not the route handler.** Every public route can reuse it later.
- **60 requests a minute, burst of 20.** Matches what the web app sends while typing.
${RATE_LIMIT_KEYS}
## Files
- \`src/middleware/rateLimit.ts\` (new)
- \`src/routes/search.ts\`: add the middleware
`;

const RATE_LIMIT_THREAD: Thread = {
  id: "t1",
  doc: "plan.md",
  quote: "60 requests a minute, burst of 20.",
  heading: "Decisions",
  by: "you",
  kind: "comment",
  resolved: false,
  readonly: false,
  messages: [
    { id: "m1", author: "you", body: "Partners call this from servers. Can they get a higher limit?", at: NOW / 1000 - 20 * 60, state: "delivered" },
    { id: "m2", author: "claude", body: "Yes: an API key raises it to 600 a minute. I've added that to the plan under Decisions.", at: NOW / 1000 - 18 * 60, state: "delivered" },
  ],
};

function docFor(i: Item): string {
  const t = i.tags;
  return `# ${i.title}

${i.id} by @${t.author} · [open on GitHub](${t.url})

## Description

${
  t.kind === "pr"
    ? "This change keeps the shopper's cart when their session token expires mid-checkout. The cart is saved per user and restored after they sign in again.\n\n- [x] Save the cart on every change\n- [x] Restore after re-login\n- [ ] Test the expired-token path"
    : "Steps to reproduce, expected and actual behaviour are in the thread. Reported by support twice this week."
}

## Checks

| Check | Result |
| --- | --- |
| build | ✅ passed |
| test | ✅ passed |
| e2e | ⏳ running |
`;
}

// ---- Mutators, for stories and transcript effects ----

export const findItem = (s: State, slug: string) => s.items.find((i) => i.slug === slug);

export function setStatus(s: State, slug: string, status: Status) {
  const i = findItem(s, slug);
  if (i) i.status = status;
}

export function addTags(s: State, slug: string, tags: Record<string, string>) {
  const i = findItem(s, slug);
  if (i) i.userTags = { ...i.userTags, ...tags };
}

/** The slug of the first item whose title contains `text`. */
export function slugOf(s: State, text: string): string {
  const i = s.items.find((x) => x.title.includes(text));
  if (!i) throw new Error(`no fixture item titled like "${text}"`);
  return i.slug;
}
