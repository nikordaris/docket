import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type PluginInfo, type Workspace } from "./lib/api";
import { ask } from "./lib/ask";
import { ConfigSummary, NAME_RE, NewFromPlugin, PluginsTable } from "./Plugins";

/** Workspaces (project folders that items are worked in), the plugins added to each, and the workspace plugins. */
export function Workspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [newName, setNewName] = useState<string | null>(null);
  /** The workspace whose "Add plugin" form is open. */
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listWorkspaces().then(setWorkspaces);
    api.listPlugins("workspace").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    const un = listen("workspaces-changed", load);
    return () => {
      un.then((u) => u());
    };
  }, [load]);

  const hasEnabled = plugins.some((p) => p.enabled);
  const fail = (e: unknown) => setError(String(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.then(load).catch(fail);
  };

  return (
    <div className="workspaces">
      <div className="sources-head">
        <h2>Workspaces</h2>
        <button
          className="primary"
          onClick={() => {
            setError(null);
            setNewName("");
          }}
        >
          New workspace
        </button>
      </div>
      <p className="muted">
        A workspace is a project folder. Add plugins to it, such as a git repo (or several). When you open an item in a workspace, the item gets
        its own folder there, with a copy of the item kept up to date and its notes, and each plugin prepares what the item needs, such as a
        worktree. Claude starts in the item's folder with access to those.
      </p>
      {error && <p className="error">{error}</p>}

      {newName !== null && (
        <div className="review">
          <h3>New workspace</h3>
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
                  .then(() => {
                    setNewName(null);
                    setAdding(newName);
                    load();
                  })
                  .catch(fail)
              }
            >
              Create
            </button>
            <button onClick={() => setNewName(null)}>Cancel</button>
          </div>
        </div>
      )}

      {workspaces.map((w) => (
        <section key={w.name} className="workspace-card">
          <div className="sources-head">
            <h3>{w.name}</h3>
            <button
              disabled={!hasEnabled}
              title={hasEnabled ? "" : "Enable a workspace plugin below first"}
              onClick={() => {
                setError(null);
                setAdding(w.name);
              }}
            >
              Add plugin
            </button>
          </div>
          {adding === w.name && (
            <NewFromPlugin
              title={`Add a plugin to ${w.name}`}
              plugins={plugins}
              namePlaceholder="e.g. web, api"
              submitLabel="Add"
              onCreate={(name, plugin, config) =>
                api
                  .addWorkspacePlugin(w.name, name, plugin, config)
                  .then(() => {
                    setAdding(null);
                    load();
                  })
                  .catch(fail)
              }
              onCancel={() => setAdding(null)}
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
        </section>
      ))}
      {!workspaces.length && <p className="muted">No workspaces yet.</p>}

      <h3>Workspace plugins</h3>
      <PluginsTable
        kind="workspace"
        plugins={plugins}
        enabling="Enabling lets this plugin set up its folder in the workspaces you add it to and prepare directories for each item you open."
        onChange={load}
        onError={setError}
      />
    </div>
  );
}
