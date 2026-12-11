import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ask } from "./lib/ask";
import { api, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { ConfigSummary, NewFromPlugin } from "./Plugins";

/** One source (`name`), or the form to make one (`name: null`). Shown in the queue screen's main area. */
export function SourcePage({ name, onOpen, onGone }: { name: string | null; onOpen: (p: Page) => void; onGone: () => void }) {
  const [sources, setSources] = useState<SourceInfo[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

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
  useEffect(() => setError(null), [name]);

  const fail = (e: unknown) => setError(String(e));
  const hasEnabled = plugins.some((p) => p.enabled);

  if (name === null) {
    return (
      <div className="page">
        <h2>New source</h2>
        <p className="muted">
          A source puts work items in the queue: for example, the GitHub plugin pointed at one repo, turning pull requests waiting for your
          review and issues assigned to you into items.
        </p>
        {error && <p className="error">{error}</p>}
        {hasEnabled ? (
          <NewFromPlugin
            title="New source"
            plugins={plugins}
            namePlaceholder="e.g. docket-github"
            onCreate={(n, plugin, config) =>
              api
                .createSource(n, plugin, config)
                .then(() => onOpen({ kind: "source", name: n }))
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
  const s = sources.find((x) => x.name === name);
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
          {s.pluginReady && !s.paused && <button onClick={() => api.syncNow(s.name).then(load).catch(fail)}>Sync now</button>}
          <button onClick={() => api.setSourcePaused(s.name, !s.paused).then(load).catch(fail)}>{s.paused ? "Resume" : "Pause"}</button>
          <button
            onClick={async () => {
              if (await ask(`Remove source ${s.name}? Its items stay in the queue.`, "Remove"))
                api.deleteSource(s.name).then(onGone).catch(fail);
            }}
          >
            Remove
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <dl className="facts">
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
