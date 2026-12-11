import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, effectiveTags, workspaceReady, type DocTab, type Item, type Workspace } from "./lib/api";
import type { Selection } from "./lib/selection";
import { Queue } from "./Queue";
import { Viewer } from "./Viewer";
import { Term } from "./Term";
import { Sources } from "./Sources";
import { Workspaces } from "./Workspaces";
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

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  const [tabs, setTabs] = useState<DocTab[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [chat, setChat] = useState<Chat>({ state: "none" });
  const [screen, setScreen] = useState<"queue" | "sources" | "workspaces">("queue");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  /** Workspace picked for an unbound item; "" is the item folder. */
  const [pick, setPick] = useState("");
  const item = items.find((i) => i.slug === slug) ?? null;
  const [showFiles, setShowFiles] = useState(() => localStorage.getItem("docket.files") === "1");
  const toggleFiles = () =>
    setShowFiles((on) => {
      localStorage.setItem("docket.files", on ? "0" : "1");
      return !on;
    });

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

  return (
    <div className="app">
      <header>
        <strong>Docket</strong>
        <nav>
          {(["queue", "sources", "workspaces"] as const).map((s) => (
            <button key={s} className={screen === s ? "on" : ""} onClick={() => setScreen(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </nav>
      </header>
      {screen === "sources" && <Sources />}
      {screen === "workspaces" && <Workspaces />}
      <main className={`work${showFiles && item ? " with-files" : ""}`} hidden={screen !== "queue"}>
        <Queue items={items} selected={slug} onSelect={setSlug} />
        {item ? (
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
            <section className="chat">
              <div className="chat-head">
                <span className="chat-title">Claude</span>
                {item.state === "closed_at_source" && <span className="badge">closed at source</span>}
                {(item.session || item.workspace) && chat.state !== "opening" && (
                  <button className="end-session" onClick={endSession} title="End the session and unbind its workspace">
                    End session
                  </button>
                )}
              </div>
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
                          {workspaces
                            .filter(workspaceReady)
                            .map((w) => (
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
                      {!workspaces.some(workspaceReady) && " Create a workspace under Workspaces to work in a repo."}
                    </p>
                  )}
                </div>
              )}
            </section>
            <section className="shell">
              <Term key={`shell-${item.slug}-${chat.state === "live" ? 1 : 0}`} spec={{ kind: "shell", slug: item.slug }} />
            </section>
          </>
        ) : (
          <div className="placeholder">Pick an item from the queue.</div>
        )}
      </main>
    </div>
  );
}
