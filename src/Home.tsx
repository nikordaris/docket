import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Item, type Page, type SourceInfo, type Workspace } from "./lib/api";
import { sourceDot, workspaceDot } from "./Sidebar";

/** The docket home: what's in the queue and how its sources and workspaces are doing. The Claude
 * panel next to it runs the Docket session, which manages all of this. */
export function HomePage({ items, onOpen }: { items: Item[]; onOpen: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("workspaces-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  const count = (f: (i: Item) => boolean) => items.filter(f).length;
  const stats: [string, number][] = [
    ["open", count((i) => i.state === "open")],
    ["with a session", count((i) => !!i.session)],
    ["closed at source", count((i) => i.state === "closed_at_source")],
    ["done", count((i) => i.state === "done")],
  ];

  return (
    <div className="page home">
      <h2>Docket</h2>
      <p className="muted">
        Ask Claude to sort, tag or close out items, or to set up sources and workspaces. Pick an item in the queue to work on it.
      </p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h3>Sources</h3>
      {sources.length ? (
        <ul className="home-list">
          {sources.map((s) => (
            <li key={s.name} onClick={() => onOpen({ kind: "source", name: s.name })}>
              <span className={`dot ${sourceDot(s)}`} />
              {s.name}
              <span className="muted">
                {" "}
                · {s.plugin}
                {s.paused ? " · paused" : ""}
                {s.status.lastError ? ` · ${s.status.lastError}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No sources yet. Add one with + under Sources, or ask Claude.</p>
      )}
      <h3>Workspaces</h3>
      {workspaces.length ? (
        <ul className="home-list">
          {workspaces.map((w) => (
            <li key={w.name} onClick={() => onOpen({ kind: "workspace", name: w.name })}>
              <span className={`dot ${workspaceDot(w)}`} />
              {w.name}
              <span className="muted"> · {w.plugins.map((p) => p.name).join(", ") || "no plugins"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No workspaces yet. Add one with + under Workspaces, or ask Claude.</p>
      )}
    </div>
  );
}
