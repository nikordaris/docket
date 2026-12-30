import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type SourceInfo, type Workspace } from "./lib/api";
import { titleOf, workspaceOf } from "./lib/names";
import { docketDot, sourceDot } from "./lib/dots";

/** Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it. */
export function AllDocketsPage({ items, onDocket, onOpen }: { items: Item[]; onDocket: (name: string) => void; onOpen: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [dockets, setDockets] = useState<Docket[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listDockets().then(setDockets);
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  const count = (f: (i: Item) => boolean) => items.filter(f).length;
  const stats: [string, number][] = [
    ...STATUSES.map((s): [string, number] => [STATUS_LABEL[s].toLowerCase(), count((i) => i.status === s)]),
    ["with a session", count((i) => !!i.session)],
    // The source closed these but you haven't settled them yet.
    ["closed at source", count((i) => i.sourceState === "closed" && isActive(i.status))],
  ];

  return (
    <div className="page home">
      <h2>All dockets</h2>
      <p className="muted">
        Each docket is a queue filled by its sources, and each source names the workspace its items are worked in. Pick a docket to
        manage it with Claude, or an item in the queue to work on it.
      </p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {dockets.length ? (
        dockets.map((d) => (
          <section key={d.name} className="docket-summary">
            <h3 className="link-head" onClick={() => onDocket(d.name)}>
              <span className={`dot ${docketDot(d.name, sources, workspaces)}`} />
              {titleOf(d)}
              <span className="muted">
                {" "}
                · {count((i) => i.docket?.name === d.name && i.status === "triage")} to triage ·{" "}
                {count((i) => i.docket?.name === d.name && isActive(i.status))} active ·{" "}
                {[...new Set(sources.filter((s) => s.docket === d.name && s.workspace).map(workspaceOf))].join(", ") || "no workspace"}
              </span>
            </h3>
            <ul className="home-list">
              {sources
                .filter((s) => s.docket === d.name)
                .map((s) => (
                  <li key={s.name} onClick={() => onOpen({ kind: "source", docket: d.name, name: s.name })}>
                    <span className={`dot ${sourceDot(s)}`} />
                    {titleOf(s)}
                    <span className="muted">
                      {" "}
                      · {s.plugin}
                      {s.paused ? " · paused" : ""}
                      {s.status.lastError ? ` · ${s.status.lastError}` : ""}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="muted">No dockets yet. Make one with + at the top of the queue.</p>
      )}
    </div>
  );
}
