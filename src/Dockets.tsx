import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { sourceDot } from "./Sidebar";
import { ask } from "./lib/ask";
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
        and workspace plugins for where items are worked on, such as a git repo (or several). Each item gets its own folder in the docket, with a
        copy of the item kept up to date and its notes. When you open an item, each workspace plugin prepares what it needs, such as a worktree,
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

/** One docket's page: how its items stand, the sources that fill it and its workspace plugins. The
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
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listPlugins("workspace").then(setPlugins);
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
            disabled={!hasEnabled}
            title={hasEnabled ? "" : "Enable a workspace plugin in Settings first"}
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            Add workspace plugin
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
      {error && <p className="error">{error}</p>}
      <p className="muted">Ask Claude here to sort, tag or close out this docket's items, or to set up its sources and workspace plugins.</p>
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
        <ul className="home-list">
          {mine.map((s) => (
            <li key={s.name} onClick={() => onOpen({ kind: "source", docket: w.name, name: s.name })}>
              <span className={`dot ${sourceDot(s)}`} />
              {s.name}
              <span className="muted">
                {" "}
                · {s.plugin}
                {s.paused ? " · paused" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No sources yet. Add one to fill this docket.</p>
      )}
      <h3>Workspace plugins</h3>
      {!hasEnabled && <p className="warn">No workspace plugin is enabled. Review and enable one in Settings to add a repo.</p>}
      {adding && (
        <NewFromPlugin
          title={`Add a workspace plugin to ${w.name}`}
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
                  <strong>{p.name}</strong>
                  <div className="muted">{p.plugin}</div>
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
        <p className="muted">No workspace plugins yet. Items opened here get a folder for notes and files.</p>
      )}
    </div>
  );
}
