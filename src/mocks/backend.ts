/** A fake Docket backend for Storybook: Tauri's IPC is mocked (`@tauri-apps/api/mocks`) and every
 * command in `src/lib/api.ts` is answered from an in-memory `State`. The real React app runs
 * unchanged on top of it.
 *
 * `handlers` must cover every `api` method (it's typed against `api`), so adding a command without a
 * mock fails `tsc`. A command nobody mocks (a plugin call, say) throws and is recorded in
 * `window.__shots.errors`, which fails the screenshot run. */
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { api, type DocTab, type Docket, type Root } from "../lib/api";
import { HOME, defaultState, emptyFlow, findItem, itemDir, prInfo, skillFiles, type State } from "./fixtures";
import { removalOf } from "../lib/removeSource";
import { threadOpen, type AgentState, type Flow, type Mode, type Thread } from "../lib/api";
import { play, progress, termKey, welcome, shell, type Transcripts } from "./term";

const BUILD_DIFF_DEMO = [
  "diff --git a/src/api/compat.ts b/src/api/compat.ts",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/src/api/compat.ts",
  "@@ -0,0 +1,4 @@",
  "+/** Fails CI when a pull request breaks the API that installed apps use. */",
  "+export function breaking(base: string, head: string): string[] {",
  "+  return diffSchemas(base, head).filter((c) => c.criticality === \"BREAKING\");",
  "+}",
  "diff --git a/README.md b/README.md",
  "--- a/README.md",
  "+++ b/README.md",
  "@@ -3,3 +3,4 @@",
  " ## CI",
  " ",
  "-Every pull request runs the tests.",
  "+Every pull request runs the tests, and checks the API for breaking changes.",
  "+Label it `breaking-api` when that's intended.",
  "",
].join("\n");

type Api = typeof api;
// The invoke arguments are the command's named arguments; handlers read the ones they need.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Args = Record<string, any>;
type Out<K extends keyof Api> = Awaited<ReturnType<Api[K]>>;
type Handlers = { [K in keyof Api]: (a: Args, s: State, ctx: Ctx) => Out<K> | Promise<Out<K>> };

interface Ctx {
  transcripts: Transcripts;
  ptys: Set<number>;
  nextPty: { n: number };
}

const changed = (event: "items-changed" | "dockets-changed" | "sources-changed") => {
  void emit(event);
};

const item = (s: State, slug: string) => {
  const i = findItem(s, slug);
  if (!i) throw new Error(`no item ${slug}`);
  return i;
};
const docket = (s: State, name: string): Docket => {
  const d = s.dockets.find((x) => x.name === name);
  if (!d) throw new Error(`no docket ${name}`);
  return d;
};
const sourceOf = (s: State, docket: string, name: string) => {
  const x = s.sources.find((y) => y.docket === docket && y.name === name);
  if (!x) throw new Error(`no source ${docket}/${name}`);
  return x;
};

