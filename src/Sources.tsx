import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { removeSource } from "./lib/removeSource";
import { api, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { ConfigSummary, EditConfig, NewFromPlugin } from "./Plugins";
import { WorkspacePicker } from "./Workspaces";

/** One of a docket's sources (`name`), or the form to add one to it (`name: null`). Shown in the queue
 * screen's main area. */
export function SourcePage({
  docket,
  name,
  onOpen,
  onDocket,
  onGone,
}: {
  docket: string;
  name: string | null;
  onOpen: (p: Page) => void;
  /** Show the docket's own page. */
  onDocket: (name: string) => void;
  onGone: () => void;
}) {
  const [sources, setSources] = useState<SourceInfo[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** The workspace picked in the form that's open. */
  const [workspace, setWorkspace] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listPlugins("source").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    const un = listen("sources-changed", load);
    return () => {
      un.then((u) => u());
    };
  }, [load]);
  useEffect(() => {
    setError(null);
    setEditing(false);
    setWorkspace(null);
  }, [docket, name]);

  const fail = (e: unknown) => setError(String(e));
  const hasEnabled = plugins.some((p) => p.enabled);

  if (name === null) {
    return (
      <div className="page">
        <h2>New source in {docket}</h2>
        <p className="muted">
          A source fills docket {docket} with work items: for example, the GitHub plugin pointed at one repo, turning pull requests waiting for
          your review and issues assigned to you into items. They are worked on in the workspace you pick, such as that repo. Nothing is prepared
          (no worktree, no session) until you open an item.
        </p>
        {error && <p className="error">{error}</p>}
        {hasEnabled ? (
          <NewFromPlugin
            title={`New source in ${docket}`}
            plugins={plugins}
            namePlaceholder="e.g. docket-github"
            onCreate={(n, plugin, config) =>
              api
                .createSource(docket, n, plugin, config, workspace)
                .then(() => onOpen({ kind: "source", docket, name: n }))
                .catch(fail)
            }
            onCancel={onGone}
          >
            <WorkspacePicker value={workspace} onChange={setWorkspace} />
          </NewFromPlugin>
        ) : (
          <p className="warn">No source plugin is enabled. Review and enable one in Settings first.</p>
        )}
      </div>
    );
  }

  if (sources === null) return <div className="page" />;
  const s = sources.find((x) => x.docket === docket && x.name === name);
  if (!s) {
    return (
      <div className="page">
        <p>This source no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }
  const plugin = plugins.find((p) => p.id === s.plugin);

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{s.name}</h2>
        <div className="actions">
          {s.pluginReady && !s.paused && <button onClick={() => api.syncNow(docket, s.name).then(load).catch(fail)}>Sync now</button>}
          <button
            disabled={editing || !plugin}
            onClick={() => {
              setWorkspace(s.workspace);
              setEditing(true);
            }}
          >
            Edit
          </button>
          <button onClick={() => api.setSourcePaused(docket, s.name, !s.paused).then(load).catch(fail)}>{s.paused ? "Resume" : "Pause"}</button>
          <button
            onClick={() =>
              removeSource(docket, s.name)
                .then((done) => done && onGone())
                .catch(fail)
            }
          >
            Remove
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {editing && plugin && (
        <EditConfig
          title={`Edit ${s.name}`}
          fields={plugin.config}
          config={s.config}
          note={`${s.paused ? "It stays paused." : "It syncs again with the new settings."} Items you've already opened stay in the workspace they were opened in.`}
          onSave={(config) =>
            (workspace === s.workspace ? Promise.resolve() : api.setSourceWorkspace(docket, s.name, workspace))
              .then(() => api.updateSourceConfig(docket, s.name, config))
              .then(() => {
                setEditing(false);
                load();
              })
              .catch(fail)
          }
          onCancel={() => setEditing(false)}
        >
          <WorkspacePicker value={workspace} onChange={setWorkspace} />
        </EditConfig>
      )}
      <dl className="facts">
        <dt>Docket</dt>
        <dd>
          <button className="link" onClick={() => onDocket(docket)}>
            {docket}
          </button>
        </dd>
        <dt>Plugin</dt>
        <dd>
          {plugin?.name ?? s.plugin}
          {s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}
        </dd>
        <dt>Workspace</dt>
        <dd>
          {s.workspace ? (
            <button className="link" onClick={() => onOpen({ kind: "workspace", name: s.workspace! })}>
              {s.workspace}
            </button>
          ) : (
            "None"
          )}
        </dd>
        <dt>Settings</dt>
        <dd>
          <ConfigSummary config={s.config} fields={plugin?.config} />
        </dd>
        <dt>Status</dt>
        <dd>
          {!s.pluginReady ? (
            <span className="warn">Plugin {s.plugin} is off. Review it in Settings.</span>
          ) : s.paused ? (
            "Paused"
          ) : (
            "Active"
          )}
          {s.status.lastError && <pre className="error small">{s.status.lastError}</pre>}
        </dd>
        <dt>Last sync</dt>
        <dd>
          {s.status.lastSync ? new Date(s.status.lastSync * 1000).toLocaleTimeString() : "—"}
          {s.status.lastReport && ` · +${s.status.lastReport.added} ~${s.status.lastReport.updated} ✓${s.status.lastReport.closed}`}
        </dd>
      </dl>
    </div>
  );
}
