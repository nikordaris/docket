import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type DocTab, type Item } from "./lib/api";
import type { Selection } from "./lib/selection";
import { Queue } from "./Queue";
import { Viewer } from "./Viewer";
import { Term } from "./Term";
import { Sources } from "./Sources";
import { Settings } from "./Settings";
import "./App.css";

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
  const [screen, setScreen] = useState<"queue" | "sources" | "settings">("queue");
  const item = items.find((i) => i.slug === slug) ?? null;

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

  const onSelect = (s: Selection) => {
    if (!slug) return;
    api.saveSelection(slug, s).then(() => setSelection(s));
  };

  return (
    <div className="app">
      <header>
        <strong>Docket</strong>
        <nav>
          {(["queue", "sources", "settings"] as const).map((s) => (
            <button key={s} className={screen === s ? "on" : ""} onClick={() => setScreen(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </nav>
      </header>
      {screen === "sources" && <Sources />}
      {screen === "settings" && <Settings />}
      <main className="work" hidden={screen !== "queue"}>
        <Queue items={items} selected={slug} onSelect={setSlug} />
        {item ? (
          <>
            <Viewer key={item.slug} tabs={tabs} onSelect={onSelect} />
            <section className="chat">
              <div className="chat-head">
                <span className="chat-title">Claude</span>
                {item.state === "closed_at_source" && <span className="badge">closed at source</span>}
              </div>
              {selection && (
                <div className="chip" title={selection.text}>
                  <span>
                    Highlight{selection.heading ? ` · ${selection.heading}` : ""}: “{selection.text.slice(0, 80)}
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
                    <button className="primary" onClick={openSession}>
                      {chat.state === "ended" || item.session ? "Reopen Claude session" : "Start Claude session"}
                    </button>
                  )}
                  {item.tags.repo && <p className="hint">Runs in a git worktree of {item.tags.repo}{item.tags.pr ? ` at PR #${item.tags.pr}` : ""}.</p>}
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