const flowOf = (s: State, slug: string): Flow => (s.flows[slug] ??= emptyFlow());
const threadOf = (s: State, slug: string, id: string): Thread => {
  const t = flowOf(s, slug).threads.find((x) => x.id === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
};
let nextId = 100;
const nowSecs = () => Math.floor(Date.now() / 1000);

/** Start (or keep) one of an item's sessions; the fake session is idle at once. */
function startSession(s: State, slug: string, mode: Mode) {
  const i = item(s, slug);
  i.session ??= `dk-${slug.slice(-12)}-${mode}`;
  if (i.status === "triage" || i.status === "todo") i.status = "in_progress";
  if (!s.agents.some((a) => a.slug === slug && a.mode === mode)) s.agents.push({ slug, mode, status: "working" });
  void emit("agent-status", structuredClone(s.agents) as AgentState[]);
  changed("items-changed");
  return { agent: `dk-${slug.slice(-12)}-${mode}`, cwd: i.docket?.cwd ?? itemDir(slug) };
}

export const handlers = {
  listItems: (_a, s) => structuredClone(s.items),
  readDocs: ({ slug }, s) => structuredClone(s.docs[slug] ?? []),
  itemRoots: ({ slug }, s) => {
    const i = item(s, slug);
    const roots: Root[] = [{ label: "Item", path: itemDir(slug) }];
    for (const d of i.docket?.dirs ?? []) roots.push({ label: d.split("/").slice(-3).join("/"), path: d });
    return roots;
  },
  docketRoots: ({ name }) => [{ label: "Docket", path: name ? `${HOME}/dockets/${name}` : HOME }],
  setUserTags: ({ slug, tags }, s) => {
    item(s, slug).userTags = tags;
    changed("items-changed");
  },
  setStatus: ({ slug, status }, s) => {
    item(s, slug).status = status;
    changed("items-changed");
  },
  saveSelection: ({ slug, selection }, s) => {
    s.selections[slug] = selection;
  },
  readSelection: ({ slug }, s) => s.selections[slug] ?? null,
  clearSelection: ({ slug }, s) => {
    s.selections[slug] = null;
  },
  openItem: ({ slug, mode }, s) => startSession(s, slug, mode ?? (flowOf(s, slug).stage === "build" ? "build" : "plan")),
  closeItem: ({ slug }, s) => {
    const i = item(s, slug);
    i.session = null;
    s.agents = s.agents.filter((a) => a.slug !== slug);
    void emit("agent-status", structuredClone(s.agents));
    if (i.docket) i.docket.dirs = [];
    changed("items-changed");
    return [];
  },
  sessionAlive: ({ slug, mode }, s) =>
    mode ? s.agents.some((a) => a.slug === slug && a.mode === mode && a.status !== "unknown") : !!findItem(s, slug)?.session,
  readFlow: ({ slug }, s) => structuredClone(flowOf(s, slug)),
  prDocs: ({ slug, pr }, s) => structuredClone(s.prDocs[`${slug}:${pr}`] ?? { description: null, diff: null, review: null }),
  // The fake worktree: the same small change for every item being built.
  buildChanges: ({ slug }, s) => {
    if (!findItem(s, slug)?.docket) throw new Error(`no item \`${slug}\``);
    return BUILD_DIFF_DEMO;
  },
  publish: ({ slug }, s) => {
    if (flowOf(s, slug).stage !== "build") throw new Error("Publish is for an item that's being built: press Implement first");
    startSession(s, slug, "build");
    // The fake build session opens the pull request (Closes the issue), and the item picks it up.
    setTimeout(() => {
      const i = item(s, slug);
      const repo = i.tags.repo ?? "acme/web-app";
      const p = prInfo(repo, 420, `docket/${slug.slice(-6)}`, { title: i.title, review: "pending", checks: "pending" });
      i.payload = { ...((i.payload as object | null) ?? {}), prs: [p] };
      s.prDocs[`${slug}:420`] = { description: `Closes ${repo}#${i.tags.issue ?? "1"}`, diff: "diff --git a/x.ts b/x.ts\n@@ -1 +1 @@\n-old\n+new\n", review: null };
      changed("items-changed");
    }, 400);
  },
  requestReview: ({ slug, pr }, s) => {
    const p = ((item(s, slug).payload as { prs?: { number: number; role: string }[] } | null)?.prs ?? []).find((x) => String(x.number) === pr);
    if (!p) throw new Error(`the item has no pull request \`${pr}\``);
    const mode: Mode = "review";
    startSession(s, slug, mode);
    // The fake session comments on a line and writes its summary a moment later.
    setTimeout(() => {
      const d = (s.prDocs[`${slug}:${pr}`] ??= { description: null, diff: null, review: null });
      d.review = `# Summary of #${pr}\n\n## What changed\n\nThe search box waits for typing to pause before it asks the server.\n\n## Why\n\nEvery keystroke started a request.\n\n## Review\n\nReady with small fixes: a slow answer can still overwrite a newer one.\n`;
      const quote = "    search(debounced).then(setResults);";
      if (d.diff?.includes(`+${quote}`))
        flowOf(s, slug).threads.push({
          id: `t${++nextId}`,
          doc: "changes.diff",
          pr,
          line: { path: "src/search/SearchBox.tsx", side: "new", line: 12 },
          quote,
          by: "claude",
          kind: "comment",
          resolved: false,
          readonly: false,
          messages: [{ id: `m${++nextId}`, author: "claude", body: "A slow answer can still land after a newer one and overwrite it. Ignore results for a stale query.", at: nowSecs(), state: "delivered" }],
        });
      changed("items-changed");
    }, 400);
    return mode;
  },
  buildPlan: ({ slug }, s) => {
    const f = flowOf(s, slug);
    if (f.stage === "read") f.stage = "plan";
    return startSession(s, slug, "plan");
  },
  implement: ({ slug, force }, s) => {
    const f = flowOf(s, slug);
    if (f.stage === "build") return null;
    const plan = f.threads.filter((t) => t.doc === "plan.md");
    const left = { openThreads: plan.filter(threadOpen).length, unsent: plan.flatMap((t) => t.messages).filter((m) => m.state === "queued").length };
    if ((left.openThreads || left.unsent) && !force) return left;
    for (const t of plan) {
      t.messages = t.messages.filter((m) => m.state !== "queued");
      if (!t.resolved) t.readonly = true;
    }
    f.threads = f.threads.filter((t) => t.messages.length);
    f.stage = "build";
    f.planLockedAt = nowSecs();
    startSession(s, slug, "build");
    return null;
  },
  saveDoc: ({ slug, text }, s) => {
    const f = flowOf(s, slug);
    f.plan = text;
    f.docs["plan.md"] = { seen: text, authors: f.docs["plan.md"]?.authors ?? [] };
    changed("items-changed");
  },
  markSeen: ({ slug, doc }, s) => {
    const f = flowOf(s, slug);
    const text = (doc === "plan.md" ? f.plan : f.artifact) ?? "";
    if (f.docs[doc as "plan.md"]?.seen === text) return;
    f.docs[doc as "plan.md"] = { seen: text, authors: f.docs[doc as "plan.md"]?.authors ?? [] };
  },
  addComment: ({ slug, comment }, s) => {
    const t: Thread = {
      id: `t${++nextId}`,
      doc: comment.doc,
      pr: comment.pr,
      line: comment.line,
      quote: comment.quote,
      heading: comment.heading ?? undefined,
      by: "you",
      kind: "comment",
      resolved: false,
      readonly: false,
      messages: [{ id: `m${++nextId}`, author: "you", body: comment.body, at: nowSecs(), state: "queued" }],
    };
    flowOf(s, slug).threads.push(t);
    changed("items-changed");
    return structuredClone(t);
  },
  replyComment: ({ slug, thread, body }, s) => {
    const t = threadOf(s, slug, thread);
    t.resolved = false;
    t.messages.push({ id: `m${++nextId}`, author: "you", body, at: nowSecs(), state: "queued" });
    changed("items-changed");
    return structuredClone(t);
  },
  resolveThread: ({ slug, thread }, s) => {
    const t = threadOf(s, slug, thread);
    // Accepting a pick you haven't answered tells the session to go with it.
    if (t.kind === "question" && !t.resolved && !t.messages.some((m) => m.author === "you"))
      t.messages.push({ id: `m${++nextId}`, author: "you", body: "Accepted: go with your pick.", at: Date.now(), state: "delivered" });
    t.resolved = true;
    changed("items-changed");
    return structuredClone(t);
  },
  discardComment: ({ slug, message }, s) => {
    const f = flowOf(s, slug);
    for (const t of f.threads) t.messages = t.messages.filter((m) => m.id !== message);
    f.threads = f.threads.filter((t) => t.messages.length);
    changed("items-changed");
  },
  discardUnsent: ({ slug, pr }, s) => {
    const f = flowOf(s, slug);
    const prDoc = (d: string) => d === "review.md" || d === "changes.diff";
    let n = 0;
    for (const t of f.threads) {
      if (pr ? !(prDoc(t.doc) && t.pr === pr) : prDoc(t.doc)) continue;
      const kept = t.messages.filter((m) => m.state !== "queued");
      n += t.messages.length - kept.length;
      t.messages = kept;
    }
    f.threads = f.threads.filter((t) => t.messages.length);
    changed("items-changed");
    return n;
  },
  restartSession: ({ slug, mode }, s) => {
    startSession(s, slug, mode);
  },
  submitReview: ({ slug, pr, action, body }, s) => {
    const p = ((item(s, slug).payload as { prs?: { number: number; role: string; url: string }[] } | null)?.prs ?? []).find((x) => String(x.number) === pr);
    if (!p) throw new Error(`the item has no pull request \`${pr}\``);
    const forAuthor = action === "send_to_agent" || action === "comment_on_pr";
    if ((p.role === "author") !== forAuthor) throw new Error(forAuthor ? "that's for the pull request's author" : "that's for reviewers; you wrote this pull request");
    const threads = flowOf(s, slug).threads.filter((t) => t.pr === pr && t.messages.some((m) => m.state === "queued"));
    if (!threads.length && !body && action !== "approve" && action !== "request_changes") throw new Error("nothing to submit: add a comment or a message");
    const sent = threads.flatMap((t) => t.messages.filter((m) => m.state === "queued"));
    for (const m of sent) m.state = "submitted";
    startSession(s, slug, action === "send_to_agent" ? "build" : "review");
    changed("items-changed");
    // The fake skill: posts the review, or answers each thread.
    setTimeout(() => {
      const posts = action !== "ask_agent" && action !== "send_to_agent";
      for (const t of threads) {
        if (posts) {
          t.posted = `${p.url}#pullrequestreview-1`;
          for (const m of t.messages) if (m.author === "you" && m.state !== "queued") m.state = "posted";
        } else {
          for (const m of t.messages) if (m.state === "submitted") m.state = "delivered";
          t.messages.push({ id: `m${++nextId}`, author: "claude", body: "Good catch: that's on purpose, the old call is cancelled first.", at: nowSecs(), state: "delivered" });
        }
      }
      changed("items-changed");
    }, 400);
    return sent.length;
  },
  submitComments: ({ slug }, s) => {
    let n = 0;
    for (const t of flowOf(s, slug).threads.filter((t) => !t.pr))
      for (const m of t.messages)
        if (m.state === "queued") {
          m.state = "submitted";
          n++;
        }
    changed("items-changed");
    return n;
  },
  agentStatuses: (_a, s) => structuredClone(s.agents),
  ptySpawn: ({ term, onData }, s, ctx) => {
    const id = ++ctx.nextPty.n;
    ctx.ptys.add(id);
    const key = termKey(term);
    const steps =
      ctx.transcripts[key] ??
      (term.kind === "agent" || term.kind === "chat" ? [welcome()] : [shell(term.kind === "home" ? "~/.docket" : "~")]);
    // `onData` is the Channel the app created; the mock hands it over as is.
    void play(key, steps, (out) => onData.onmessage(out), s, () => ctx.ptys.has(id));
    return id;
  },
  ptyWrite: () => undefined,
  ptyResize: () => undefined,
  ptyKill: ({ id }, _s, ctx) => {
    ctx.ptys.delete(id);
  },
  listPlugins: ({ kind }, s) => structuredClone(s.plugins[kind as "source" | "workspace"]),
  pluginFiles: ({ kind, id }, s) => structuredClone(s.pluginFiles[`${kind}:${id}`] ?? ([] as DocTab[])),
  enablePlugin: ({ kind, id }, s) => {
    const p = s.plugins[kind as "source" | "workspace"].find((x) => x.id === id);
    if (p) Object.assign(p, { enabled: true, changed: false });
    changed("sources-changed");
  },
  disablePlugin: ({ kind, id }, s) => {
    const p = s.plugins[kind as "source" | "workspace"].find((x) => x.id === id);
    if (p) p.enabled = false;
    changed("sources-changed");
  },
  listSources: (_a, s) => structuredClone(s.sources),
  createSource: ({ docket, name, plugin, config }, s) => {
    s.sources.push({
      docket,
      name,
      plugin,
      config,
      paused: false,
      pluginReady: true,
      intervalSeconds: 300,
      status: { lastSync: null, lastError: null, lastReport: null },
    });
    changed("sources-changed");
  },
  setSourcePaused: ({ docket, name, paused }, s) => {
    sourceOf(s, docket, name).paused = paused;
    changed("sources-changed");
  },
  deleteSource: ({ docket, name }, s) => {
    s.sources = s.sources.filter((x) => !(x.docket === docket && x.name === name));
    const { removed, kept } = removalOf(s.items, docket, name);
    s.items = s.items.filter((i) => {
      if (i.source !== name || i.docket?.name !== docket) return true;
      if (i.status === "triage" && !i.session && !i.docket?.dirs.length) return false;
      i.source = `${name} (removed)`;
      return true;
    });
    changed("sources-changed");
    changed("items-changed");
    return { removed, kept };
  },
  updateSourceConfig: ({ docket, name, config }, s) => {
    sourceOf(s, docket, name).config = config;
    changed("sources-changed");
  },
  updateWorkspaceConfig: ({ docket: d, name, config }, s) => {
    const p = docket(s, d).plugins.find((x) => x.name === name);
    if (p) p.config = config;
    changed("dockets-changed");
  },
  syncNow: ({ docket, name }, s) => {
    sourceOf(s, docket, name).status.lastError = null;
    changed("sources-changed");
  },
  listDockets: (_a, s) => structuredClone(s.dockets),
  createDocket: ({ name }, s) => {
    s.dockets.push({ name, plugins: [] });
    Object.assign(s.files, skillFiles(name));
    changed("dockets-changed");
  },
  deleteDocket: ({ name }, s) => {
    s.dockets = s.dockets.filter((d) => d.name !== name);
    s.items = s.items.filter((i) => i.docket?.name !== name);
    s.sources = s.sources.filter((x) => x.docket !== name);
    changed("dockets-changed");
    changed("items-changed");
  },
  addWorkspacePlugin: ({ docket: d, name, plugin, config }, s) => {
    docket(s, d).plugins.push({ name, plugin, config, status: "creating", error: null });
    changed("dockets-changed");
  },
  retryWorkspacePlugin: ({ docket: d, name }, s) => {
    const p = docket(s, d).plugins.find((x) => x.name === name);
    if (p) Object.assign(p, { status: "creating", error: null });
    changed("dockets-changed");
  },
  removeWorkspacePlugin: ({ docket: d, name }, s) => {
    const k = docket(s, d);
    k.plugins = k.plugins.filter((x) => x.name !== name);
    changed("dockets-changed");
  },
  openSettingsSession: () => "dk-settings",
  openDocketSession: ({ name }) => `dk-docket-${name}`,
  // Pending tools come back as found but not yet run.
  locateTools: (_a, s) =>
    s.tools.map((t) =>
      s.toolsPending?.includes(t.name) ? { ...structuredClone(t), version: null, problem: null, checked: false, checkedAt: null } : structuredClone(t),
    ),
  // `onResult` is the Channel the app created. Results are sent at once; pending ones never are.
  checkSetup: ({ onResult }, s) => {
    for (const t of s.tools) if (!s.toolsPending?.includes(t.name)) onResult.onmessage(structuredClone(t));
    return s.toolsPending?.length ? new Promise<void>(() => {}) : undefined;
  },
  getToolSettings: (_a, s) => structuredClone(s.toolSettings),
  saveToolSettings: ({ settings }, s) => {
    s.toolSettings = structuredClone(settings);
    for (const t of s.tools) t.configured = settings.tools[t.name] ?? null;
    return structuredClone(s.tools);
  },
} satisfies Handlers;

// ---- Tauri plugin commands the UI uses ----

const isUnder = (path: string, dir: string) => path.startsWith(dir.endsWith("/") ? dir : dir + "/");

function readDir(s: State, dir: string) {
  const names = new Map<string, boolean>();
  for (const p of Object.keys(s.files)) {
    if (!isUnder(p, dir)) continue;
    const rest = p.slice(dir.length + 1).split("/");
    names.set(rest[0], names.get(rest[0]) || rest.length > 1);
  }
  if (!names.size && !Object.keys(s.files).some((p) => isUnder(p, dir))) throw new Error(`No such file or directory: ${dir}`);
  return [...names].map(([name, isDirectory]) => ({ name, isDirectory, isFile: !isDirectory, isSymlink: false }));
}

function stat(s: State, path: string) {
  const isFile = path in s.files;
  const isDirectory = !isFile && Object.keys(s.files).some((p) => isUnder(p, path));
  if (!isFile && !isDirectory) throw new Error(`No such file or directory: ${path}`);
  return {
    isFile,
    isDirectory,
    isSymlink: false,
    size: isFile ? new TextEncoder().encode(s.files[path]).length : 0,
    mtime: null,
    atime: null,
    birthtime: null,
    readonly: false,
    fileAttributes: null,
    dev: null,
    ino: null,
    mode: null,
    nlink: null,
    uid: null,
    gid: null,
    rdev: null,
    blksize: null,
    blocks: null,
  };
}

const plugin: Record<string, (a: Args, s: State) => unknown> = {
  "plugin:fs|read_dir": ({ path }, s) => readDir(s, path),
  "plugin:fs|stat": ({ path }, s) => stat(s, path),
  "plugin:fs|lstat": ({ path }, s) => stat(s, path),
  "plugin:fs|exists": ({ path }, s) => path in s.files || Object.keys(s.files).some((p) => isUnder(p, path)),
  "plugin:fs|read_file": ({ path }, s) => {
    if (!(path in s.files)) throw new Error(`No such file or directory: ${path}`);
    return [...new TextEncoder().encode(s.files[path])];
  },
  // The mock drops the request headers that carry the path, so a save is accepted and forgotten.
  "plugin:fs|write_text_file": () => null,
  "plugin:fs|watch": () => 1,
  "plugin:fs|unwatch": () => null,
  "plugin:resources|close": () => null,
  "plugin:dialog|ask": (_a, s) => s.ask,
  "plugin:dialog|confirm": (_a, s) => s.ask,
  "plugin:dialog|message": () => null,
  "plugin:opener|open_url": () => null,
  "plugin:opener|open_path": () => null,
  "plugin:opener|reveal_item_in_dir": () => null,
};

// ---- Command names ----

let commandTable: Map<string, keyof Api> | null = null;

/** Which command each `api` method invokes, found by calling each one under a recording mock. */
function commands(): Map<string, keyof Api> {
  if (commandTable) return commandTable;
  const table = new Map<string, keyof Api>();
  let current: keyof Api | null = null;
  mockIPC((cmd) => {
    if (current && !cmd.startsWith("plugin:")) table.set(cmd, current);
    return null;
  });
  for (const k of Object.keys(api) as (keyof Api)[]) {
    current = k;
    // Arguments don't matter: only the command name is recorded.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (api[k] as (...a: any[]) => Promise<unknown>)("", "", "", {}, () => {}).catch(() => {});
  }
  current = null;
  clearMocks();
  commandTable = table;
  return table;
}

export interface BackendOptions {
  transcripts?: Transcripts;
}

/** Mock Tauri's IPC with `state`. Returns a function that removes the mock. */
export function installBackend(state: State = defaultState(), opts: BackendOptions = {}): () => void {
  const table = commands();
  const ctx: Ctx = { transcripts: opts.transcripts ?? {}, ptys: new Set(), nextPty: { n: 0 } };
  const errors = progress().errors;
  progress().expected = Object.keys(ctx.transcripts);
  mockIPC(
    (cmd, args) => {
      const a = (args ?? {}) as Args;
      const key = table.get(cmd);
      if (key) return (handlers[key] as (a: Args, s: State, c: Ctx) => unknown)(a, state, ctx);
      const p = plugin[cmd];
      if (p) return p(a, state);
      const msg = `unmocked command: ${cmd}`;
      errors.push(msg);
      console.error(`[mock backend] ${msg}`, args);
      throw new Error(msg);
    },
    { shouldMockEvents: true },
  );
  return () => {
    ctx.ptys.clear();
    clearMocks();
  };
}
