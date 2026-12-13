import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ask } from "./lib/ask";
import { api, type Docket, type PluginInfo } from "./lib/api";
import { ConfigSummary, EditConfig } from "./Plugins";

/** One of a docket's workspaces: its plugin, settings and status, with Edit, Retry and Remove. */
export function WorkspacePage({
  docket,
  name,
  onDocket,
  onGone,
}: {
  docket: string;
  name: string;
  /** Show the docket's own page. */
  onDocket: (name: string) => void;
  onGone: () => void;
}) {
  const [dockets, setDockets] = useState<Docket[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listPlugins("workspace").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    const un = listen("dockets-changed", load);
    return () => {
      un.then((u) => u());
    };
  }, [load]);
  useEffect(() => {
    setError(null);
    setEditing(false);
  }, [docket, name]);

  const fail = (e: unknown) => setError(String(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch(fail);
  };

  if (dockets === null) return <div className="page" />;
  const w = dockets.find((d) => d.name === docket)?.plugins.find((p) => p.name === name);
  if (!w) {
    return (
      <div className="page">
        <p>This workspace no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }
  const plugin = plugins.find((p) => p.id === w.plugin);

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{w.name}</h2>
        <div className="actions">
          {w.status === "error" && <button onClick={() => run(api.retryWorkspacePlugin(docket, w.name))}>Retry</button>}
          <button disabled={editing || !plugin || w.status === "creating"} onClick={() => setEditing(true)}>
            Edit
          </button>
          {w.status !== "creating" && (
            <button
              onClick={async () => {
                if (await ask(`Remove ${w.name} from ${docket}? This deletes its folder, including any clones and worktrees.`, "Remove"))
                  api.removeWorkspacePlugin(docket, w.name).then(onGone).catch(fail);
              }}
            >
              Remove
            </button>
          )}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {editing && plugin && (
        <EditConfig
          title={`Edit ${w.name}`}
          fields={plugin.config}
          config={w.config}
          note="Its folder was set up from these settings, so saving new ones deletes it (clones and worktrees included) and sets it up again. Not while an item in this docket has a Claude session."
          onSave={(config) => run(api.updateWorkspaceConfig(docket, w.name, config).then(() => setEditing(false)))}
          onCancel={() => setEditing(false)}
        />
      )}
      <dl className="facts">
        <dt>Docket</dt>
        <dd>
          <button className="link" onClick={() => onDocket(docket)}>
            {docket}
          </button>
        </dd>
        <dt>Plugin</dt>
        <dd>{plugin?.name ?? w.plugin}</dd>
        <dt>Settings</dt>
        <dd>
          <ConfigSummary config={w.config} fields={plugin?.config} />
        </dd>
        <dt>Status</dt>
        <dd>
          {w.status === "ready" ? "Ready" : w.status === "creating" ? "Setting up…" : <span className="error">Failed</span>}
          {w.error && <pre className="error small">{w.error}</pre>}
        </dd>
      </dl>
    </div>
  );
}
