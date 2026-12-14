import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, type AgentState, type DocTab, type Docket, type Flow, type Item, type Mode, type Page, type Step } from "./lib/api";
import { firstStep, modeOf, shownStep } from "./lib/flow";
import { itemPrs, selectedPr } from "./lib/prs";
import type { Selection } from "./lib/selection";
import { ALL_DOCKETS, NO_DOCKET, Queue } from "./Queue";
import { DocView, Viewer, type FixedTab } from "./Viewer";
import { ItemTab } from "./ItemTab";
import { Term } from "./Term";
import { SourcePage } from "./Sources";
import { WorkspacePage } from "./Workspaces";
import { ChatIcon, FilterIcon, FolderIcon, PanelLeftIcon, TerminalIcon } from "./Icons";
import { DocketPage, NewDocketPage } from "./Dockets";
import { SettingsChat, SettingsPage, useAgentSession, useSettingsSession } from "./Settings";
import { SetupBanner } from "./Setup";
import { AllDocketsPage } from "./Home";
import { Splitter } from "./Splitter";
import { remember, shellFor, type Shell } from "./lib/shells";
import { ask } from "./lib/ask";
import { docketVisible } from "./lib/files";
import { back as histBack, canBack, canForward, current as currentNav, forward as histForward, replace as histReplace, start, visit, type History, type Nav } from "./lib/history";
import "./App.css";

/** A docket's own Claude session in the Claude panel. Keyed by the docket, so switching dockets starts
 * (or reattaches to) the other docket's session. */
function DocketChat({ name }: { name: string }) {
  const start = useCallback(() => api.openDocketSession(name), [name]);
  const s = useAgentSession(true, start);
  return <SettingsChat session={s.session} onRetry={s.open} onExit={s.ended} where={`docket ${name}`} />;
}

const NO_CHATS: Record<Mode, Chat> = { plan: { state: "none" }, build: { state: "none" }, review: { state: "none" } };
const MODES: Mode[] = ["plan", "build", "review"];
const errorChats = (msg: string): Record<Mode, Chat> => ({ plan: { state: "error", msg }, build: { state: "error", msg }, review: { state: "error", msg } });
const SESSION_NAME: Record<Mode, string> = { plan: "planning", build: "build", review: "review" };
const SESSION_ABOUT: Record<Mode, string> = {
  plan: "The planning session researches and writes the plan; it changes no code.",
  build: "The build session builds the locked plan and writes the Artifact. It also changes your pull requests when you send it your review comments.",
  review: "The review session reviews pull requests, yours too: it comments on the changes, writes a summary, and answers your comments. It changes no code; Send to Claude on your own pull request goes to the build session.",
};

type Chat = { state: "none" } | { state: "opening" } | { state: "live"; n: number } | { state: "ended" } | { state: "error"; msg: string };

function useEvent(name: string, fn: () => void) {
  useEffect(() => {
    let t: number | undefined;
    const un = listen(name, () => {
      clearTimeout(t);
      t = window.setTimeout(fn, 150);
    });
    return () => {
      clearTimeout(t);
      un.then((u) => u());
    };
  }, [name, fn]);
}

/** An on/off preference kept in localStorage. */
/** A footer toggle: an icon, its name as the tooltip and label, pressed while its panel shows. */
function IconToggle({ name, on, onClick, icon, disabled }: { name: string; on: boolean; onClick: () => void; icon: ReactNode; disabled?: boolean }) {
  return (
    <button className={`icon-toggle ${on ? "on" : ""}`} onClick={onClick} disabled={disabled} title={name} aria-label={name} aria-pressed={on}>
      {icon}
    </button>
  );
}

function useStoredFlag(key: string, initial: boolean): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    const v = localStorage.getItem(key);
    return v === null ? initial : v === "1";
  });
  const toggle = () =>
    setOn((was) => {
      localStorage.setItem(key, was ? "0" : "1");
      return !was;
    });
  return [on, toggle];
}

/** JSON from localStorage, or `fallback`. */
function loadJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

/** A docket context's key: `docket:<name>`, or `docket:` for every docket (`ALL_DOCKETS`). */
const docketCtxKey = (d: string) => `docket:${d}`;

