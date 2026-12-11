import { useCallback, useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, effectiveTags, workspaceReady, type DocTab, type Item, type Page, type Workspace } from "./lib/api";
import type { Selection } from "./lib/selection";
import { Queue } from "./Queue";
import { Viewer } from "./Viewer";
import { Term } from "./Term";
import { SourcePage } from "./Sources";
import { WorkspacePage } from "./Workspaces";
import { SettingsChat, SettingsPage, useAgentSession, useSettingsSession } from "./Settings";
import { HomePage } from "./Home";
import { Sidebar } from "./Sidebar";
import { Splitter } from "./Splitter";
import { remember, shellFor, type Shell } from "./lib/shells";
import { ask } from "./lib/ask";
import "./App.css";

/** `owner/name` (lowercase) from `owner/name` or a clone URL, for matching items to git workspaces. */
const repoKey = (r: string) =>
  r
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .slice(-2)
    .join("/")
    .toLowerCase();

/** The ready workspace with a plugin whose repo matches the item's `repo` tag, else "" (item folder). */
function defaultWorkspace(item: Item, workspaces: Workspace[]): string {
  const repo = effectiveTags(item).repo;
  if (!repo) return "";
  const matches = (w: Workspace) => w.plugins.some((p) => p.config.repo && repoKey(p.config.repo) === repoKey(repo));
  return workspaces.find((w) => workspaceReady(w) && matches(w))?.name ?? "";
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
  /** Home and the source and workspace pages all talk to the Docket session, which manages them. */
  const docketCtx = onHome || page.kind === "source" || page.kind === "workspace";
  const docket = useAgentSession(docketCtx, api.openDocketSession);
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
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  /** Workspace picked for an unbound item; "" is the item folder. */
  const [pick, setPick] = useState("");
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

  const loadWorkspaces = useCallback(() => {
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(loadWorkspaces, [loadWorkspaces]);
  useEvent("workspaces-changed", loadWorkspaces);

  // Preselect a matching workspace when switching items or when workspaces change.
  useEffect(() => {
    if (item && !item.workspace) setPick(defaultWorkspace(item, workspaces));
  }, [slug, workspaces]);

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
      .openItem(slug, item?.workspace ? undefined : pick || undefined)
      .then(() => setChat({ state: "live", n: Date.now() }))
      .catch((e) => setChat({ state: "error", msg: String(e) }));
  };

  // End the session and unbind the workspace, so the item can start fresh anywhere.
  const endSession = async () => {
    if (!item) return;
    const b = item.workspace;
    const msg = b
      ? `End this Claude session and take this item out of workspace ${b.name}?\n\n` +
        (b.dirs.length
          ? `This deletes the item's working folders:\n${b.dirs.join("\n")}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`
          : "") +
        "The item's notes are kept. You can then start fresh in any workspace."
      : "End this Claude session? You can then start fresh in any workspace.";
    if (!(await ask(msg, b?.dirs.length ? "End and delete" : "End session"))) return;
    const slug = item.slug;
    try {
      const problems = await api.closeItem(slug);
      if (problems.length && b) {
        // The item is still bound, so End session can retry once the problem is fixed.
        const force = await ask(
          `Claude has stopped, but the item's working folders couldn't be deleted:\n\n${problems.join("\n")}\n\n` +
            `The item stays in workspace ${b.name}, so you can fix this (e.g. enable the plugin under Workspaces) and End session again.\n\n` +
            "Or end anyway and leave the folders on disk?",
          "End anyway",
        );
        if (force) {
          const left = await api.closeItem(slug, true);
          setChat(left.length ? { state: "error", msg: `Ended. These were left on disk: ${b.dirs.join(", ")}` } : { state: "none" });
        } else {
          setChat({ state: "error", msg: `Cleanup failed, item still in ${b.name}: ${problems.join("; ")}` });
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
          {item.state === "closed_at_source" && <span className="badge">closed at source</span>}
          {(item.session || item.workspace) && chat.state !== "opening" && (
            <button className="end-session" onClick={endSession} title="End the session and unbind its workspace">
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
              {!item.workspace && (
                <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Workspace">
                  <option value="">Item folder only</option>
                  {workspaces.filter(workspaceReady).map((w) => (
                    <option key={w.name} value={w.name}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}
              <button className="primary" onClick={openSession}>
                {chat.state === "ended" || item.session ? "Reopen Claude session" : "Start Claude session"}
              </button>
            </div>
          )}
          {item.workspace ? (
            <p className="hint">
              Runs in workspace <strong>{item.workspace.name}</strong> · <code>{item.workspace.cwd}</code>
              {item.workspace.dirs.length > 0 && (
                <>
                  {" "}
                  with access to{" "}
                  {item.workspace.dirs.map((d, i) => (
                    <span key={d}>
                      {i ? ", " : ""}
                      <code>{d}</code>
                    </span>
                  ))}
                </>
              )}
            </p>
          ) : (
            <p className="hint">
              {pick
                ? "The item gets a folder in this workspace, and its plugins prepare what it needs (e.g. a worktree). The item stays in this workspace."
                : "Runs in the item's own folder."}
              {!workspaces.some(workspaceReady) && " Add a workspace with + under Workspaces to work in a repo."}
            </p>
          )}
        </div>
      )}
    </>
  );

  const onSettings = page.kind === "settings";
  const onItem = page.kind === "item" && !!item;
  // The terminal follows the selection. Start (or bring forward) its shell once it's shown.
  const current = shellFor(page, item);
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
          home={onHome}
          onHome={() => setPage({ kind: "home" })}
          selected={page.kind === "item" ? slug : null}
          onSelect={(s) => {
            setSlug(s);
            backToItem();
          }}
        >
          <Sidebar current={page} onOpen={setPage} />
        </Queue>
        {onHome ? (
          <div className="page-area">
            <HomePage items={items} onOpen={setPage} />
          </div>
        ) : page.kind === "settings" ? (
          <div className="page-area">
            <SettingsPage />
          </div>
        ) : page.kind === "source" ? (
          <div className="page-area">
            <SourcePage name={page.name} onOpen={setPage} onGone={back} />
          </div>
        ) : page.kind === "workspace" ? (
          <div className="page-area">
            <WorkspacePage name={page.name} onOpen={setPage} onGone={back} />
          </div>
        ) : item ? (
          <>
            <Viewer
              key={item.slug}
              slug={item.slug}
              tabs={tabs}
              bindingKey={JSON.stringify(item.workspace)}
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
            ) : docketCtx ? (
              <>
                {chatHead("Claude · Docket")}
                <SettingsChat session={docket.session} onRetry={docket.open} onExit={docket.ended} where="Docket" />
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
