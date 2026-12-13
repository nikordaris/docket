import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type PluginInfo, type SourceInfo, type Workspace } from "./lib/api";
import { sourceDot } from "./Sidebar";
import { ask } from "./lib/ask";
import { ConfigSummary, NAME_RE, NewFromPlugin } from "./Plugins";

/** One workspace (`name`), or the form to make one (`name: null`). Shown in the queue screen's main area. */
export function WorkspacePage({ name, onOpen, onGone }: { name: string | null; onOpen: (p: Page) => void; onGone: () => void }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listWorkspaces().then(setWorkspaces);
    api.listPlugins("workspace").then(setPlugins);
    api.listSources().then(setSources);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("workspaces-changed", load), listen("sources-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  useEffect(() => {
    setError(null);
    setAdding(false);
    setNewName("");
  }, [name]);

  const hasEnabled = plugins.some((p) => p.enabled);
  const fail = (e: unknown) => setError(String(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.then(load).catch(fail);
  };

  if (name === null) {
    return (
      <div className="page">
        <h2>New workspace</h2>
        <p className="muted">
          A workspace is a project folder with its own docket. Add sources to it to fill the docket with work items, and plugins such as a git
          repo (or several). Each item gets its own folder in the workspace, with a copy of the item kept up to date and its notes. When you open
          an item, each plugin prepares what it needs, such as a worktree, and Claude starts in the item's folder with access to those.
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
                  .createWorkspace(newName)
                  .then(() => onOpen({ kind: "workspace", name: newName }))
                  .catch(fail)
              }
            >
              Create
            </button>
            <button onClick={onGone}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  if (workspaces === null) return <div className="page" />;
  const w = workspaces.find((x) => x.name === name);
  if (!w) {
    return (
      <div className="page">
        <p>This workspace no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }

  const mine = sources.filter((s) => s.workspace === w.name);

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{w.name}</h2>
        <div className="actions">
          <button onClick={() => onOpen({ kind: "source", workspace: w.name, name: null })}>Add source</button>
          <button
            disabled={!hasEnabled}
            title={hasEnabled ? "" : "Enable a workspace plugin in Settings first"}
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            Add plugin
          </button>
          <button
            onClick={async () => {
              if (
                await ask(
                  `Delete workspace ${w.name}? This removes its docket (every item in it, with notes), its sources, and its folder, including any clones and worktrees.`,
                  "Delete",
                )
              )
                api.deleteWorkspace(w.name).then(onGone).catch(fail);
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <h3>Sources</h3>
      {mine.length ? (
        <ul className="home-list">
          {mine.map((s) => (
            <li key={s.name} onClick={() => onOpen({ kind: "source", workspace: w.name, name: s.name })}>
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
        <p className="muted">No sources yet. Add one to fill this workspace's docket.</p>
      )}
      <h3>Plugins</h3>
      {!hasEnabled && <p className="warn">No workspace plugin is enabled. Review and enable one in Settings to add a repo.</p>}
      {adding && (
        <NewFromPlugin
          title={`Add a plugin to ${w.name}`}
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
        <p className="muted">No plugins yet. Items opened here get a folder for notes and files.</p>
      )}
    </div>
  );
}
