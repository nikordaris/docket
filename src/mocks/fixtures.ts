/** A fake Docket for Storybook: the state the mock backend (`backend.ts`) answers from. Stories
 * start from `defaultState()` and change what they need. Nothing here touches a real store. */
import type { PrDocs } from "../lib/api";
import type { AgentState, ConfigField, DocTab, Docket, Flow, Item, PluginInfo, PluginKind, SourceInfo, Status, Thread, ToolCheck, ToolSettings } from "../lib/api";
import type { Selection } from "../lib/selection";
import githubManifest from "../../source-plugins/github/plugin.json";
// The skills every docket starts with (the app's own defaults).
import PLAN_SKILL from "../../src-tauri/skills/on-plan-requested/SKILL.md?raw";
import BUILD_SKILL from "../../src-tauri/skills/on-build-requested/SKILL.md?raw";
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
  /** Each item's flow (stage, plan, Artifact, threads); items not listed are on the Item step. */
  flows: Record<string, Flow>;
  /** What each Claude session is doing. */
  agents: AgentState[];
  /** Each pull request's description, diff and review summary, by `<slug>:<number>`. */
  prDocs: Record<string, PrDocs>;
}

/** A flow at the start: nothing planned yet. */
export const emptyFlow = (): Flow => ({ stage: "read", planLockedAt: null, plan: null, artifact: null, docs: {}, threads: [] });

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
/** A docket's `.claude/skills/`, as a new docket gets them. */
export const skillFiles = (name: string) => ({
  [`${docketDir(name)}/.claude/skills/on-plan-requested/SKILL.md`]: PLAN_SKILL,
  [`${docketDir(name)}/.claude/skills/on-build-requested/SKILL.md`]: BUILD_SKILL,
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

/** One entry of an item's `payload.prs`, as the GitHub plugin lists it. */
export const prInfo = (repo: string, number: number, branch: string, o: Record<string, unknown> = {}) => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/${repo}/pull/${number}`,
  branch,
  base: "main",
  author: "nikordaris",
  role: "author",
  state: "open",
  review: "pending",
  checks: "passing",
  updatedAt: ago(30),
  ...o,
});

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
      payload: { prs: [prInfo("acme/web-app", 412, "keep-cart", { title: "Checkout: keep the cart when the session expires" })] },
    }),
    pr(web, "acme/web-app", 409, "Dark mode for the settings pages", {
      minutes: 95,
      author: "jules",
      payload: { prs: [prInfo("acme/web-app", 409, "dark-settings", { author: "jules", role: "reviewer", review: "approved", checks: "pending" })] },
    }),
    pr(web, "acme/web-app", 405, "Bump vite from 8.0.14 to 8.0.16", { minutes: 300, author: "dependabot" }),
    // An issue with a stack of three PRs (yours) and someone else's take on it.
    pr(web, "acme/web-app", 398, "Search results flicker when typing fast", {
      kind: "issue",
      status: "todo",
      minutes: 1440,
      author: "maria",
      tags: { author: "maria", kind: "issue", issue: "398", pr: "401", role: "author", repo: "acme/web-app", url: "https://github.com/acme/web-app/issues/398" },
      payload: {
        prs: [
          prInfo("acme/web-app", 401, "search/debounce", { title: "Search: debounce the input", review: "approved" }),
          prInfo("acme/web-app", 402, "search/cancel", { base: "search/debounce", title: "Search: cancel stale requests", checks: "failing" }),
          prInfo("acme/web-app", 403, "search/skeleton", { base: "search/cancel", title: "Search: keep results while loading", state: "draft", checks: "pending" }),
          prInfo("acme/web-app", 396, "fix-flicker", { title: "Fix search flicker", author: "lee", role: "reviewer", review: "changes_requested", checks: "passing", updatedAt: ago(2000) }),
        ],
      },
    }),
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
    ...skillFiles(web),
    ...skillFiles(api),
    [`${live.docket!.dirs[0]}/src/cart.ts`]: "export function restoreCart(id: string) {\n  // Keep the cart across expired sessions.\n  return JSON.parse(localStorage.getItem(`cart:${id}`) ?? \"[]\");\n}\n",
    [`${live.docket!.dirs[0]}/package.json`]: '{\n  "name": "web-app",\n  "private": true\n}\n',
  };
  for (const i of items) for (const d of docs[i.slug]) files[`${itemDir(i.slug)}/${d.name}`] = d.content;

  // Checkout is being built (plan locked, Artifact under way, a question from Claude); the rate-limit
  // item is being planned (a draft and your comment on it).
  const planning = items[6];
  const flows: Record<string, Flow> = {
    [live.slug]: {
      stage: "build",
      planLockedAt: NOW / 1000 - 40 * 60,
      plan: CHECKOUT_PLAN,
      artifact: CHECKOUT_ARTIFACT,
      docs: { "plan.md": { seen: CHECKOUT_PLAN, authors: [] }, "artifact.md": { seen: CHECKOUT_ARTIFACT_SEEN, authors: [] } },
      threads: CHECKOUT_THREADS,
    },
    [planning.slug]: {
      stage: "plan",
      planLockedAt: null,
      plan: RATE_LIMIT_PLAN,
      artifact: null,
      // Claude added the API-key line since you looked; the middleware line is yours.
      docs: {
        "plan.md": {
          seen: RATE_LIMIT_PLAN.replace(RATE_LIMIT_KEYS, ""),
          authors: RATE_LIMIT_PLAN.split("\n").map((l) => (l.startsWith("- **Use middleware") ? "you" : "claude")),
        },
      },
      threads: [RATE_LIMIT_THREAD],
    },
  };
  // The search stack: your comments on #401's summary and changes, one of them already posted.
  const search = items.find((i) => i.tags.issue === "398");
  if (search) flows[search.slug] = { ...emptyFlow(), threads: searchThreads() };
  const agents: AgentState[] = [
    { slug: live.slug, mode: "plan", status: "idle" },
    { slug: live.slug, mode: "build", status: "working" },
    { slug: planning.slug, mode: "plan", status: "idle" },
    { docket: web, status: "idle" },
  ];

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
    flows,
    agents,
    prDocs: demoPrDocs(items),
  };
}

const SEARCH_DIFF = `diff --git a/src/search/SearchBox.tsx b/src/search/SearchBox.tsx
index 3b1c2d0..8f9e7a1 100644
--- a/src/search/SearchBox.tsx
+++ b/src/search/SearchBox.tsx
@@ -1,14 +1,17 @@
 import { useState } from "react";
+import { useDebounced } from "../lib/useDebounced";
 import { search } from "./api";
 
 export function SearchBox() {
   const [query, setQuery] = useState("");
   const [results, setResults] = useState<string[]>([]);
+  const debounced = useDebounced(query, 250);
 
-  useEffect(() => {
-    search(query).then(setResults);
-  }, [query]);
+  useEffect(() => {
+    if (!debounced) return setResults([]);
+    search(debounced).then(setResults);
+  }, [debounced]);
 
   return (
     <div className="search">
       <input value={query} onChange={(e) => setQuery(e.target.value)} />
diff --git a/src/lib/useDebounced.ts b/src/lib/useDebounced.ts
new file mode 100644
index 0000000..a1b2c3d
--- /dev/null
+++ b/src/lib/useDebounced.ts
@@ -0,0 +1,9 @@
+import { useEffect, useState } from "react";
+
+/** The value, once it has stopped changing for ms. */
+export function useDebounced<T>(value: T, ms: number): T {
+  const [v, setV] = useState(value);
+  useEffect(() => {
+    const t = setTimeout(() => setV(value), ms);
+    return () => clearTimeout(t);
+  }, [value, ms]);
+  return v;
+}
`;

/** Each demo pull request's description and diff, and a review summary for some. */
function demoPrDocs(items: Item[]): Record<string, PrDocs> {
  const out: Record<string, PrDocs> = {};
  for (const i of items) {
    for (const p of ((i.payload as { prs?: { number: number; title: string; branch: string; base: string; author: string }[] } | null)?.prs ?? [])) {
      out[`${i.slug}:${p.number}`] = {
        description: `# ${p.title}\n\n${i.tags.repo}#${p.number} by @${p.author} · \`${p.branch}\` → \`${p.base}\`\n\n## Description\n\nCloses #${i.tags.issue ?? p.number}.\n`,
        diff: SEARCH_DIFF,
        review: null,
      };
    }
  }
  const debounce = items.find((i) => i.tags.issue === "398");
  if (debounce)
    out[`${debounce.slug}:401`].review = `# Search: debounce the input

## What changed
The search box now waits until typing pauses for 250 ms before it calls the server, through a new \`useDebounced\` hook. An empty query clears the results without a request.

## Why
Every keystroke started a request, and late answers overwrote newer ones: the flicker in #398.

## Risks
- Answers can still arrive out of order after a pause; #402 cancels stale requests.
- No test covers the empty-query path.

## Questions
- Is 250 ms right for slow typists?
`;
  return out;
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
  doc: "artifact.md",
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
// whose passage was rewritten, and a plan thread left open at the lock (read-only now).
const CHECKOUT_THREADS: Thread[] = [
  CHECKOUT_QUESTION,
  {
    id: "t2",
    doc: "artifact.md",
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
    doc: "artifact.md",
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
    doc: "artifact.md",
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
    resolved: false,
    readonly: true,
    messages: [{ id: "m7", author: "you", body: "Do we hit the localStorage quota with big carts?", at: NOW / 1000 - 50 * 60, state: "delivered" }],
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

function searchThreads(): Thread[] {
  const at = NOW / 1000 - 10 * 60;
  const thread = (id: string, o: Partial<Thread>, body: string, state: Thread["messages"][number]["state"]): Thread => ({
    id,
    doc: "changes.diff",
    pr: "401",
    quote: "",
    by: "you",
    kind: "comment",
    resolved: false,
    readonly: false,
    messages: [{ id: `${id}m`, author: "you", body, at, state }],
    ...o,
  });
  return [
    thread(
      "s1",
      { line: { path: "src/search/SearchBox.tsx", side: "new", line: 8 }, quote: "  const debounced = useDebounced(query, 250);" },
      "250 ms feels slow on a fast connection. Could the wait be a prop?",
      "queued",
    ),
    thread(
      "s2",
      { line: { path: "src/search/SearchBox.tsx", side: "new", line: 11 }, quote: "    if (!debounced) return setResults([]);", posted: "https://github.com/acme/web-app/pull/401#pullrequestreview-1" },
      "Nice: no request for an empty box.",
      "posted",
    ),
    thread(
      "s4",
      { pr: "396", line: { path: "src/search/SearchBox.tsx", side: "new", line: 12 }, quote: "    search(debounced).then(setResults);" },
      "A slow answer can still land after a newer one. Cancel the old request?",
      "queued",
    ),
    thread(
      "s3",
      { doc: "review.md", quote: "An empty query clears the results without a request.", heading: "What changed" },
      "Does it also drop a request that's already in flight?",
      "queued",
    ),
  ];
}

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
