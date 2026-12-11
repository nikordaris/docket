import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type PluginInfo, type Workspace } from "./lib/api";
import { ask } from "./lib/ask";
import { ConfigSummary, NAME_RE, NewFromPlugin } from "./Plugins";

/** One workspace (`name`), or the form to make one (`name: null`). Shown in the queue screen's main area. */
export function WorkspacePage({ name, onOpen, onGone }: { name: string | null; onOpen: (p: Page) => void; onGone: () => void }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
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
          A workspace is a project folder. Add plugins to it, such as a git repo (or several). When you open an item in a workspace, the item gets
          its own folder there, with a copy of the item kept up to date and its notes, and each plugin prepares what the item needs, such as a
          worktree. Claude starts in the item's folder with access to those.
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

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{w.name}</h2>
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
      </div>
      {!hasEnabled && <p className="warn">No workspace plugin is enabled. Review and enable one in Settings to add a repo.</p>}
      {error && <p className="error">{error}</p>}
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
