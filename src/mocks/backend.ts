/** A fake Docket backend for Storybook: Tauri's IPC is mocked (`@tauri-apps/api/mocks`) and every
 * command in `src/lib/api.ts` is answered from an in-memory `State`. The real React app runs
 * unchanged on top of it.
 *
 * `handlers` must cover every `api` method (it's typed against `api`), so adding a command without a
 * mock fails `tsc`. A command nobody mocks (a plugin call, say) throws and is recorded in
 * `window.__shots.errors`, which fails the screenshot run.
 *
 * Tauri's IPC mock is installed once and stays for the page's life; each story only swaps the
 * handler behind it. Don't call `clearMocks` in a story's cleanup: Storybook runs the cleanup before
 * it unmounts the old story, so the unmounting tree (unlisten, channels, transcript timers) would
 * hit a deleted `transformCallback` and throw, leaving the preview stuck. */
import { mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { api, type DocTab, type PluginKind, type Root } from "../lib/api";
import { HOME, defaultState, emptyFlow, findItem, itemDir, pluginInfo, workspace, type State } from "./fixtures";
import { docketTitle, titleOf } from "../lib/names";
import { removalOf } from "../lib/removeSource";
import { progressOf } from "../lib/flow";
import { BRIEF_DOC, ITEM_DOC, PLAN_DOC, type AgentState, type Flow, type Thread, type Version } from "../lib/api";
import { play, progress, termKey, welcome, shell, type Transcripts } from "./term";

type Api = typeof api;
// The invoke arguments are the command's named arguments; handlers read the ones they need.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Args = Record<string, any>;
type Out<K extends keyof Api> = Awaited<ReturnType<Api[K]>>;
type Handlers = { [K in keyof Api]: (a: Args, s: State, ctx: Ctx) => Out<K> | Promise<Out<K>> };

interface Ctx {
  transcripts: Transcripts;
  grids: Record<string, { cols: number; rows: number }>;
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
const workspaceOf = (s: State, name: string) => {
  const w = s.workspaces.find((x) => x.name === name);
  if (!w) throw new Error(`no workspace ${name}`);
  return w;
};
/** The workspaces that run an agent, as `workspace::using_agent`. */
const agentUses = (s: State, name: string) => s.workspaces.filter((w) => Object.values(w.agents).includes(name)).map(titleOf);
/** What's made from a plugin, as `plugin::used_by`. */
const pluginUses = (s: State, kind: PluginKind, id: string) =>
  kind === "source"
    ? s.sources.filter((x) => x.plugin === id).map((x) => `source ${docketTitle(s.dockets, x.docket)}/${titleOf(x)}`)
    : s.workspaces.filter((w) => w.plugin === id).map((w) => `workspace ${titleOf(w)}`);
/** A new name's id and title, as `names.rs`: refused when `others` has one called that. */
const named = (typed: string, others: { name: string; title?: string }[]) => {
  if (others.some((o) => titleOf(o).toLowerCase() === typed.toLowerCase())) throw new Error(`\`${typed}\` already exists`);
  const base = typed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[-0-9]+|-+$/g, "").slice(0, 28) || "unnamed";
  let name = base;
  for (let n = 2; others.some((o) => o.name === name); n++) name = `${base}-${n}`;
  return { name, title: typed === name ? undefined : typed };
};
const rename = <T extends { name: string; title?: string }>(it: T, typed: string, all: T[]) => {
  const { title } = named(typed, all.filter((o) => o !== it));
  it.title = typed === it.name ? undefined : (title ?? typed);
};
/** What uses a workspace, as `workspace::used_by`. */
const usesOf = (s: State, name: string) => s.sources.filter((x) => x.workspace === name).map((x) => `source ${docketTitle(s.dockets, x.docket)}/${titleOf(x)}`);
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

/** Start (or keep) the item's session; the fake session is working at once. */
function startSession(s: State, slug: string) {
  const i = item(s, slug);
  i.session ??= `dk-${slug.slice(-12)}`;
  if (i.status === "triage" || i.status === "todo") i.status = "in_progress";
  if (!s.agents.some((a) => a.slug === slug && !a.task)) s.agents.push({ agent: `dk-${slug}`, slug, status: "working" });
  void emit("agent-status", structuredClone(s.agents) as AgentState[]);
  changed("items-changed");
  return { agent: `dk-${slug.slice(-12)}`, cwd: i.docket?.cwd ?? itemDir(slug) };
}

/** Record the doc's new text as a version, as Docket does for every change. */
function addVersion(s: State, slug: string, text: string, author: Version["author"], summary: string) {
  const f = flowOf(s, slug);
  if (f.doc === text) return;
  f.doc = text;
  f.authors = text.split("\n").map(() => author);
  const id = (++nextId).toString(16).padStart(40, "0");
  (s.versions[slug] ??= []).unshift({ version: { id, author, at: nowSecs(), summary }, text });
}

/** Where a doc's versions are kept: the item doc under the slug (as the fixtures have it), the brief
 * and the plan under `<slug>:<doc>`. */
const versionsKey = (slug: string, doc?: string) => (!doc || doc === ITEM_DOC ? slug : `${slug}:${doc}`);

/** Record a version of the brief or the plan, as Docket does. No change, no version. */
function addDocVersion(s: State, slug: string, doc: string, text: string, author: Version["author"], summary: string) {
  const list = (s.versions[versionsKey(slug, doc)] ??= []);
  if (list[0]?.text === text) return;
  list.unshift({ version: { id: (++nextId).toString(16).padStart(40, "0"), author, at: nowSecs(), summary }, text });
}

/** As `itemdoc::check_writable`: the brief is read-only once there's a plan. */
function briefOpen(f: Flow) {
  if (f.plan !== null || f.mode !== null) throw new Error("the plan was made from this brief, so it's read-only now. Start over to change it");
}

/** End the item's session, as `session::close_item`. */
function closeSession(s: State, slug: string): string[] {
  const i = item(s, slug);
  i.session = null;
  s.agents = s.agents.filter((a) => a.slug !== slug);
  void emit("agent-status", structuredClone(s.agents));
  if (i.docket) i.docket.dirs = [];
  // The item's flow stays where it was, as in `session::close_item`.
  changed("items-changed");
  return [];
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
  openItem: ({ slug }, s) => startSession(s, slug),
  closeItem: ({ slug }, s) => {
    if (!s.endPending) return closeSession(s, slug);
    s.agents = s.agents.filter((a) => a.slug !== slug);
    void emit("agent-status", structuredClone(s.agents));
    return new Promise<string[]>(() => {});
  },
  startOver: ({ slug }, s) => {
    const left = closeSession(s, slug);
    if (flowOf(s, slug).doc !== null)
      (s.versions[slug] ??= []).unshift({
        version: { id: (++nextId).toString(16).padStart(40, "0"), author: "you", at: nowSecs(), summary: "Started the item over" },
        text: "",
      });
    s.flows[slug] = emptyFlow();
    // Notes go; the source's copy stays.
    s.docs[slug] = (s.docs[slug] ?? []).filter((d) => d.name === "item.md");
    changed("items-changed");
    return left;
  },
  sessionAlive: ({ slug }, s) => s.agents.some((a) => a.slug === slug && a.status !== "unknown") || !!findItem(s, slug)?.session,
  readFlow: ({ slug }, s) => {
    // Like Docket, the brief starts as the source's copy of the item.
    const f = flowOf(s, slug);
    f.brief ??= (s.docs[slug] ?? []).find((d) => d.name === "item.md")?.content || `# ${item(s, slug).title}\n`;
    return structuredClone(f);
  },
  itemProgress: (_a, s) => Object.fromEntries(s.items.map((i) => [i.slug, progressOf(flowOf(s, i.slug))])),
  submitPlan: ({ slug, approval }, s) => {
    const f = flowOf(s, slug);
    if (f.plan === null) throw new Error("there's no plan to approve yet");
    if (f.mode !== null) throw new Error("you already approved the plan");
    f.mode = approval === "manual-edits" ? "default" : "acceptEdits";
    changed("items-changed");
    return approval === "clear-accept-edits";
  },
  keepPlanning: (args, s) => {
    const n = handlers.submitComments(args, s) as number;
    if (n === 0) throw new Error("comment on the plan first, to say what to change");
    return n;
  },
  acceptWork: ({ slug }, s) => {
    const f = flowOf(s, slug);
    if (f.doc === null) throw new Error("there's nothing built to accept yet");
    f.accepted = true;
    changed("items-changed");
  },
  keepBuilding: (args, s) => {
    const f = flowOf(s, args.slug as string);
    const n = handlers.submitComments(args, s) as number;
    if (n === 0 && !f.docEdited) throw new Error("comment on the doc or edit it first, to say what to change");
    f.docEdited = false;
    changed("items-changed");
    return n;
  },
  saveBrief: ({ slug, text }, s) => {
    briefOpen(flowOf(s, slug));
    flowOf(s, slug).brief = text;
    addDocVersion(s, slug, BRIEF_DOC, text, "you", "Edited the brief");
    changed("items-changed");
  },
  submitBrief: ({ slug, text }, s) => {
    if (!text.trim()) throw new Error("the brief is empty: say what you want done");
    const f = flowOf(s, slug);
    briefOpen(f);
    f.brief = text;
    f.briefSubmitted = text;
    addDocVersion(s, slug, BRIEF_DOC, text, "you", "Edited the brief");
    f.started = true;
    changed("items-changed");
    return startSession(s, slug);
  },
  startItem: ({ slug }, s) => {
    flowOf(s, slug).started = true;
    return startSession(s, slug);
  },
  saveDoc: ({ slug, text, doc }, s) => {
    if (doc === PLAN_DOC) {
      const f = flowOf(s, slug);
      if (f.mode !== null) throw new Error("you approved this plan, so it's read-only now");
      f.plan = f.planSeen = text;
      addDocVersion(s, slug, PLAN_DOC, text, "you", "Edited the plan");
    } else {
      addVersion(s, slug, text, "you", "Edited the doc");
      flowOf(s, slug).seen = text;
    }
    changed("items-changed");
  },
  markSeen: ({ slug, doc }, s) => {
    const f = flowOf(s, slug);
    if (doc === PLAN_DOC) f.planSeen = f.plan;
    else f.seen = f.doc;
  },
  docHistory: ({ slug, doc }, s) => structuredClone((s.versions[versionsKey(slug, doc)] ?? []).map((v) => v.version)),
  docVersion: ({ slug, id, doc }, s) => {
    const v = (s.versions[versionsKey(slug, doc)] ?? []).find((x) => x.version.id === id);
    if (!v) throw new Error(`no version \`${id}\``);
    return v.text;
  },
  restoreDoc: ({ slug, id, doc }, s) => {
    const v = (s.versions[versionsKey(slug, doc)] ?? []).find((x) => x.version.id === id);
    if (!v) throw new Error(`no version \`${id}\``);
    const f = flowOf(s, slug);
    if (doc === BRIEF_DOC) {
      f.brief = v.text;
      addDocVersion(s, slug, BRIEF_DOC, v.text, "you", "Edited the brief");
    } else if (doc === PLAN_DOC) {
      f.plan = f.planSeen = v.text;
      addDocVersion(s, slug, PLAN_DOC, v.text, "you", `Restored version ${id.slice(0, 7)}`);
    } else {
      addVersion(s, slug, v.text, "you", `Restored version ${id.slice(0, 7)}`);
      f.seen = v.text;
    }
    changed("items-changed");
  },
  addComment: ({ slug, comment }, s) => {
    const t: Thread = {
      id: `t${++nextId}`,
      doc: comment.doc ?? ITEM_DOC,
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
  submitComments: ({ slug }, s) => {
    let n = 0;
    for (const t of flowOf(s, slug).threads)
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
  observeStart: ({ term, cols, rows, onEvent }, s, ctx) => {
    const id = ++ctx.nextPty.n;
    ctx.ptys.add(id);
    const key = termKey(term);
    // The session's own grid, which follows whoever drives it; by default the panel's.
    onEvent.onmessage({ type: "size", ...(ctx.grids[key] ?? { cols, rows }) });
    void play(key, ctx.transcripts[key] ?? [welcome()], (data) => onEvent.onmessage({ type: "data", data }), s, () => ctx.ptys.has(id));
    return id;
  },
  observeStop: ({ id }, _s, ctx) => {
    ctx.ptys.delete(id);
  },
  ptyWrite: () => undefined,
  ptyResize: () => undefined,
  ptyKill: ({ id }, _s, ctx) => {
    ctx.ptys.delete(id);
  },
  listPlugins: ({ kind }, s) => structuredClone(s.plugins[kind as PluginKind].map((p) => ({ ...p, usedBy: pluginUses(s, kind as PluginKind, p.id) }))),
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
  createPlugin: ({ kind, id }, s) => {
    const list = s.plugins[kind as PluginKind];
    if (list.some((p) => p.id === id)) throw new Error(`plugin \`${id}\` already exists`);
    const p = pluginInfo(kind as PluginKind, id, { name: id });
    list.push(p);
    Object.assign(s.files, { [`${p.dir}/plugin.json`]: `{ "id": "${id}" }\n`, [`${p.dir}/plugin.py`]: "#!/usr/bin/env python3\n" });
    changed("sources-changed");
  },
  removePlugin: ({ kind, id }, s) => {
    const uses = pluginUses(s, kind as PluginKind, id);
    if (uses.length) throw new Error(`plugin \`${id}\` is in use by ${uses.join(", ")}`);
    s.plugins[kind as PluginKind] = s.plugins[kind as PluginKind].filter((p) => p.id !== id);
    changed("sources-changed");
  },
  listSources: (_a, s) => structuredClone(s.sources.map((x) => ({ ...x, docketTitle: s.dockets.find((d) => d.name === x.docket)?.title, workspaceTitle: s.workspaces.find((w) => w.name === x.workspace)?.title }))),
  createSource: ({ docket, title, plugin, config, workspace }, s) => {
    const id = named(title, s.sources.filter((x) => x.docket === docket));
    s.sources.push({
      docket,
      ...id,
      plugin,
      config,
      workspace: workspace ?? null,
      paused: false,
      pluginReady: true,
      intervalSeconds: 300,
      status: { lastSync: null, lastError: null, lastReport: null },
    });
    changed("sources-changed");
    return id.name;
  },
  renameSource: ({ docket, name, title }, s) => {
    rename(sourceOf(s, docket, name), title, s.sources.filter((x) => x.docket === docket));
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
  setSourceWorkspace: ({ docket, name, workspace }, s) => {
    sourceOf(s, docket, name).workspace = workspace;
    changed("sources-changed");
  },
  syncNow: ({ docket, name }, s) => {
    sourceOf(s, docket, name).status.lastError = null;
    changed("sources-changed");
  },
  listDockets: (_a, s) => structuredClone(s.dockets),
  createDocket: ({ title }, s) => {
    const id = named(title, s.dockets);
    s.dockets.push(id);
    changed("dockets-changed");
    return id.name;
  },
  renameDocket: ({ name, title }, s) => {
    const d = s.dockets.find((x) => x.name === name);
    if (!d) throw new Error(`no docket ${name}`);
    rename(d, title, s.dockets);
    changed("dockets-changed");
  },
  deleteDocket: ({ name }, s) => {
    s.dockets = s.dockets.filter((d) => d.name !== name);
    s.items = s.items.filter((i) => i.docket?.name !== name);
    s.sources = s.sources.filter((x) => x.docket !== name);
    changed("dockets-changed");
    changed("items-changed");
  },
  listWorkspaces: (_a, s) => structuredClone(s.workspaces.map((w) => ({ ...w, usedBy: usesOf(s, w.name) }))),
  createWorkspace: ({ title, plugin, config }, s) => {
    const id = named(title, s.workspaces);
    s.workspaces.push(workspace(id.name, plugin, config, { ...id, status: "creating" }));
    changed("dockets-changed");
    return id.name;
  },
  renameWorkspace: ({ name, title }, s) => {
    rename(workspaceOf(s, name), title, s.workspaces);
    changed("dockets-changed");
  },
  retryWorkspace: ({ name }, s) => {
    Object.assign(workspaceOf(s, name), { status: "creating", error: null });
    changed("dockets-changed");
  },
  updateWorkspaceConfig: ({ name, config }, s) => {
    workspaceOf(s, name).config = config;
    changed("dockets-changed");
  },
  setWorkspaceAgents: ({ name, agents }, s) => {
    Object.assign(workspaceOf(s, name).agents, agents);
    changed("dockets-changed");
  },
  listAgents: (_a, s) => structuredClone(s.agentList.map((a) => ({ ...a, usedBy: agentUses(s, a.name) }))),
  createAgent: ({ name, from }, s) => {
    if (s.agentList.some((a) => a.name === name)) throw new Error(`agent \`${name}\` already exists`);
    s.agentList.push({ ...s.agentList.find((a) => a.name === from)!, name, dir: `${HOME}/agents/${name}`, builtin: false });
    for (const f of ["AGENTS.md", "settings.json"]) s.files[`${HOME}/agents/${name}/${f}`] = s.files[`${HOME}/agents/${from}/${f}`] ?? "";
    changed("dockets-changed");
  },
  removeAgent: ({ name }, s) => {
    const uses = agentUses(s, name);
    if (uses.length) throw new Error(`agent \`${name}\` is in use by workspace ${uses.join(", ")}`);
    s.agentList = s.agentList.filter((a) => a.name !== name);
    changed("dockets-changed");
  },
  configFile: ({ owner, name, path }, s) => {
    const p = `${HOME}/${owner}s/${name}/${path}`;
    s.files[p] ??= path === "settings.json" ? "{}\n" : "";
    return p;
  },
  removeWorkspace: ({ name }, s) => {
    const uses = usesOf(s, name);
    if (uses.length) throw new Error(`${name} is in use: ${uses.join(", ")}`);
    s.workspaces = s.workspaces.filter((w) => w.name !== name);
    changed("dockets-changed");
  },
  openOrchestrator: () => "dk-orchestrator",
  setFocus: () => {},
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
  updateStatus: (_a, s) => structuredClone(s.update),
  // The build never finishes: the real one ends by restarting the app.
  installUpdate: (_a, s) => {
    if (s.update.state !== "available" && s.update.state !== "failed") return;
    s.update = { state: "updating", commit: s.update.commit, step: "Building the app" };
    void emit("update-status", structuredClone(s.update));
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
  // plugin-dialog v2's `ask` and `confirm` are `message` with buttons, answered with the label of
  // the button pressed: OK when the story's `ask` says yes.
  "plugin:dialog|message": (a, s) => {
    const b = (a as { buttons?: unknown }).buttons;
    if (b && typeof b === "object" && "OkCancelCustom" in b) return (b as { OkCancelCustom: [string, string] }).OkCancelCustom[s.ask ? 0 : 1];
    if (b === "YesNo") return s.ask ? "Yes" : "No";
    if (b === "OkCancel") return s.ask ? "Ok" : "Cancel";
    return "Ok";
  },
  "plugin:opener|open_url": () => null,
  "plugin:opener|open_path": () => null,
  "plugin:opener|reveal_item_in_dir": () => null,
};

// ---- Command names ----

let commandTable: Map<string, keyof Api> | null = null;

type Handler = (cmd: string, args: unknown) => unknown;
/** The handler the installed IPC mock forwards to: the current story's backend. */
let active: Handler | null = null;

/** Install Tauri's IPC mock once (again if something has cleared it), forwarding to `active`. */
function ensureMocked() {
  const internals = (window as { __TAURI_INTERNALS__?: { transformCallback?: unknown } }).__TAURI_INTERNALS__;
  if (typeof internals?.transformCallback === "function") return;
  mockIPC((cmd, args) => (active ? active(cmd, args) : null), { shouldMockEvents: true });
}

/** Which command each `api` method invokes, found by calling each one under a recording mock. */
function commands(): Map<string, keyof Api> {
  if (commandTable) return commandTable;
  const table = new Map<string, keyof Api>();
  let current: keyof Api | null = null;
  ensureMocked();
  const previous = active;
  active = (cmd) => {
    if (current && !cmd.startsWith("plugin:")) table.set(cmd, current);
    return null;
  };
  for (const k of Object.keys(api) as (keyof Api)[]) {
    current = k;
    // Arguments don't matter: only the command name is recorded.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (api[k] as (...a: any[]) => Promise<unknown>)("", "", "", {}, () => {}).catch(() => {});
  }
  current = null;
  active = previous;
  commandTable = table;
  return table;
}

export interface BackendOptions {
  transcripts?: Transcripts;
  /** A watched session's grid by terminal key, when it isn't the panel's size. */
  grids?: Record<string, { cols: number; rows: number }>;
}

/** Answer Tauri's IPC from `state`. Returns a cleanup that stops the fake ptys; the handler stays
 * until the next `installBackend`, so the old story can still unmount cleanly. */
export function installBackend(state: State = defaultState(), opts: BackendOptions = {}): () => void {
  const table = commands();
  const ctx: Ctx = { transcripts: opts.transcripts ?? {}, grids: opts.grids ?? {}, ptys: new Set(), nextPty: { n: 0 } };
  const errors = progress().errors;
  progress().expected = Object.keys(ctx.transcripts);
  ensureMocked();
  active = (cmd, args) => {
    const a = (args ?? {}) as Args;
    const key = table.get(cmd);
    if (key) return (handlers[key] as (a: Args, s: State, c: Ctx) => unknown)(a, state, ctx);
    const p = plugin[cmd];
    if (p) return p(a, state);
    const msg = `unmocked command: ${cmd}`;
    errors.push(msg);
    console.error(`[mock backend] ${msg}`, args);
    throw new Error(msg);
  };
  return () => {
    ctx.ptys.clear();
  };
}
