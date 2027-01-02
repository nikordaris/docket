import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, type AgentState, type CodeView, type Docket, type Flow, type Focus, type Item, type Page, type Progress, type Workspace } from "./lib/api";
import { type View } from "./lib/flow";
import { crumbs, ORCHESTRATOR, shownTarget, type PanelTarget } from "./lib/panel";
import { closeTab as closeTabIn, docketTab, isTab, itemTab, pageTab, SETTINGS, tabLabel, tabPage, withTab } from "./lib/tabs";
import type { Selection } from "./lib/selection";
import { ALL_DOCKETS, NO_DOCKET, Queue } from "./Queue";
import { Viewer, type ContentTab, type FileContext } from "./Viewer";
import { DocLinks } from "./DocLinks";
import { ItemTab } from "./ItemTab";
import { SessionsMenu } from "./SessionTree";
import { Term } from "./Term";
import { NewWorkspacePage, WorkspacePage } from "./Workspaces";
import { ChatIcon, FolderIcon, PanelLeftIcon, TerminalIcon } from "./Icons";
import { DocketPage, NewDocketPage } from "./Dockets";
import { AgentChat, SettingsPage, pickSection, useAgentSession } from "./Settings";
import { SetupBanner } from "./Setup";
import { TrustGate, useTrustAsked } from "./Trust";
import { UpdateButton, UpdatePopup, useUpdate } from "./Update";
import { AllDocketsPage } from "./Home";
import { Splitter } from "./Splitter";
import { isBoard } from "./lib/board";
import { remember, shellFor, type Shell } from "./lib/shells";
import { ask } from "./lib/ask";
import { docketVisible } from "./lib/files";
import { docketTitle, titleOf } from "./lib/names";
import { back as histBack, canBack, canForward, current as currentNav, forward as histForward, replace as histReplace, start, visit, type History, type Nav } from "./lib/history";
import "./App.css";

/** The orchestrator, the app-wide Claude chat, in the Claude panel. It stays mounted (hidden while the
 * panel shows an item's session), so moving between dockets, items and Settings never restarts it;
 * the app tells it what's shown with `setFocus`. */
