import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ask } from "./lib/ask";
import { api, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { ConfigSummary, EditConfig, NewFromPlugin } from "./Plugins";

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
  }, [docket, name]);

  const fail = (e: unknown) => setError(String(e));
  const hasEnabled = plugins.some((p) => p.enabled);

  if (name === null) {
    return (
      <div className="page">
        <h2>New source in {docket}</h2>
        <p className="muted">
          A source fills docket {docket} with work items: for example, the GitHub plugin pointed at one repo, turning pull requests waiting for
          your review and issues assigned to you into items. They are in this docket from the start, so opening one needs no choice. Nothing is
          prepared (no worktree, no session) until you open an item.
        </p>
        {error && <p className="error">{error}</p>}
        {hasEnabled ? (
          <NewFromPlugin
            title={`New source in ${docket}`}
            plugins={plugins}
            namePlaceholder="e.g. docket-github"
            onCreate={(n, plugin, config) =>
              api
                .createSource(docket, n, plugin, config)
                .then(() => onOpen({ kind: "source", docket, name: n }))
                .catch(fail)
            }
            onCancel={onGone}
          />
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
          <button disabled={editing || !plugin} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button onClick={() => api.setSourcePaused(docket, s.name, !s.paused).then(load).catch(fail)}>{s.paused ? "Resume" : "Pause"}</button>
          <button
            onClick={async () => {
              if (await ask(`Remove source ${s.name} from ${docket}? Its items stay in the docket.`, "Remove"))
                api.deleteSource(docket, s.name).then(onGone).catch(fail);
            }}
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
          note={s.paused ? "It stays paused." : "It syncs again with the new settings."}
          onSave={(config) =>
            api
              .updateSourceConfig(docket, s.name, config)
              .then(() => {
                setEditing(false);
                load();
              })
              .catch(fail)
          }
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
        <dd>
          {plugin?.name ?? s.plugin}
          {s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}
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
