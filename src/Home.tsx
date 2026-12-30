import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type Workspace } from "./lib/api";
import { titleOf } from "./lib/names";
import { docketDot, workspaceDot } from "./lib/dots";

/** Every workspace and its dockets at a glance: what's in each and how it's syncing. Pick one to manage it. */
export function AllDocketsPage({ items, onOpen }: { items: Item[]; onOpen: (p: Page) => void }) {
  const [dockets, setDockets] = useState<Docket[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    const un = listen("dockets-changed", load);
    return () => void un.then((f) => f());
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
        A workspace is a folder of yours, such as a git repo. Its dockets bring in the items to work on there, such as a repo's pull requests. Pick a
        docket to manage it with Claude, or an item in the queue to work on it.
      </p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {workspaces?.map((w) => {
        const mine = dockets.filter((d) => d.workspace === w.name);
        return (
          <section key={w.name} className="docket-summary">
            <h3 className="link-head" onClick={() => onOpen({ kind: "workspace", name: w.name })}>
              <span className={`dot ${workspaceDot(w)}`} />
              {titleOf(w)}
              <span className="muted"> · {w.problem ?? w.folder}</span>
            </h3>
            <ul className="home-list">
              {mine.map((d) => (
                <li key={d.name} onClick={() => onOpen({ kind: "docket", name: d.name })}>
                  <span className={`dot ${docketDot(d)}`} />
                  {titleOf(d)}
                  <span className="muted">
                    {" "}
                    · {count((i) => i.docket?.name === d.name && i.status === "triage")} to triage ·{" "}
                    {count((i) => i.docket?.name === d.name && isActive(i.status))} active
                    {d.paused ? " · paused" : ""}
                    {d.status.lastError ? ` · ${d.status.lastError}` : ""}
                  </span>
                </li>
              ))}
              {!mine.length && <li onClick={() => onOpen({ kind: "new-docket", workspace: w.name })}>Add a docket to bring in items</li>}
            </ul>
          </section>
        );
      })}
      {workspaces?.length === 0 && (
        <p>
          <button className="primary" onClick={() => onOpen({ kind: "new-workspace" })}>
            Add a workspace
          </button>
        </p>
      )}
    </div>
  );
}
