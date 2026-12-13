/** A fake Docket for Storybook: the state the mock backend (`backend.ts`) answers from. Stories
 * start from `defaultState()` and change what they need. Nothing here touches a real store. */
import type { ConfigField, DocTab, Docket, Item, PluginInfo, PluginKind, SourceInfo, Status, ToolCheck, ToolSettings } from "../lib/api";
import type { Selection } from "../lib/selection";
import githubManifest from "../../source-plugins/github/plugin.json";
import gitManifest from "../../workspace-plugins/git/plugin.json";

/** Where the fake store lives; only used to build paths. */
export const HOME = "/Users/demo/.docket";
/** Stories render at this time, so "2h ago" stays the same in every screenshot. */
export const NOW = Date.parse("2026-12-10T17:00:00Z");

export interface State {
  items: Item[];
  dockets: Docket[];
  sources: SourceInfo[];
  plugins: Record<PluginKind, PluginInfo[]>;
  pluginFiles: Record<string, DocTab[]>;
  docs: Record<string, DocTab[]>;
  selections: Record<string, Selection | null>;
  /** A virtual file system: file path → contents. Folders are implied by the paths. */
  files: Record<string, string>;
  /** What `plugin:dialog|ask` answers (the native confirm dialog). */
  ask: boolean;
  /** What Settings → Tools shows (the app runs each tool to find this). */
  tools: ToolCheck[];
  toolSettings: ToolSettings;
  /** Tools whose check never finishes, to show a row still checking. */
  toolsPending?: string[];
}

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
  tool("herdr", "Runs the Claude sessions, so they outlive the app", "/opt/homebrew/Cellar/herdr/0.9.5/bin/herdr", "herdr 0.9.5", "brew install herdr"),
  tool("claude", "Claude Code, started in each session", "/Users/demo/.local/share/claude/versions/2.1.332", "2.1.332 (Claude Code)", "Install Claude Code: https://claude.com/claude-code", { configurable: false }),
  tool("git", "Clones and worktrees for the Git repository plugin", "/usr/bin/git", "git version 2.50.1 (Apple Git-155)", "xcode-select --install"),
  tool("python3", "Runs the bundled plugins and session hooks", "/usr/bin/python3", "Python 3.9.6", "xcode-select --install"),
  tool("gh", "Reads GitHub for the GitHub plugin", "/opt/homebrew/Cellar/gh/2.106.1/bin/gh", "gh version 2.106.1 (2026-12-03)", "brew install gh && gh auth login", { required: false }),
];

const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

type ManifestField = { key: string; label: string; type?: string; placeholder?: string; options?: { value: string; label: string }[]; multiple?: boolean; default?: string; required?: boolean };
const fields = (config: ManifestField[]): ConfigField[] =>
  config.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type === "choices" ? "choices" : "text",
    placeholder: f.placeholder ?? "",
    options: f.options ?? [],
    multiple: f.multiple ?? false,
    default: f.default ?? null,
    required: f.required ?? true,
  }));

const docketDir = (name: string) => `${HOME}/dockets/${name}`;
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
    source: docket,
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

/** The default demo: two dockets with items in every status, sources and workspaces in every state. */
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
  // The in-progress item has a worktree prepared by the docket's git workspace.
  const live = items[0];
  live.docket!.dirs = [`${docketDir(web)}/web-app/worktrees/${live.slug}`];

  const docs: Record<string, DocTab[]> = {};
  for (const i of items) docs[i.slug] = [{ name: "doc.md", content: docFor(i) }];
  docs[live.slug].push({
    name: "review.md",
    content: "# Review notes\n\n- Cart is restored from `localStorage` after re-login.\n- Missing: a test for the expired-token path.\n",
  });

  const files: Record<string, string> = {
    [`${docketDir(web)}/CLAUDE.md`]: "# web-app docket\n\nPRs and issues for acme/web-app. Use the worktree for each item.\n",
    [`${docketDir(web)}/web-app/README.md`]: "# web-app\n\nThe acme storefront.\n",
    [`${docketDir(web)}/web-app/src/cart.ts`]: "export function restoreCart(id: string) {\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? \"[]\");\n}\n",
    [`${docketDir(api)}/CLAUDE.md`]: "# api docket\n",
    [`${live.docket!.dirs[0]}/src/cart.ts`]: "export function restoreCart(id: string) {\n  // Keep the cart across expired sessions.\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? \"[]\");\n}\n",
    [`${live.docket!.dirs[0]}/package.json`]: '{\n  "name": "web-app",\n  "private": true\n}\n',
  };
  for (const i of items) for (const d of docs[i.slug]) files[`${itemDir(i.slug)}/${d.name}`] = d.content;

  return {
    items,
    dockets: [
      { name: api, plugins: [{ name: "api", plugin: "git", config: { repo: "acme/api" }, status: "creating", error: null }] },
      {
        name: web,
        plugins: [
          { name: "web-app", plugin: "git", config: { repo: "acme/web-app" }, status: "ready", error: null },
          {
            name: "design-system",
            plugin: "git",
            config: { repo: "acme/design-system" },
            status: "error",
            error: "git clone failed: Repository not found (acme/design-system)",
          },
        ],
      },
    ],
    sources: [
      source(web, "web-app", { repo: "acme/web-app", events: "pr-all,issue-assigned" }, { lastSync: NOW - 4 * 60_000, report: { added: 2, updated: 3, closed: 1 } }),
      source(web, "design-reviews", { repo: "acme/design-system", events: "pr-review" }, { paused: true, lastSync: NOW - 26 * 3600_000 }),
      source(api, "api", { repo: "acme/api", events: "pr-all" }, { lastSync: NOW - 9 * 60_000, error: "gh: HTTP 502 from api.github.com (retrying in 5m)" }),
    ],
    plugins: {
      source: [
        { id: "github", name: githubManifest.name, enabled: true, changed: false, env: [], config: fields(githubManifest.config), intervalSeconds: 300, manifestError: null },
        { id: "linear", name: "Linear", enabled: false, changed: true, env: ["LINEAR_API_KEY"], config: [], intervalSeconds: 600, manifestError: null },
      ],
      workspace: [{ id: "git", name: gitManifest.name, enabled: true, changed: false, env: [], config: fields(gitManifest.config), intervalSeconds: null, manifestError: null }],
    },
    pluginFiles: {
      "source:linear": [
        { name: "plugin.json", content: '{\n  "apiVersion": 1,\n  "id": "linear",\n  "name": "Linear",\n  "exec": "./plugin.py"\n}\n' },
        { name: "plugin.py", content: "#!/usr/bin/env python3\n# Lists Linear issues assigned to you.\n" },
      ],
    },
    docs,
    selections: {},
    files,
    ask: true,
    tools: readyTools(),
    toolSettings: { tools: {}, extraPath: [] },
  };
}

function source(
  docket: string,
  name: string,
  config: Record<string, string>,
  o: { paused?: boolean; lastSync?: number; error?: string; report?: { added: number; updated: number; closed: number } } = {},
): SourceInfo {
  return {
    docket,
    name,
    plugin: "github",
    config,
    paused: o.paused ?? false,
    pluginReady: true,
    intervalSeconds: 300,
    status: { lastSync: o.lastSync ?? null, lastError: o.error ?? null, lastReport: o.report ?? null },
  };
}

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
