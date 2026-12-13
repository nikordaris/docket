import { useCallback, useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type DocTab, type Docket, type Item, type Page } from "./lib/api";
import type { Selection } from "./lib/selection";
import { ALL_DOCKETS, NO_DOCKET, Queue } from "./Queue";
import { Viewer } from "./Viewer";
import { Term } from "./Term";
import { SourcePage } from "./Sources";
import { DocketPage, NewDocketPage } from "./Dockets";
import { SettingsChat, SettingsPage, useAgentSession, useSettingsSession } from "./Settings";
import { AllDocketsPage } from "./Home";
import { Sidebar } from "./Sidebar";
import { Splitter } from "./Splitter";
import { remember, shellFor, type Shell } from "./lib/shells";
import { ask } from "./lib/ask";
import "./App.css";

/** A docket's own Claude session in the Claude panel. Keyed by the docket, so switching dockets starts
 * (or reattaches to) the other docket's session. */
function DocketChat({ name }: { name: string }) {
  const start = useCallback(() => api.openDocketSession(name), [name]);
  const s = useAgentSession(true, start);
  return <SettingsChat session={s.session} onRetry={s.open} onExit={s.ended} where={`docket ${name}`} />;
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
  const [chat, setChat] = useState<Chat>({ state: "none" });
  const [page, setPage] = useState<Page>({ kind: "home" });
  const settings = useSettingsSession(page.kind === "settings");
  const onHome = page.kind === "home";
  const [chatOpen, toggleChat] = useStoredFlag("docket.chat", true);
  const [shellOpen, toggleShell] = useStoredFlag("docket.shell", true);
  /** Shells started so far, most recently shown first; hidden ones keep running. */
  const [shells, setShells] = useState<Shell[]>([]);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const resize = (k: keyof Sizes) => (px: number) => setSizes((s) => ({ ...s, [k]: px }));
  const saveSizes = () => setSizes((s) => (localStorage.setItem("docket.layout", JSON.stringify(s)), s));
  const backToItem = () => setPage({ kind: "item" });
  /** Leave a page: back to the selected item, or home if there is none. */
  const back = () => setPage(slug ? { kind: "item" } : { kind: "home" });
  const [dockets, setDockets] = useState<Docket[]>([]);
  /** The current docket (kept across restarts): a name, or every docket, or old items in none. */
  const [docketPick, setDocketPick] = useState(() => localStorage.getItem("docket.docket") ?? ALL_DOCKETS);
  const pickDocket = (d: string) => {
    localStorage.setItem("docket.docket", d);
    setDocketPick(d);
  };
  /** Clicking a docket: make it current and show its page and session. */
  const openDocket = (d: string) => {
    pickDocket(d);
    setPage({ kind: "home" });
  };
  const hasNone = items.some((i) => !i.docket);
  // A deleted docket falls back to all (once dockets have loaded).
  const docket =
    docketPick === NO_DOCKET ? (hasNone ? NO_DOCKET : ALL_DOCKETS) : !dockets.length || dockets.some((d) => d.name === docketPick) ? docketPick : ALL_DOCKETS;
  const docketName = docket === ALL_DOCKETS || docket === NO_DOCKET ? null : docket;
  /** The docket whose Claude session the panel shows: on its page, or one of its sources' pages. */
  const sessionDocket = page.kind === "source" ? page.docket : onHome ? docketName : null;
  const item = items.find((i) => i.slug === slug) ?? null;
  const [showFiles, toggleFiles] = useStoredFlag("docket.files", false);

  const loadItems = useCallback(() => {
    api.listItems().then(setItems);
  }, []);
  const loadItem = useCallback(() => {
    if (!slug) return;
    api.readDocs(slug).then(setTabs);
    api.readSelection(slug).then(setSelection);
  }, [slug]);

  useEffect(loadItems, [loadItems]);
  useEffect(loadItem, [loadItem]);
  useEvent("items-changed", loadItems);
  useEvent("items-changed", loadItem);

  const loadDockets = useCallback(() => {
    api.listDockets().then(setDockets);
  }, []);
  useEffect(loadDockets, [loadDockets]);
  useEvent("dockets-changed", loadDockets);

  // Attach to an existing session when switching items; never start one unasked.
  useEffect(() => {
    setChat({ state: "none" });
    if (!slug) return;
    let live = true;
    api.sessionAlive(slug).then((alive) => live && alive && setChat({ state: "live", n: Date.now() }));
    return () => {
      live = false;
    };
  }, [slug]);

  const openSession = () => {
    if (!slug) return;
    setChat({ state: "opening" });
    api
      .openItem(slug)
      .then(() => setChat({ state: "live", n: Date.now() }))
      .catch((e) => setChat({ state: "error", msg: String(e) }));
  };

  // End the session and release what the docket's workspace plugins prepared; the item stays in its docket.
  const endSession = async () => {
    if (!item) return;
    const b = item.docket;
    const msg =
      "End this Claude session?\n\n" +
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
          setChat(left.length ? { state: "error", msg: `Ended. These were left on disk: ${b.dirs.join(", ")}` } : { state: "none" });
        } else {
          setChat({ state: "error", msg: `Cleanup failed: ${problems.join("; ")}` });
        }
      } else {
        setChat({ state: "none" });
      }
    } catch (e) {
      setChat({ state: "error", msg: String(e) });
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
        »
      </button>
    </div>
  );

  const itemChat = item && (
    <>
      {chatHead(
        `Claude · ${item.title}`,
        <>
          {item.sourceState === "closed" && <span className="badge warn">closed at source</span>}
          {(item.session || !!item.docket?.dirs.length) && chat.state !== "opening" && (
            <button className="end-session" onClick={endSession} title="End the session and delete its working folders">
              End session
            </button>
          )}
        </>,
      )}
      {selection && (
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
      {chat.state === "live" ? (
        <Term key={`chat-${item.slug}-${chat.n}`} spec={{ kind: "chat", slug: item.slug }} onExit={() => setChat({ state: "ended" })} />
      ) : (
        <div className="chat-empty">
          {chat.state === "opening" && <p>Starting a Claude session…</p>}
          {chat.state === "error" && <p className="error">{chat.msg}</p>}
          {chat.state === "ended" && <p>The chat detached or the session ended.</p>}
          {chat.state !== "opening" && (
            <div className="start-row">
              <button className="primary" onClick={openSession}>
                {chat.state === "ended" || item.session ? "Reopen Claude session" : "Start Claude session"}
              </button>
            </div>
          )}
          {item.docket ? (
            <p className="hint">
              Runs in docket <strong>{item.docket.name}</strong> · <code>{item.docket.cwd}</code>
              {item.docket.dirs.length === 0 && " · its workspace plugins prepare what it needs (e.g. a worktree) when the session starts"}
              {item.docket.dirs.length > 0 && (
                <>
                  {" "}
                  with access to{" "}
                  {item.docket.dirs.map((d, i) => (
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
      )}
    </>
  );

  const onSettings = page.kind === "settings";
  const onItem = page.kind === "item" && !!item;
  // The terminal follows the selection. Start (or bring forward) its shell once it's shown.
  const current = shellFor(page, item, docketName);
  if (shellOpen && shells[0]?.key !== current.key) setShells(remember(shells, current));
  const filesOn = showFiles && onItem;
  // The terminal row shows on every page: the item's shell when an item is open, else a home shell.
  const shellOn = shellOpen;
  // Columns left to right, by grid area; the middle (viewer) takes what's left.
  const cols: [string, string][] = [["queue", `${sizes.queue}px`]];
  if (filesOn) cols.push(["files", `${sizes.files}px`]);
  cols.push(["viewer", "minmax(0, 1fr)"]);
  if (chatOpen) cols.push(["chat", `${sizes.chat}px`]);
  // The shell sits under the middle column only; side panels run full height.
  const row = (mid: string) => `"${cols.map(([a]) => (a === "viewer" ? mid : a)).join(" ")}"`;
  const grid = {
    gridTemplateColumns: cols.map(([, w]) => w).join(" "),
    gridTemplateRows: shellOn ? `minmax(0, 1fr) ${sizes.shell}px` : "minmax(0, 1fr)",
    gridTemplateAreas: shellOn ? `${row("viewer")} ${row("shell")}` : row("viewer"),
  };
  const maxSide = Math.max(240, Math.round(window.innerWidth * 0.6));

  return (
    <div className="app">
      <header>
        <strong>Docket</strong>
        <div className="header-actions">
          <button className={onSettings ? "on" : ""} onClick={() => (onSettings ? back() : setPage({ kind: "settings" }))}>
            ⚙ Settings
          </button>
        </div>
      </header>
      <main className="work" style={grid}>
        <Queue
          items={items}
          dockets={dockets.map((d) => d.name)}
          docket={docket}
          onDocket={pickDocket}
          home={onHome}
          onHome={() => setPage({ kind: "home" })}
          selected={page.kind === "item" ? slug : null}
          onSelect={(s) => {
            setSlug(s);
            backToItem();
          }}
        >
          <Sidebar current={page} docket={docketName} onDocket={openDocket} onOpen={setPage} />
        </Queue>
        {onHome ? (
          <div className="page-area">
            {docketName ? (
              <DocketPage key={docketName} name={docketName} items={items} onOpen={setPage} onGone={() => pickDocket(ALL_DOCKETS)} />
            ) : (
              <AllDocketsPage items={items} onDocket={openDocket} onOpen={setPage} />
            )}
          </div>
        ) : page.kind === "settings" ? (
          <div className="page-area">
            <SettingsPage />
          </div>
        ) : page.kind === "source" ? (
          <div className="page-area">
            <SourcePage docket={page.docket} name={page.name} onOpen={setPage} onDocket={openDocket} onGone={back} />
          </div>
        ) : page.kind === "new-docket" ? (
          <div className="page-area">
            <NewDocketPage onCreated={openDocket} onCancel={back} />
          </div>
        ) : item ? (
          <>
            <Viewer
              key={item.slug}
              slug={item.slug}
              tabs={tabs}
              bindingKey={JSON.stringify(item.docket)}
              showFiles={showFiles}
              onToggleFiles={toggleFiles}
              onSelect={onSelect}
            />
          </>
        ) : (
          <div className="placeholder">Pick an item from the queue.</div>
        )}
        {/* One shell per context; the others are hidden, not removed, so they keep running. */}
        {shells.map((sh) => (
          <section key={sh.key} className="shell" data-shell={sh.key} hidden={!shellOpen || sh.key !== current.key}>
            <Term spec={sh.spec} />
          </section>
        ))}
        <Splitter area="queue" edge="right" label="Resize queue" size={sizes.queue} min={200} max={maxSide} onResize={resize("queue")} onDone={saveSizes} />
        {filesOn && (
          <Splitter area="files" edge="right" label="Resize files" size={sizes.files} min={140} max={maxSide} onResize={resize("files")} onDone={saveSizes} />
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
          <Splitter area="chat" edge="left" label="Resize Claude panel" size={sizes.chat} min={280} max={maxSide} onResize={resize("chat")} onDone={saveSizes} />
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
            ) : onHome ? (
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
      <footer>
        <div className="footer-actions">
          <button
            className={shellOpen ? "on" : ""}
            onClick={toggleShell}
            title={shellOpen ? "Hide the terminal" : "Show the terminal"}
          >
            Terminal
          </button>
          <button className={chatOpen ? "on" : ""} onClick={toggleChat} title={chatOpen ? "Hide the Claude panel" : "Show the Claude panel"}>
            Claude
          </button>
        </div>
      </footer>
    </div>
  );
}
