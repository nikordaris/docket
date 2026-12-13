import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { sourceDot } from "./lib/dots";
import { ask } from "./lib/ask";
import { useReveal } from "./lib/reveal";
import { removeSource } from "./lib/removeSource";
import { ConfigSummary, NAME_RE, NewFromPlugin } from "./Plugins";

/** The form to make a docket. */
export function NewDocketPage({ onCreated, onCancel }: { onCreated: (name: string) => void; onCancel: () => void }) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="page">
      <h2>New docket</h2>
      <p className="muted">
        A docket is a queue of work items and the place they're worked on. Add sources to fill it, such as the GitHub plugin pointed at a repo,
        and workspaces for where items are worked on, such as a git repo (or several). Each item gets its own folder in the docket, with a
        copy of the item kept up to date and its notes. When you open an item, each workspace prepares what it needs, such as a worktree,
        and Claude starts in the item's folder with access to those. The docket has its own Claude session for managing it.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="review">
        <div className="form">
          <label>
            Name
            <input autoFocus value={newName} placeholder="e.g. docket" onChange={(e) => setNewName(e.target.value.trim())} />
          </label>
        </div>
        {newName && !NAME_RE.test(newName) && <p className="warn">Lowercase letters, digits and dashes, starting with a letter.</p>}
        <div className="review-actions">
          <button
            className="primary"
            disabled={!NAME_RE.test(newName)}
            onClick={() =>
              api
                .createDocket(newName)
                .then(() => onCreated(newName))
                .catch((e) => setError(String(e)))
            }
          >
            Create
          </button>
          <button onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** One docket's page: how its items stand, the sources that fill it and its workspaces. The
 * Claude panel next to it runs the docket's own session. */