function OrchestratorChat() {
  const s = useAgentSession(true, api.openOrchestrator);
  return <AgentChat session={s.session} onRetry={s.open} onExit={s.ended} />;
}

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
  const [selection, setSelection] = useState<Selection | null>(null);
  /** The open item's doc and its threads. */
  const [flow, setFlow] = useState<Flow | null>(null);
  /** What each Claude session is doing (items' and the orchestrator's). */
  const [agentStates, setAgentStates] = useState<AgentState[]>([]);
  /** Each item's progress, for the queue's attention statuses. */
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [code, setCode] = useState<CodeView>({ items: {} });
  /** The view each item's tab is on (kept across restarts). */
  const [views, setViews] = useState<Record<string, View>>(() => loadJson("docket.views", {}));
  /** The item's session, which the Claude panel shows while the item is selected. */
  const [chat, setChat] = useState<Chat>({ state: "none" });
  // The item whose session is being ended. Claude exits first and deleting its folders takes a
  // while, so the panel offers nothing for the session until that's done.
  const [ending, setEnding] = useState<string | null>(null);
  const whileEnding = async (slug: string, end: () => Promise<void>) => {
    setEnding(slug);
    try {
      await end();
    } catch (e) {
      setChat({ state: "error", msg: String(e) });
    } finally {
      setEnding((s) => (s === slug ? null : s));
    }
  };
  /** What the Claude panel shows (see `lib/panel.ts`). */
  const [panel, setPanel] = useState<PanelTarget>(ORCHESTRATOR);
  /** A legacy agent session under it, shown read-only (Watch, the default) instead of typed into. */
  const [watching, setWatching] = useState(true);
  /** Every docket; null until the first load. */
  const [docketList, setDockets] = useState<Docket[] | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const dockets = docketList ?? [];
  /** What they're called, for tabs. */
  const named = { dockets, workspaces };
  /** The current docket (kept across restarts): a name, or old items in none. */
  const [docketPick, setDocketPick] = useState(() => localStorage.getItem("docket.docket") ?? ALL_DOCKETS);
  const pickDocket = (d: string) => {
    localStorage.setItem("docket.docket", d);
    setDocketPick(d);
  };
  const hasNone = items.some((i) => !i.docket);
  // None picked, or a deleted one, falls back to the first docket once dockets have loaded, and to
  // `ALL_DOCKETS` when there are none. Until they load, the pick stands.
  const firstDocket = [...dockets].sort((a, b) => titleOf(a).localeCompare(titleOf(b)))[0]?.name ?? ALL_DOCKETS;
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

  /** The tabs open in the content panel (`lib/tabs.ts`) and the one shown, kept across restarts.
   * The first time, the current docket's overview, once the dockets load. */
  const [initial] = useState(() => {
    // Pages come and go between versions of the app; a tab of one that's gone closes.
    const open = loadJson<string[]>("docket.openTabs", []).filter(isTab);
    const last = localStorage.getItem("docket.activeTab");
    return { open, ctx: last !== null && open.includes(last) ? last : (open[0] ?? "") };
  });
  const seeded = useRef(false);
  const [openTabs, setOpenTabs] = useState<string[]>(initial.open);
  /** Where you've been: each entry is a context (a content tab, or "" for none) and the tab shown
   * in it, itself or one of its files. Where you are is its current entry. */
  const [hist, setHist] = useState<History>(() => start({ ctx: initial.ctx, tab: initial.ctx }));
  const nav = currentNav(hist);
  useEffect(() => localStorage.setItem("docket.openTabs", JSON.stringify(openTabs)), [openTabs]);
  useEffect(() => localStorage.setItem("docket.activeTab", nav.ctx), [nav.ctx]);
  useEffect(() => localStorage.setItem("docket.views", JSON.stringify(views)), [views]);
  /** What the active tab shows, and the item or docket it's about. */
  const shownTab = tabPage(nav.ctx);
  const slug = nav.ctx ? shownTab.slug : null;
  const inItem = slug !== null;
  const page: Page = nav.ctx ? shownTab.page : { kind: "home" };
  /** The docket the active tab is about (its overview), if any. */
  const tabDocket = shownTab.docket === NO_DOCKET ? null : shownTab.docket;
  const onSettings = nav.ctx === SETTINGS;
  const update = useUpdate();
  const [queueOpen, toggleQueue] = useStoredFlag("docket.queue", true);
  const [chatOpen, toggleChat] = useStoredFlag("docket.chat", true);
  const [shellOpen, toggleShell] = useStoredFlag("docket.shell", true);
  /** Shells started so far, most recently shown first; hidden ones keep running. */
  const [shells, setShells] = useState<Shell[]>([]);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const resize = (k: keyof Sizes) => (px: number) => setSizes((s) => ({ ...s, [k]: px }));
  const saveSizes = () => setSizes((s) => (localStorage.setItem("docket.layout", JSON.stringify(s)), s));

  /** The line to open the shown file at, from a link in a doc; until you go somewhere else. */
  const [goto, setGoto] = useState<{ path: string; line: number } | null>(null);
  /** Show `n`'s context and tab, opening the context's tab if it was closed. */
  const enter = (n: Nav) => {
    setGoto(null);
    if (!n.ctx) return;
    setOpenTabs((open) => withTab(open, n.ctx));
    if (n.ctx.startsWith("docket:")) pickDocket(n.ctx.slice(7));
  };
  /** Go somewhere new (a history step), or stand in for where you are (`replace`). */
  const go = (n: Nav, replace = false) => {
    enter(n);
    setHist((h) => (replace ? histReplace(h, n) : visit(h, n)));
  };
  const show = (id: string, replace = false) => go({ ctx: id, tab: id }, replace);
  const step = (move: (h: History) => History) => {
    const h = move(hist);
    if (h === hist) return;
    enter(currentNav(h));
    setHist(h);
  };
  const goBack = () => step(histBack);
  const goForward = () => step(histForward);
  /** Open an item as a tab (appended), or show its tab. */
  const openItem = (s: string) => show(itemTab(s));
  /** Make a docket current and show its overview tab. */
  const openDocket = (d: string) => show(docketTab(d));
  /** Open a page as a tab. A docket's overview is the current docket's. */
  const setPage = (p: Page) => {
    if (p.kind === "item") return;
    show(pageTab(p, docket));
  };
  /** Open a file in the editor, in the shown tab's context. */
  const openFile = (path: string, line: number | null = null) => {
    go({ ctx: nav.ctx, tab: path });
    if (line) setGoto({ path, line });
  };
  /** Close a tab; if it was showing, show its neighbour. */
  const closeTab = (id: string) => {
    const { open, next } = closeTabIn(openTabs, id);
    setOpenTabs(open);
    if (nav.ctx === id) go({ ctx: next, tab: next });
  };
  /** The active file tab is gone: show its context's tab, else whatever is open. */
  const fileGone = (ctx: string) => {
    const to = openTabs.includes(ctx) ? ctx : (openTabs[0] ?? "");
    go({ ctx: to, tab: to }, true);
  };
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
    api.itemProgress().then(setProgress);
    api.itemCode().then((c) => setCode(c ?? { items: {} }));
  }, []);
  const loadItem = useCallback(() => {
    if (!slug) return;
    api.readSelection(slug).then(setSelection);
    api.readFlow(slug).then(setFlow);
  }, [slug]);

  useEffect(loadItems, [loadItems]);
  // The last item's docs would stand in for this one's until they load.
  useEffect(() => {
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
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  // Once the dockets are known: tabs of dockets that are gone close, and the first time with
  // nothing open (or when what showed is gone), the current docket's overview opens. By updater,
  // so an item opened while the dockets loaded stays.
  useEffect(() => {
    if (!docketList) return;
    const names = new Set(docketList.map((d) => d.name));
    const alive = (id: string) => {
      const d = tabPage(id).docket;
      return !d || d === NO_DOCKET || names.has(d);
    };
    const fallback = docketTab(docket);
    const first = !seeded.current;
    seeded.current = true;
    const replaceShown = (nav.ctx && !alive(nav.ctx)) || (first && !nav.ctx);
    setOpenTabs((open) => {
      const keep = open.filter(alive);
      return replaceShown || (first && !keep.length) ? withTab(keep, fallback) : keep.length === open.length ? open : keep;
    });
    setHist((h) => {
      const c = currentNav(h);
      return (c.ctx && !alive(c.ctx)) || (first && !c.ctx) ? histReplace(h, { ctx: fallback, tab: fallback }) : h;
    });
  }, [docketList]);
  useEffect(loadDockets, [loadDockets]);
  useEvent("dockets-changed", loadDockets);

  // Tell the orchestrator what's shown: on an item, its docket and the item; on Settings, its
  // section; else the docket shown, or all of them.
  const [settingsSection, setSettingsSection] = useState<string | null>(null);
  const focusView: Focus["view"] = onSettings ? "settings" : inItem ? "item" : tabDocket ? "docket" : "all";
  const focusDocket = inItem ? (item?.docket?.name ?? null) : onSettings ? null : tabDocket;
  const focusItem = inItem ? slug : null;
  const focusSection = onSettings ? settingsSection : null;
  useEffect(() => {
    api.setFocus({ view: focusView, docket: focusDocket, item: focusItem, section: focusSection }).catch(() => {});
  }, [focusView, focusDocket, focusItem, focusSection]);

  // The Claude panel follows the active tab: an item's tab shows its session, anything else
  // (Settings too) the orchestrator.
  const panelFor = inItem ? `item:${slug}` : "";
  useEffect(() => {
    setPanel(inItem && slug ? { kind: "worker", slug } : ORCHESTRATOR);
    setWatching(true);
  }, [panelFor]);

  // Attach to the item's session if it's running when switching items; never start one unasked.
  useEffect(() => {
    setChat({ state: "none" });
    if (!slug) return;
    let live = true;
    api.sessionAlive(slug).then((alive) => live && alive && setChat({ state: "live", n: Date.now() }));
    return () => {
      live = false;
    };
  }, [slug]);

  // A session that starts without the panel (Start) shows up in Herdr's status first.
  useEffect(() => {
    if (slug && chat.state === "none" && agentStates.some((a) => a.slug === slug && !a.task && a.status !== "unknown")) {
      setChat({ state: "live", n: Date.now() });
    }
  }, [slug, agentStates, chat]);

  const openSession = () => {
    if (!slug) return;
    setChat({ state: "opening" });
    api
      .openItem(slug)
      .then(() => setChat({ state: "live", n: Date.now() }))
      .catch((e) => setChat({ state: "error", msg: String(e) }));
  };

  // End the session and release what its workspace prepared; the item stays in its docket.
  const endSession = async () => {
    if (!item) return;
    const b = item.docket;
    const msg =
      "End this item's Claude session?\n\n" +
      (b?.dirs.length
        ? `This deletes the item's working folders:\n${b.dirs.join("\n")}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`
        : "") +
      (b ? `The item stays in docket ${docketTitle(dockets, b.name)} with its notes, brief, plan and review. Opening a session again prepares its folders fresh.` : "Its notes, brief, plan and review are kept.");
    if (!(await ask(msg, b?.dirs.length ? "End and delete" : "End session"))) return;
    const slug = item.slug;
    await whileEnding(slug, async () => {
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
          setChat(left.length ? { state: "error", msg: `Ended. These were left on disk: ${b.dirs.join(", ")}` } : { state: "none" });
        } else {
          setChat({ state: "error", msg: `Cleanup failed: ${problems.join("; ")}` });
        }
      } else {
        setChat({ state: "none" });
      }
    });
    loadItems();
    // The item stays where it was; Open session picks it up again.
    loadItem();
  };

  // End the session and forget its work, so the next Start plans from the item alone.
  const startOver = async () => {
    if (!item) return;
    const msg =
      "Start this item over?\n\n" +
      "This ends its session, and deletes:\n" +
      "- your approval of the plan\n" +
      "- the plan and the item doc (their History keeps every version)\n" +
      "- the item's notes\n" +
      "- comments and replies on the docs\n\n" +
      (item.docket?.dirs.length ? `It also deletes the item's working folders:\n${item.docket.dirs.join("\n")}\n\n` : "") +
      "The item and its source text stay. Start then plans it afresh.";
    if (!(await ask(msg, "Start over"))) return;
    await whileEnding(item.slug, async () => {
      const problems = await api.startOver(item.slug);
      setChat(problems.length ? { state: "error", msg: `Started over, but cleanup failed: ${problems.join("; ")}` } : { state: "none" });
    });
    loadItems();
    loadItem();
  };

  const onSelect = (s: Selection) => {
    if (!slug) return;
    api.saveSelection(slug, s).then(() => setSelection(s));
  };

  const sessionPane = (it: Item) => {
    const c = chat;
    const alive = agentStates.some((a) => a.slug === it.slug && !a.task);
    if (ending === it.slug)
      return (
        <div className="chat-empty">
          <p>Ending the item's session…</p>
        </div>
      );
    return c.state === "live" ? (
      <Term key={`chat-${it.slug}-${c.n}`} spec={{ kind: "chat", slug: it.slug }} onExit={() => setChat({ state: "ended" })} />
    ) : (
      <div className="chat-empty">
        {c.state === "opening" && <p>Starting the item's session…</p>}
        {c.state === "error" && <p className="error">{c.msg}</p>}
        {c.state === "ended" && <p>The view detached or the item's session ended.</p>}
        {c.state === "none" && (
          <p>
            The item's Claude session plans the work in plan mode, builds it once you approve, and keeps the item doc. Submit the item's brief to start its work, or open it
            here and talk to it. Docket, above, goes back to the orchestrator.
          </p>
        )}
        {c.state !== "opening" && (
          <div className="start-row">
            <button className="primary" onClick={openSession}>
              {c.state === "ended" || alive ? "Reopen session" : "Open session"}
            </button>
          </div>
        )}
        {it.docket ? (
          <p className="hint">
            Runs in docket <strong>{docketTitle(dockets, it.docket.name)}</strong> · <code>{it.docket.cwd}</code>
            {it.docket.dirs.length === 0 && " · its workspace prepares what it needs (e.g. a worktree) when the session starts"}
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
          <p className="hint">Runs in the item's own folder: it is in no docket (its docket is gone).</p>
        )}
      </div>
    );
  };

  /** Show `t` in the Claude panel, opening the panel if it's hidden. */
  // Answer opens a session ready to type into its dialog; otherwise sessions under the worker open read-only.
  const showInPanel = (t: PanelTarget, opts?: { answer?: boolean }) => {
    setPanel(t);
    setWatching(!opts?.answer);
    if (!chatOpen) toggleChat();
  };
  // Trusting the Docket folder, asked for from Settings, happens in front of the orchestrator.
  useTrustAsked(useCallback(() => showInPanel(ORCHESTRATOR, { answer: true }), [showInPanel]));
  const panelItem = inItem ? item : null;
  const shown = shownTarget(panel, panelItem);

  /** The panel header: the breadcrumb, then what applies to the session shown. */
  const panelHead = (
    <div className="chat-head">
      <nav className="crumbs" aria-label="Claude sessions">
        {crumbs(shown, panelItem).map((c, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="crumb-sep">›</span>}
            <button className={`link crumb ${c.current ? "on" : ""}`} aria-current={c.current ? "page" : undefined} aria-label={c.aria} title={c.title} onClick={() => setPanel(c.target)}>
              {c.label}
            </button>
          </Fragment>
        ))}
      </nav>
      {panelItem && <SessionsMenu item={panelItem} states={agentStates} shown={shown} onShow={setPanel} />}
      {shown.kind === "worker" && item && (
        <>
          {item.sourceState === "closed" && <span className="badge warn">closed at source</span>}
          {(chat.state === "live" || item.session || !!item.docket?.dirs.length) && chat.state !== "opening" && ending !== item.slug && (
            <button className="end-session" onClick={endSession} title="End the item's session and delete its working folders">
              End session
            </button>
          )}
          {chat.state !== "opening" && ending !== item.slug && (flow?.started || flow?.doc != null || chat.state === "live" || !!item.session) && (
            <button className="end-session" onClick={startOver} title="End the session and forget its plan, doc, notes and comments, to plan the item afresh">
              Start over
            </button>
          )}
        </>
      )}
      {shown.kind === "task" && (
        <button
          className="link watch-toggle"
          aria-pressed={watching}
          onClick={() => setWatching((w) => !w)}
          title={watching ? "Type into the session, to answer a dialog" : "Watch the session read-only: no typing, no resizing it"}
        >
          {watching ? "Type" : "Watch"}
        </button>
      )}
      <button className="link hide-chat" onClick={toggleChat} title="Hide the Claude panel" aria-label="Hide the Claude panel">
        «
      </button>
    </div>
  );

  /** The item's session in the panel: a chat about the item, with the highlight that goes with your next message. */
  const workerPane = item && (
    <>
      {selection && (
        <div className="chip" title={selection.text}>
          <span>
            Highlight
            {selection.heading ? ` · ${selection.heading}` : selection.doc.startsWith("/") ? ` · ${selection.doc.split("/").pop()}` : ""}: “{selection.text.slice(0, 80)}
            {selection.text.length > 80 ? "…" : ""}” — goes with your next message to the item's session
          </span>
          <button onClick={() => api.clearSelection(item.slug).then(() => setSelection(null))} aria-label="Clear highlight">
            ×
          </button>
        </div>
      )}
      <div className="chat-pane">{sessionPane(item)}</div>
    </>
  );

  // The terminal follows the active tab. Start (or bring forward) its shell once it's shown.
  const current = shellFor(page, item, tabDocket);
  if (shellOpen && shells[0]?.key !== current.key) setShells(remember(shells, current));
  /** Where the file tree and new file tabs come from: the active tab's item, or its docket's (or
   * the Docket) folder. */
  const fileCtx: FileContext | null = !nav.ctx
    ? null
    : inItem
      ? item
        ? { loadRoots: () => api.itemRoots(item.slug), rootsKey: `${item.slug}:${JSON.stringify(item.docket)}`, guardDataDir: true, bound: !!item.docket }
        : null
      : {
          // Not before the dockets load: the remembered docket may be gone.
          loadRoots: () => (docketList ? api.docketRoots(tabDocket).then((r) => ((docketRoot.current = r[0]?.path ?? null), r)) : Promise.resolve([])),
          rootsKey: `${nav.ctx}:${!!docketList}`,
          guardDataDir: false,
          bound: true,
          showInTree: (p) => !!docketRoot.current && docketVisible(docketRoot.current, p, tabDocket ? "docket" : "all"),
        };
  const filesOn = showFiles && !!fileCtx;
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
  // The docket panel can grow into a board (`lib/board.ts`), so it may take all but 400px for the rest.
  const maxQueue = Math.max(maxSide, window.innerWidth - 400);
  const title = nav.ctx ? tabLabel(nav.ctx, items, NO_DOCKET, named) : "Docket";
  const navProps = { canBack: canBack(hist), canForward: canForward(hist), back: goBack, forward: goForward };
  /** What a tab shows. Only the active one renders. */
  const renderTab = (id: string): ReactNode => {
    const { page: p, slug: s, docket: d } = tabPage(id);
    if (s !== null) {
      const it = items.find((i) => i.slug === s);
      if (!it) return <div className="placeholder">This item is no longer in the queue.</div>;
      return (
        <DocLinks slug={it.slug} onFile={openFile}>
          <ItemTab
            item={it}
            flow={flow}
            view={views[it.slug]}
            onView={(v) => setViews((all) => ({ ...all, [it.slug]: v }))}
            states={agentStates}
            shown={shown}
            onShow={showInPanel}
            onChanged={loadItem}
            onRestarted={() => setChat({ state: "live", n: Date.now() })}
            code={code.items[it.slug]}
            codeProblem={code.problem}
          />
        </DocLinks>
      );
    }
    const name = d === NO_DOCKET ? null : d;
    return (
      <div className="page-area">
        {p.kind === "settings" ? (
          <SettingsPage onOpen={setPage} onFile={openFile} onSection={setSettingsSection} />
        ) : p.kind === "new-workspace" ? (
          <NewWorkspacePage
            onCreated={async (n) => {
              setWorkspaces(await api.listWorkspaces());
              setOpenTabs((open) => open.filter((t) => t !== id));
              setPage({ kind: "workspace", name: n });
            }}
            onCancel={() => closeTab(id)}
          />
        ) : p.kind === "new-docket" ? (
          <NewDocketPage
            workspace={p.workspace}
            onCreated={async (n) => {
              // Load the list first, so the new docket is in it.
              setDockets(await api.listDockets());
              setOpenTabs((open) => open.filter((t) => t !== id));
              openDocket(n);
            }}
            onCancel={() => closeTab(id)}
          />
        ) : p.kind === "workspace" ? (
          <WorkspacePage name={p.name} onOpen={setPage} onFile={openFile} onGone={() => closeTab(id)} />
        ) : name ? (
          <DocketPage key={name} name={name} items={items} onOpen={setPage} onGone={() => closeTab(id)} />
        ) : (
          <AllDocketsPage items={items} onOpen={setPage} />
        )}
      </div>
    );
  };
  const contentTabs: ContentTab[] = openTabs.map((id) => ({ id, label: tabLabel(id, items, NO_DOCKET, named), render: () => renderTab(id) }));
  const triageCount = items.filter((i) => i.status === "triage").length;
  const activeCount = items.filter((i) => isActive(i.status)).length;

  return (
    <div className="app" style={{ gridTemplateColumns: queueOpen ? `${sizes.queue}px minmax(0, 1fr)` : "0 minmax(0, 1fr)" }}>
      {/* Left: the docket panel, with its own top and bottom bars around the queue. Hidden, not
          unmounted, when folded away, so its folded groups and open filters stay as they were. */}
      <div className="docket-panel" hidden={!queueOpen}>
        <div className="bar top">
          <strong>Docket</strong>
          <div className="bar-actions">
            <button className="link new-docket" aria-label="New workspace" title="New workspace" onClick={() => setPage({ kind: "new-workspace" })}>
              +
            </button>
          </div>
        </div>
        <Queue
          items={items}
          workspaces={workspaces}
          dockets={dockets}
          docket={docket}
          states={agentStates}
          progress={progress}
          code={code.items}
          layout={isBoard(sizes.queue) ? "board" : "list"}
          onDocket={openDocket}
          workspace={page.kind === "workspace" ? page.name : null}
          onWorkspace={(name) => setPage({ kind: "workspace", name })}
          onNewDocket={(w) => setPage({ kind: "new-docket", workspace: w })}
          home={page.kind === "home"}
          selected={inItem ? slug : null}
          onSelect={openItem}
        />
        <div className="bar bottom">
          <span className="muted">
            {triageCount} to triage · {activeCount} active
          </span>
        </div>
      </div>
      {queueOpen && (
        <Splitter area="docket" edge="right" label="Resize queue" size={sizes.queue} min={200} max={maxQueue} onResize={resize("queue")} onDone={saveSizes} />
      )}
      {/* Right: everything else, with its own top and bottom bars. */}
      <div className="main-panel">
        <div className="bar top">
          <span className="bar-title" title={title}>
            {title}
          </span>
          <div className="bar-actions">
            <button className={onSettings ? "on" : ""} onClick={() => show(SETTINGS)}>
              ⚙ Settings
            </button>
          </div>
        </div>
        {!onSettings && <SetupBanner onOpen={() => (pickSection("tools"), show(SETTINGS))} />}
        <main className="work" style={grid}>
          <Viewer
            tabs={contentTabs}
            ctx={nav.ctx || null}
            files={fileCtx}
            active={nav.tab}
            goto={goto}
            onActivate={(ctx, tab) => go({ ctx, tab })}
            onClose={closeTab}
            onFileGone={fileGone}
            showFiles={showFiles}
            nav={navProps}
            onSelect={onSelect}
          />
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
              {panelHead}
              <div className="chat-pane" hidden={shown.kind !== "orchestrator"}>
                <TrustGate>
                  <OrchestratorChat />
                </TrustGate>
              </div>
              {shown.kind === "worker" && workerPane}
              {shown.kind === "task" && (
                <div className="chat-pane">
                  <Term
                    key={`${shown.agent}-${watching}`}
                    spec={{ kind: "agent", agent: shown.agent }}
                    watch={watching}
                    onExit={() => setPanel({ kind: "worker", slug: shown.slug })}
                  />
                </div>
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
            <UpdateButton update={update} />
            <IconToggle name="Files" on={filesOn} onClick={toggleFiles} disabled={inItem && !item} icon={<FolderIcon />} />
            <IconToggle name="Terminal" on={shellOpen} onClick={toggleShell} icon={<TerminalIcon />} />
          </div>
        </div>
      </div>
      <UpdatePopup update={update} />
    </div>
  );
}