/** What a docket context's tab shows, as a page: `overview` (and the docket's files) is its page. */
function tabPage(tab: string, docket: string | null): Page {
  if (tab === "settings") return { kind: "settings" };
  if (tab === "new-docket") return { kind: "new-docket" };
  if (tab.startsWith("source:") && docket) return { kind: "source", docket, name: tab.slice(7) || null };
  if (tab.startsWith("workspace:") && docket) return { kind: "workspace", docket, name: tab.slice(10) };
  return { kind: "home" };
}

/** The tab for a page in a docket context. */
function pageTab(p: Page): string {
  if (p.kind === "settings") return "settings";
  if (p.kind === "new-docket") return "new-docket";
  if (p.kind === "source") return `source:${p.name ?? ""}`;
  if (p.kind === "workspace") return `workspace:${p.name}`;
  return "overview";
}

function docketTabLabel(id: string): string {
  if (id === "settings") return "Settings";
  if (id === "new-docket") return "New docket";
  if (id.startsWith("source:")) return id.length > 7 ? `Source · ${id.slice(7)}` : "New source";
  if (id.startsWith("workspace:")) return `Workspace · ${id.slice(10)}`;
  return id;
}

/** Panel sizes in px; the middle column takes what's left. */
type Sizes = { queue: number; files: number; chat: number; shell: number };
const DEFAULT_SIZES: Sizes = { queue: 300, files: 240, chat: 520, shell: 220 };
function loadSizes(): Sizes {
  try {
    return { ...DEFAULT_SIZES, ...JSON.parse(localStorage.getItem("docket.layout") ?? "{}") };
  } catch {
    return DEFAULT_SIZES;
  }
}

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  const [tabs, setTabs] = useState<DocTab[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  /** The open item's flow: its stage, plan, Artifact and threads. */
  const [flow, setFlow] = useState<Flow | null>(null);
  /** What each Claude session is doing (items' and dockets'). */
  const [agentStates, setAgentStates] = useState<AgentState[]>([]);
  /** The step each item's tab is on (kept across restarts). */
  const [steps, setSteps] = useState<Record<string, Step>>(() => loadJson("docket.steps", {}));
  /** The PR picked for each item with several (kept across restarts). */
  const [prSel, setPrSel] = useState<Record<string, number>>(() => loadJson("docket.prs", {}));
  const pickPr = (slug: string, pr: number) => setPrSel((all) => ({ ...all, [slug]: pr }));
  /** The item's planning and build sessions in the chat panel. */
  const [chats, setChats] = useState<Record<Mode, Chat>>(NO_CHATS);
  const setChat = (mode: Mode, c: Chat) => setChats((all) => ({ ...all, [mode]: c }));
  /** Panes shown for this item so far: they stay mounted (hidden) so switching steps keeps them. */
  const [mounted, setMounted] = useState<Set<Mode | "item">>(new Set());
  /** Every docket; null until the first load. */
  const [docketList, setDockets] = useState<Docket[] | null>(null);
  const dockets = docketList ?? [];
  /** The current docket (kept across restarts): a name, or old items in none. */
  const [docketPick, setDocketPick] = useState(() => localStorage.getItem("docket.docket") ?? ALL_DOCKETS);
  const pickDocket = (d: string) => {
    localStorage.setItem("docket.docket", d);
    setDocketPick(d);
  };
  const hasNone = items.some((i) => !i.docket);
  // None picked, or a deleted one, falls back to the first docket once dockets have loaded, and to
  // `ALL_DOCKETS` when there are none. Until they load, the pick stands.
  const firstDocket = [...dockets].sort((a, b) => a.name.localeCompare(b.name))[0]?.name ?? ALL_DOCKETS;
  const docket =
    docketPick === NO_DOCKET && hasNone
      ? NO_DOCKET
      : !docketList
        ? docketPick === NO_DOCKET
          ? ALL_DOCKETS
          : docketPick
        : !dockets.length
          ? ALL_DOCKETS
          : dockets.some((d) => d.name === docketPick)
            ? docketPick
            : firstDocket;
  const docketName = docket === ALL_DOCKETS || docket === NO_DOCKET ? null : docket;

  /** Open tabs per docket context besides Overview: `source:<name>` (`source:` is a new one),
   * `workspace:<name>`, `settings`, `new-docket`. File tabs are the Viewer's. */
  const [docketTabs, setDocketTabs] = useState<Record<string, string[]>>(() => loadJson("docket.docketTabs", {}));
  /** The last tab shown in each context, `docket:<name>` or `item:<slug>`. */
  const [activeBy, setActiveBy] = useState<Record<string, string>>(() => loadJson("docket.active", {}));
  /** Where you've been, across contexts and tabs; where you are is its current entry. */
  const [hist, setHist] = useState<History>(() => {
    const ctx = docketCtxKey(localStorage.getItem("docket.docket") ?? ALL_DOCKETS);
    return start({ ctx, tab: loadJson<Record<string, string>>("docket.active", {})[ctx] ?? "overview" });
  });
  useEffect(() => localStorage.setItem("docket.docketTabs", JSON.stringify(docketTabs)), [docketTabs]);
  useEffect(() => localStorage.setItem("docket.active", JSON.stringify(activeBy)), [activeBy]);
  useEffect(() => localStorage.setItem("docket.steps", JSON.stringify(steps)), [steps]);
  useEffect(() => localStorage.setItem("docket.prs", JSON.stringify(prSel)), [prSel]);
  const nav = currentNav(hist);
  const inItem = nav.ctx.startsWith("item:");
  /** The tabs of the docket context shown, and what the main panel shows. Sources, Settings and
   * the new-docket form are tabs in a docket context. */
  const ctxKey = docketCtxKey(docket);
  const openTabs = docketTabs[ctxKey] ?? [];
  const page: Page = inItem ? { kind: "item" } : tabPage(nav.tab, docketName);
  const settings = useSettingsSession(page.kind === "settings");
  /** The docket whose Claude session the panel shows: a docket's context, except its Settings tab. */
  const sessionDocket = !inItem && page.kind !== "settings" ? docketName : null;
  const [queueOpen, toggleQueue] = useStoredFlag("docket.queue", true);
  const [filtersOpen, toggleFilters] = useStoredFlag("docket.filters", true);
  // Items have their own Claude panel flag, collapsed by default: you read and steer the docs there.
  const [pageChatOpen, togglePageChat] = useStoredFlag("docket.chat", true);
  const [itemChatOpen, toggleItemChat] = useStoredFlag("docket.itemChat", false);
  const chatOpen = inItem ? itemChatOpen : pageChatOpen;
  const toggleChat = inItem ? toggleItemChat : togglePageChat;
  const [shellOpen, toggleShell] = useStoredFlag("docket.shell", true);
  /** Shells started so far, most recently shown first; hidden ones keep running. */
  const [shells, setShells] = useState<Shell[]>([]);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const resize = (k: keyof Sizes) => (px: number) => setSizes((s) => ({ ...s, [k]: px }));
  const saveSizes = () => setSizes((s) => (localStorage.setItem("docket.layout", JSON.stringify(s)), s));

  /** Show `n`'s context and tab. */
  const enter = (n: Nav) => {
    if (n.ctx.startsWith("item:")) setSlug(n.ctx.slice(5));
    if (n.ctx.startsWith("docket:")) {
      pickDocket(n.ctx.slice(7));
      if (n.tab !== "overview" && !n.tab.startsWith("/")) {
        setDocketTabs((all) => {
          const t = all[n.ctx] ?? [];
          return t.includes(n.tab) ? all : { ...all, [n.ctx]: [...t, n.tab] };
        });
      }
    }
    setActiveBy((a) => (a[n.ctx] === n.tab ? a : { ...a, [n.ctx]: n.tab }));
  };
  /** Go somewhere new (a history step), or stand in for where you are (`replace`). */
  const go = (n: Nav, replace = false) => {
    enter(n);
    setHist((h) => (replace ? histReplace(h, n) : visit(h, n)));
  };
  const step = (move: (h: History) => History) => {
    const h = move(hist);
    if (h === hist) return;
    enter(currentNav(h));
    setHist(h);
  };
  const goBack = () => step(histBack);
  const goForward = () => step(histForward);
  const openItemCtx = (s: string) => go({ ctx: `item:${s}`, tab: activeBy[`item:${s}`] ?? "item" });
  /** Make a docket current and show its context, on the tab it was last on. */
  const openDocket = (d: string) => {
    const ctx = docketCtxKey(d);
    go({ ctx, tab: activeBy[ctx] ?? "overview" });
  };
  /** Open a page as a tab: a source or workspace in its docket's context, anything else in the current one. */
  const setPage = (p: Page) => {
    if (p.kind === "item") return slug ? openItemCtx(slug) : undefined;
    const ctx = p.kind === "source" || p.kind === "workspace" ? docketCtxKey(p.docket) : ctxKey;
    go({ ctx, tab: pageTab(p) });
  };
  const closeDocketTab = (id: string, ctx = ctxKey) => {
    setDocketTabs((all) => ({ ...all, [ctx]: (all[ctx] ?? []).filter((x) => x !== id) }));
    if (!inItem && nav.ctx === ctx && nav.tab === id) go({ ctx, tab: "overview" });
  };
  /** From a source page: once a new one is made, its page replaces the "new" tab. */
  const openFromPage = (p: Page) => {
    if (p.kind === "source" && p.name && nav.tab === "source:") closeDocketTab("source:", docketCtxKey(p.docket));
    setPage(p);
  };
  // A docket context that resolved to another docket (none picked, or a deleted one) stands for
  // the one shown, so its tabs and history line up.
  useEffect(() => {
    if (!inItem && nav.ctx !== ctxKey) go({ ctx: ctxKey, tab: activeBy[ctxKey] ?? "overview" }, true);
  });
  // ⌘[ and ⌘] (Ctrl on other systems) step back and forward.
  const keys = { goBack, goForward };
  const keysRef = useRef(keys);
  keysRef.current = keys;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key === "[") keysRef.current.goBack();
      else if (e.key === "]") keysRef.current.goForward();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const item = items.find((i) => i.slug === slug) ?? null;
  const [showFiles, toggleFiles] = useStoredFlag("docket.files", false);
  /** The docket context's file tree root, once fetched: the docket's folder, or the Docket folder. */
  const docketRoot = useRef<string | null>(null);

  const loadItems = useCallback(() => {
    api.listItems().then(setItems);
  }, []);
  const loadItem = useCallback(() => {
    if (!slug) return;
    api.readDocs(slug).then(setTabs);
    api.readSelection(slug).then(setSelection);
    api.readFlow(slug).then(setFlow);
  }, [slug]);

  useEffect(loadItems, [loadItems]);
  // The last item's docs would stand in for this one's until they load (and its tab would look gone).
  useEffect(() => {
    setTabs([]);
    setFlow(null);
  }, [slug]);
  // Sessions' states: the last known now, then each change.
  useEffect(() => {
    api.agentStatuses().then((a) => setAgentStates(a ?? []));
    const un = listen<AgentState[]>("agent-status", (e) => setAgentStates(e.payload));
    return () => void un.then((u) => u());
  }, []);
  useEffect(loadItem, [loadItem]);
  useEvent("items-changed", loadItems);
  useEvent("items-changed", loadItem);

  const loadDockets = useCallback(() => {
    api.listDockets().then(setDockets);
  }, []);
  useEffect(loadDockets, [loadDockets]);
  useEvent("dockets-changed", loadDockets);

  // Attach to the item's sessions that are running when switching items; never start one unasked.
  useEffect(() => {
    setChats(NO_CHATS);
    setMounted(new Set());
    if (!slug) return;
    let live = true;
    for (const mode of MODES) {
      api.sessionAlive(slug, mode).then((alive) => live && alive && setChat(mode, { state: "live", n: Date.now() }));
    }
    return () => {
      live = false;
    };
  }, [slug]);

  // A session that starts without the panel (Build plan, Implement) shows up in Herdr's status first.
  useEffect(() => {
    if (!slug) return;
    for (const mode of MODES) {
      if (chats[mode].state === "none" && agentStates.some((a) => a.slug === slug && a.mode === mode && a.status !== "unknown")) {
        setChat(mode, { state: "live", n: Date.now() });
      }
    }
  }, [slug, agentStates, chats]);

  const openSession = (mode: Mode) => {
    if (!slug) return;
    setChat(mode, { state: "opening" });
    api
      .openItem(slug, mode)
      .then(() => setChat(mode, { state: "live", n: Date.now() }))
      .catch((e) => setChat(mode, { state: "error", msg: String(e) }));
  };

  // Restart a stuck session: Claude starts again with fresh settings, hooks and skills, resuming its
  // conversation. For when it won't take a prompt (an old hook blocks it, a skill is missing).
  const restartSession = async (mode: Mode) => {
    if (!slug) return;
    const working = agentStates.some((a) => a.slug === slug && a.mode === mode && a.status === "working");
    if (working && !(await ask("Claude is working in this session. Restart it anyway? Its current turn stops; the conversation is kept.", "Restart"))) return;
    setChat(mode, { state: "opening" });
    api
      .restartSession(slug, mode)
      .then(() => setChat(mode, { state: "live", n: Date.now() }))
      .catch((e) => setChat(mode, { state: "error", msg: String(e) }));
  };

  // End the session and release what the docket's workspaces prepared; the item stays in its docket.
  const endSession = async () => {
    if (!item) return;
    const b = item.docket;
    const msg =
      "End this item's Claude sessions (planning and build)?\n\n" +
      (b?.dirs.length
        ? `This deletes the item's working folders:\n${b.dirs.join("\n")}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`
        : "") +
      (b ? `The item stays in docket ${b.name} with its notes. Starting a session again prepares it fresh.` : "Its notes are kept.");
    if (!(await ask(msg, b?.dirs.length ? "End and delete" : "End session"))) return;
    const slug = item.slug;
    try {
      const problems = await api.closeItem(slug);
      if (problems.length && b) {
        // The folders stay on record, so End session can retry once the problem is fixed.
        const force = await ask(
          `Claude has stopped, but the item's working folders couldn't be deleted:\n\n${problems.join("\n")}\n\n` +
            "You can fix this (e.g. enable the plugin in Settings) and End session again.\n\n" +
            "Or end anyway and leave the folders on disk?",
          "End anyway",
        );
        if (force) {
          const left = await api.closeItem(slug, true);
          setChats(left.length ? errorChats(`Ended. These were left on disk: ${b.dirs.join(", ")}`) : NO_CHATS);
        } else {
          setChats(errorChats(`Cleanup failed: ${problems.join("; ")}`));
        }
      } else {
        setChats(NO_CHATS);
      }
    } catch (e) {
      setChats(errorChats(String(e)));
    }
    loadItems();
  };

  const onSelect = (s: Selection) => {
    if (!slug) return;
    api.saveSelection(slug, s).then(() => setSelection(s));
  };

  const chatHead = (title: string, extra?: ReactNode) => (
    <div className="chat-head">
      <span className="chat-title">{title}</span>
      {extra}
      <button className="link hide-chat" onClick={toggleChat} title="Hide the Claude panel" aria-label="Hide the Claude panel">
        «
      </button>
    </div>
  );

  // The chat panel follows the item's step: the docket's session on the item, the planning session on
  // the plan, the build session on the Artifact.
  const itemPr = item ? selectedPr(item, itemPrs(item), prSel[item.slug]) : null;
  const stepOf = (it: Item) => steps[it.slug] ?? firstStep(flow?.stage ?? "read", !!itemPr);
  const chatStep: Step | null = item ? shownStep(flow, stepOf(item), !!itemPr) : null;
  const stepMode = chatStep ? modeOf(chatStep, itemPr?.role) : null;
  // Panes are kept per session (and the docket's, on the item step), not per step.
  const paneKey: Mode | "item" | null = chatStep ? (stepMode ?? "item") : null;
  if (paneKey && chatOpen && !mounted.has(paneKey)) setMounted(new Set(mounted).add(paneKey));
  const anyLive = MODES.some((m) => chats[m].state === "live" || chats[m].state === "opening");

  const sessionPane = (it: Item, mode: Mode) => {
    const c = chats[mode];
    const name = SESSION_NAME[mode];
    const alive = agentStates.some((a) => a.slug === it.slug && a.mode === mode);
    return c.state === "live" ? (
      <Term key={`chat-${it.slug}-${mode}-${c.n}`} spec={{ kind: "chat", slug: it.slug, mode }} onExit={() => setChat(mode, { state: "ended" })} />
    ) : (
      <div className="chat-empty">
        {c.state === "opening" && <p>Starting the {name} session…</p>}
        {c.state === "error" && <p className="error">{c.msg}</p>}
        {c.state === "ended" && <p>The chat detached or the {name} session ended.</p>}
        {c.state === "none" && (
          <p>{SESSION_ABOUT[mode]}</p>
        )}
        {c.state !== "opening" && (
          <div className="start-row">
            <button className="primary" onClick={() => openSession(mode)}>
              {c.state === "ended" || alive ? `Reopen ${name} session` : `Start ${name} session`}
            </button>
          </div>
        )}
        {it.docket ? (
          <p className="hint">
            Runs in docket <strong>{it.docket.name}</strong> · <code>{it.docket.cwd}</code>
            {it.docket.dirs.length === 0 && " · its workspaces prepare what it needs (e.g. a worktree) when the session starts"}
            {it.docket.dirs.length > 0 && (
              <>
                {" "}
                with access to{" "}
                {it.docket.dirs.map((d, i) => (
                  <span key={d}>
                    {i ? ", " : ""}
                    <code>{d}</code>
                  </span>
                ))}
              </>
            )}
          </p>
        ) : (
          <p className="hint">Runs in the item's own folder: it is in no docket (its source is gone).</p>
        )}
      </div>
    );
  };

  const itemChat = item && chatStep && (
    <>
      {chatHead(
        stepMode ? `${{ plan: "Planning", build: "Build", review: "Review" }[stepMode]} · ${item.title}` : item.docket ? `Docket · ${item.docket.name}` : "Claude",
        <>
          {item.sourceState === "closed" && <span className="badge warn">closed at source</span>}
          {stepMode && chats[stepMode].state === "live" && (
            <button
              className="end-session"
              onClick={() => restartSession(stepMode)}
              title="Start this Claude session again with fresh settings, hooks and skills, keeping its conversation. For a session that's stuck."
            >
              Restart
            </button>
          )}
          {stepMode && (anyLive || item.session || !!item.docket?.dirs.length) && !MODES.some((m) => chats[m].state === "opening") && (
            <button className="end-session" onClick={endSession} title="End the item's planning and build sessions and delete its working folders">
              End session
            </button>
          )}
        </>,
      )}
      {stepMode && selection && (
        <div className="chip" title={selection.text}>
          <span>
            Highlight
            {selection.heading ? ` · ${selection.heading}` : selection.doc.startsWith("/") ? ` · ${selection.doc.split("/").pop()}` : ""}: “{selection.text.slice(0, 80)}
            {selection.text.length > 80 ? "…" : ""}” — goes with your next message
          </span>
          <button onClick={() => api.clearSelection(item.slug).then(() => setSelection(null))} aria-label="Clear highlight">
            ×
          </button>
        </div>
      )}
      {/* Each step's pane stays mounted once shown, so switching steps doesn't restart its chat. */}
      {mounted.has("item") && (
        <div className="chat-pane" hidden={chatStep !== "item"} data-step="item">
          {item.docket ? (
            <DocketChat key={item.docket.name} name={item.docket.name} />
          ) : (
            <div className="chat-empty">
              <p>This item isn't in a docket, so there's no docket session to show. Build a plan to work on it with Claude.</p>
            </div>
          )}
        </div>
      )}
      {MODES.map(
        (mode) =>
          mounted.has(mode) && (
            <div key={mode} className="chat-pane" hidden={stepMode !== mode} data-step={mode === "plan" ? "plan" : mode === "build" ? "artifact" : "review"}>
              {sessionPane(item, mode)}
            </div>
          ),
      )}
    </>
  );

  const onSettings = page.kind === "settings";
  const onItem = inItem && !!item;
  // The terminal follows the selection (and the item's step, like the chat panel). Start (or bring forward) its shell once it's shown.
  const current = shellFor(page, item, docketName, chatStep);
  if (shellOpen && shells[0]?.key !== current.key) setShells(remember(shells, current));
  const filesOn = showFiles && (onItem || !inItem);
  // The terminal row shows on every page: the item's shell when an item is open, else a home shell.
  const shellOn = shellOpen;
  // The main panel's columns left to right, by grid area: Claude, the viewer (takes what's left),
  // then its file tree. The docket panel sits outside this grid, to the left.
  const cols: [string, string][] = [];
  if (chatOpen) cols.push(["chat", `${sizes.chat}px`]);
  cols.push(["viewer", "minmax(0, 1fr)"]);
  if (filesOn) cols.push(["files", `${sizes.files}px`]);
  // The shell sits under the middle column only; side panels run full height.
  const row = (mid: string) => `"${cols.map(([a]) => (a === "viewer" ? mid : a)).join(" ")}"`;
  const grid = {
    gridTemplateColumns: cols.map(([, w]) => w).join(" "),
    gridTemplateRows: shellOn ? `minmax(0, 1fr) ${sizes.shell}px` : "minmax(0, 1fr)",
    gridTemplateAreas: shellOn ? `${row("viewer")} ${row("shell")}` : row("viewer"),
  };
  const maxSide = Math.max(240, Math.round(window.innerWidth * 0.6));
  const title = inItem ? (item?.title ?? "") : (docketName ?? (docket === NO_DOCKET ? "No docket" : "All dockets"));
  const navProps = { canBack: canBack(hist), canForward: canForward(hist), back: goBack, forward: goForward };
  const docketFixed: FixedTab[] = [
    {
      id: "overview",
      label: docketName ? "Overview" : "All dockets",
      render: () => (
        <div className="page-area">
          {docketName ? (
            <DocketPage key={docketName} name={docketName} items={items} onOpen={setPage} onGone={() => openDocket(ALL_DOCKETS)} />
          ) : (
            <AllDocketsPage items={items} onDocket={openDocket} onOpen={setPage} />
          )}
        </div>
      ),
    },
    ...openTabs.map((id) => ({
      id,
      label: docketTabLabel(id),
      closable: true,
      render: () => {
        const p = tabPage(id, docketName);
        return (
          <div className="page-area">
            {p.kind === "settings" ? (
              <SettingsPage />
            ) : p.kind === "new-docket" ? (
              <NewDocketPage
                onCreated={async (name) => {
                  // Load the list first: a docket not in it yet stands for the first one, which would
                  // send you straight back.
                  setDockets(await api.listDockets());
                  closeDocketTab(id);
                  openDocket(name);
                }}
                onCancel={() => closeDocketTab(id)}
              />
            ) : p.kind === "source" ? (
              <SourcePage docket={p.docket} name={p.name} onOpen={openFromPage} onDocket={openDocket} onGone={() => closeDocketTab(id)} />
            ) : p.kind === "workspace" ? (
              <WorkspacePage docket={p.docket} name={p.name} onDocket={openDocket} onGone={() => closeDocketTab(id)} />
            ) : null}
          </div>
        );
      },
    })),
  ];
  const triageCount = items.filter((i) => i.status === "triage").length;
  const activeCount = items.filter((i) => isActive(i.status)).length;

  return (
    <div className="app" style={{ gridTemplateColumns: queueOpen ? `${sizes.queue}px minmax(0, 1fr)` : "0 minmax(0, 1fr)" }}>
      {/* Left: the docket panel, with its own top and bottom bars around the queue. Hidden, not
          unmounted, when folded away, so its filters and folded groups stay as they were. */}
      <div className="docket-panel" hidden={!queueOpen}>
        <div className="bar top">
          <strong>Docket</strong>
          <div className="bar-actions">
            <IconToggle name="Filters" on={filtersOpen} onClick={toggleFilters} icon={<FilterIcon />} />
            <button className="link new-docket" aria-label="New docket" title="New docket" onClick={() => setPage({ kind: "new-docket" })}>
              +
            </button>
          </div>
        </div>
        <Queue items={items} dockets={dockets} docket={docket} showFilters={filtersOpen} onDocket={openDocket} home={!inItem} selected={inItem ? slug : null} onSelect={openItemCtx} prSel={prSel} onPr={pickPr} />
        <div className="bar bottom">
          <span className="muted">
            {triageCount} to triage · {activeCount} active
          </span>
        </div>
      </div>
      {queueOpen && (
        <Splitter area="docket" edge="right" label="Resize queue" size={sizes.queue} min={200} max={maxSide} onResize={resize("queue")} onDone={saveSizes} />
      )}
      {/* Right: everything else, with its own top and bottom bars. */}
      <div className="main-panel">
        <div className="bar top">
          <span className="bar-title" title={title}>
            {title}
          </span>
          <div className="bar-actions">
            <button className={onSettings ? "on" : ""} onClick={() => setPage({ kind: "settings" })}>
              ⚙ Settings
            </button>
          </div>
        </div>
        {!onSettings && <SetupBanner onOpen={() => setPage({ kind: "settings" })} />}
        <main className="work" style={grid}>
          {!inItem ? (
            <Viewer
              key={ctxKey}
              ctx={ctxKey}
              fixed={docketFixed}
              defaultTab="overview"
              active={nav.ctx === ctxKey ? nav.tab : "overview"}
              onActivate={(id, replace) => go({ ctx: ctxKey, tab: id }, replace)}
              onCloseFixed={(id) => closeDocketTab(id)}
              // Not before the dockets load: the remembered docket may be gone.
              loadRoots={() =>
                docketList ? api.docketRoots(docketName).then((r) => ((docketRoot.current = r[0]?.path ?? null), r)) : Promise.resolve([])
              }
              rootsKey={`${ctxKey}:${!!docketList}`}
              showInTree={(p) => !!docketRoot.current && docketVisible(docketRoot.current, p, docketName ? "docket" : "all")}
              guardDataDir={false}
              bound
              showFiles={showFiles}
              nav={navProps}
              onSelect={() => {}}
            />
          ) : item ? (
            <Viewer
              key={item.slug}
              ctx={nav.ctx}
              fixed={[
                {
                  id: "item",
                  label: "Item",
                  render: () => (
                    <ItemTab
                      item={item}
                      flow={flow}
                      doc={tabs.find((t) => t.name === "doc.md") ?? null}
                      step={stepOf(item)}
                      onStep={(st) => setSteps((all) => ({ ...all, [item.slug]: st }))}
                      states={agentStates}
                      onChat={() => !chatOpen && toggleChat()}
                      onSelect={onSelect}
                      pr={prSel[item.slug]}
                      onPr={(n) => pickPr(item.slug, n)}
                    />
                  ),
                },
                // The item step shows doc.md; notes keep their own tabs.
                ...tabs.filter((t) => t.name !== "doc.md").map((t) => ({ id: t.name, label: t.name, render: () => <DocView doc={t} onSelect={onSelect} /> })),
              ]}
              defaultTab="item"
              active={nav.tab}
              onActivate={(id, replace) => go({ ctx: nav.ctx, tab: id }, replace)}
              loadRoots={() => api.itemRoots(item.slug)}
              rootsKey={JSON.stringify(item.docket)}
              guardDataDir
              bound={!!item.docket}
              showFiles={showFiles}
              nav={navProps}
              onSelect={onSelect}
            />
          ) : (
            <div className="placeholder">This item is no longer in the queue. Use ‹ to go back.</div>
          )}
          {/* One shell per context; the others are hidden, not removed, so they keep running. */}
          {shells.map((sh) => (
            <section key={sh.key} className="shell" data-shell={sh.key} hidden={!shellOpen || sh.key !== current.key}>
              <Term spec={sh.spec} />
            </section>
          ))}
          {filesOn && (
            <Splitter area="files" edge="left" label="Resize files" size={sizes.files} min={140} max={maxSide} onResize={resize("files")} onDone={saveSizes} />
          )}
          {shellOn && (
            <Splitter
              area="shell"
              edge="top"
              label="Resize terminal"
              size={sizes.shell}
              min={80}
              max={Math.max(120, window.innerHeight - 240)}
              onResize={resize("shell")}
              onDone={saveSizes}
            />
          )}
          {chatOpen && (
            <Splitter area="chat" edge="right" label="Resize Claude panel" size={sizes.chat} min={280} max={maxSide} onResize={resize("chat")} onDone={saveSizes} />
          )}
          {chatOpen && (
            <section className="chat">
              {onSettings ? (
                <>
                  {chatHead("Claude · writes and edits plugins")}
                  <SettingsChat session={settings.session} onRetry={settings.open} onExit={settings.ended} />
                </>
              ) : sessionDocket ? (
                <>
                  {chatHead(`Claude · ${sessionDocket}`)}
                  <DocketChat key={sessionDocket} name={sessionDocket} />
                </>
              ) : !inItem ? (
                <>
                  {chatHead("Claude")}
                  <div className="chat-empty">
                    <p>Pick a docket to manage it with its own Claude session, or an item to work on it.</p>
                  </div>
                </>
              ) : (
                itemChat || (
                  <>
                    {chatHead("Claude")}
                    <div className="chat-empty">
                      <p>Pick an item from the queue to work on it with Claude.</p>
                    </div>
                  </>
                )
              )}
            </section>
          )}
        </main>
        <div className="bar bottom">
          <div className="bar-actions">
            <IconToggle name="Docket" on={queueOpen} onClick={toggleQueue} icon={<PanelLeftIcon />} />
            <IconToggle name="Claude" on={chatOpen} onClick={toggleChat} icon={<ChatIcon />} />
          </div>
          <div className="bar-actions">
            <IconToggle name="Files" on={filesOn} onClick={toggleFiles} disabled={inItem && !item} icon={<FolderIcon />} />
            <IconToggle name="Terminal" on={shellOpen} onClick={toggleShell} icon={<TerminalIcon />} />
          </div>
        </div>
      </div>
    </div>
  );
}
