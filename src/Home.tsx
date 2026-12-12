import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type SourceInfo } from "./lib/api";
import { docketDot, sourceDot } from "./Sidebar";

/** Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it with
 * its own Claude session. */
export function AllDocketsPage({ items, onDocket, onOpen }: { items: Item[]; onDocket: (name: string) => void; onOpen: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [dockets, setDockets] = useState<Docket[]>([]);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listDockets().then(setDockets);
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
        Each docket is a queue filled by its sources, with workspace plugins for where its items are worked on. Pick a docket to manage it with
        its own Claude session, or an item in the queue to work on it.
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
              <span className={`dot ${docketDot(d)}`} />
              {d.name}
              <span className="muted">
                {" "}
                · {count((i) => i.docket?.name === d.name && i.status === "triage")} to triage ·{" "}
                {count((i) => i.docket?.name === d.name && isActive(i.status))} active ·{" "}
                {d.plugins.map((p) => p.name).join(", ") || "no workspace plugins"}
              </span>
            </h3>
            <ul className="home-list">
              {sources
                .filter((s) => s.docket === d.name)
                .map((s) => (
                  <li key={s.name} onClick={() => onOpen({ kind: "source", docket: d.name, name: s.name })}>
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
          </section>
        ))
      ) : (
        <p className="muted">No dockets yet. Make one with + under Dockets.</p>
      )}
    </div>
  );
}