export function DocketPage({
  name,
  items,
  onOpen,
  onGone,
}: {
  name: string;
  items: Item[];
  onOpen: (p: Page) => void;
  onGone: () => void;
}) {
  const [dockets, setDockets] = useState<Docket[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [sourcePlugins, setSourcePlugins] = useState<PluginInfo[]>([]);
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The form opens under Workspaces, below the sources: bring it into view.
  const addForm = useReveal<HTMLDivElement>(adding);

  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listPlugins("workspace").then(setPlugins);
    api.listPlugins("source").then(setSourcePlugins);
    api.listSources().then(setSources);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("dockets-changed", load), listen("sources-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  useEffect(() => {
    setError(null);
    setAdding(false);
  }, [name]);

  const hasEnabled = plugins.some((p) => p.enabled);
  const fail = (e: unknown) => setError(String(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.then(load).catch(fail);
  };

  if (dockets === null) return <div className="page" />;
  const w = dockets.find((x) => x.name === name);
  if (!w) {
    return (
      <div className="page">
        <p>This docket no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }

  const mine = sources.filter((s) => s.docket === w.name);
  const here = items.filter((i) => i.docket?.name === w.name);
  const count = (f: (i: Item) => boolean) => here.filter(f).length;
  const stats: [string, number][] = [
    ...STATUSES.map((s): [string, number] => [STATUS_LABEL[s].toLowerCase(), count((i) => i.status === s)]),
    ["with a session", count((i) => !!i.session)],
    // The source closed these but you haven't settled them yet.
    ["closed at source", count((i) => i.sourceState === "closed" && isActive(i.status))],
  ];

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{w.name}</h2>
        <div className="actions">
          <button onClick={() => onOpen({ kind: "source", docket: w.name, name: null })}>Add source</button>
          <button
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            Add workspace
          </button>
          <button
            onClick={async () => {
              if (
                await ask(
                  `Delete docket ${w.name}? This removes every item in it (with notes), its sources, its Claude session, and its folder, including any clones and worktrees.`,
                  "Delete",
                )
              )
                api.deleteDocket(w.name).then(onGone).catch(fail);
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {error && !adding && <p className="error">{error}</p>}
      <p className="muted">Ask Claude here to sort, tag or close out this docket's items, or to set up its sources and workspaces.</p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h3>Sources</h3>
      {mine.length ? (
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Settings</th>
              <th>Status</th>
              <th>Last sync</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {mine.map((s) => (
              <tr key={s.name}>
                <td>
                  <button className="link row-name" onClick={() => onOpen({ kind: "source", docket: w.name, name: s.name })}>
                    <span className={`dot ${sourceDot(s)}`} />
                    <strong>{s.name}</strong>
                  </button>
                  <div className="muted">
                    {sourcePlugins.find((p) => p.id === s.plugin)?.name ?? s.plugin}
                    {s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}
                  </div>
                </td>
                <td className="muted">
                  <ConfigSummary compact config={s.config} fields={sourcePlugins.find((p) => p.id === s.plugin)?.config} />
                </td>
                <td>
                  {!s.pluginReady ? <span className="warn">Plugin off</span> : s.paused ? "Paused" : "Active"}
                  {s.status.lastError && <pre className="error small">{s.status.lastError}</pre>}
                </td>
                <td className="muted">
                  {s.status.lastSync ? new Date(s.status.lastSync * 1000).toLocaleTimeString() : "—"}
                  {s.status.lastReport && (
                    <div>
                      +{s.status.lastReport.added} ~{s.status.lastReport.updated} ✓{s.status.lastReport.closed}
                    </div>
                  )}
                </td>
                <td className="actions">
                  {s.pluginReady && !s.paused && <button onClick={() => run(api.syncNow(w.name, s.name))}>Sync now</button>}
                  <button onClick={() => run(api.setSourcePaused(w.name, s.name, !s.paused))}>{s.paused ? "Resume" : "Pause"}</button>
                  <button
                    onClick={() => run(removeSource(w.name, s.name))}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No sources yet. Add one to fill this docket.</p>
      )}
      <h3>Workspaces</h3>
      {!hasEnabled && !adding && <p className="warn">No workspace plugin is enabled. Review and enable one in Settings to add a repo.</p>}
      {adding && !hasEnabled && (
        <div className="review" ref={addForm}>
          <h3>Add a workspace to {w.name}</h3>
          <p>No workspace plugin is enabled yet. Review and enable one (such as Git repository) in Settings, then add the workspace here.</p>
          <div className="review-actions">
            <button className="primary" onClick={() => onOpen({ kind: "settings" })}>
              Open Settings
            </button>
            <button onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      )}
      {adding && hasEnabled && (
        <div ref={addForm}>
          {error && <p className="error">{error}</p>}
          <NewFromPlugin
            title={`Add a workspace to ${w.name}`}
            plugins={plugins}
            namePlaceholder="e.g. web, api"
            submitLabel="Add"
            onCreate={(n, plugin, config) =>
              api
                .addWorkspacePlugin(w.name, n, plugin, config)
                .then(() => {
                  setAdding(false);
                  load();
                })
                .catch(fail)
            }
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      {w.plugins.length ? (
        <table>
          <thead>
            <tr>
              <th>Plugin</th>
              <th>Settings</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {w.plugins.map((p) => (
              <tr key={p.name}>
                <td>
                  <button className="link row-name" onClick={() => onOpen({ kind: "workspace", docket: w.name, name: p.name })}>
                    <strong>{p.name}</strong>
                  </button>
                  <div className="muted">{plugins.find((x) => x.id === p.plugin)?.name ?? p.plugin}</div>
                </td>
                <td className="muted">
                  <ConfigSummary config={p.config} fields={plugins.find((x) => x.id === p.plugin)?.config} />
                </td>
                <td>
                  {p.status === "ready" ? "Ready" : p.status === "creating" ? "Setting up…" : <span className="error">Failed</span>}
                  {p.error && <pre className="error small">{p.error}</pre>}
                </td>
                <td className="actions">
                  {p.status === "error" && <button onClick={() => run(api.retryWorkspacePlugin(w.name, p.name))}>Retry</button>}
                  {p.status !== "creating" && (
                    <button
                      onClick={async () => {
                        if (await ask(`Remove ${p.name} from ${w.name}? This deletes its folder, including any clones and worktrees.`, "Remove"))
                          run(api.removeWorkspacePlugin(w.name, p.name));
                      }}
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No workspaces yet. Items opened here get a folder for notes and files.</p>
      )}
    </div>
  );
}
