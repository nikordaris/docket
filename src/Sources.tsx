import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ask } from "./lib/ask";
import { api, type PluginInfo, type SourceInfo } from "./lib/api";
import { Term } from "./Term";
import { ConfigSummary, NewFromPlugin, PluginsTable } from "./Plugins";

/** Sources (what feeds the queue), the form to make one, the source plugins, and the Add source plugin session. */
export function Sources() {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState<"no" | "opening" | string>("no");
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

  const fail = (e: unknown) => setError(String(e));
  const hasEnabled = plugins.some((p) => p.enabled);

  return (
    <div className="sources">
      <div className="sources-list">
        <div className="sources-head">
          <h2>Sources</h2>
          <button
            className="primary"
            disabled={!hasEnabled}
            title={hasEnabled ? "" : "Enable a source plugin first"}
            onClick={() => {
              setError(null);
              setCreating(true);
            }}
          >
            New source
          </button>
        </div>
        <p className="muted">
          A source puts work items in the queue: for example, the GitHub plugin pointed at one repo, turning pull requests waiting for your
          review and issues assigned to you into items.
        </p>
        {error && <p className="error">{error}</p>}

        {creating && (
          <NewFromPlugin
            title="New source"
            plugins={plugins}
            namePlaceholder="e.g. docket-github"
            onCreate={(name, plugin, config) =>
              api
                .createSource(name, plugin, config)
                .then(() => {
                  setCreating(false);
                  load();
                })
                .catch(fail)
            }
            onCancel={() => setCreating(false)}
          />
        )}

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
            {sources.map((s) => (
              <tr key={s.name}>
                <td>
                  <strong>{s.name}</strong>
                  <div className="muted">
                    {plugins.find((p) => p.id === s.plugin)?.name ?? s.plugin}
                    {s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}
                  </div>
                </td>
                <td className="muted">
                  <ConfigSummary config={s.config} fields={plugins.find((p) => p.id === s.plugin)?.config} />
                </td>
                <td>
                  {!s.pluginReady ? (
                    <span className="warn">Plugin {s.plugin} is off — review it below</span>
                  ) : s.paused ? (
                    "Paused"
                  ) : (
                    "Active"
                  )}
                  {s.status.lastError && <pre className="error small">{s.status.lastError}</pre>}
                </td>
                <td className="muted">
                  {s.status.lastSync ? new Date(s.status.lastSync * 1000).toLocaleTimeString() : "—"}
                  {s.status.lastReport && ` · +${s.status.lastReport.added} ~${s.status.lastReport.updated} ✓${s.status.lastReport.closed}`}
                </td>
                <td className="actions">
                  {s.pluginReady && !s.paused && <button onClick={() => api.syncNow(s.name).then(load)}>Sync now</button>}
                  <button onClick={() => api.setSourcePaused(s.name, !s.paused).then(load).catch(fail)}>{s.paused ? "Resume" : "Pause"}</button>
                  <button
                    onClick={async () => {
                      if (await ask(`Remove source ${s.name}? Its items stay in the queue.`, "Remove")) api.deleteSource(s.name).then(load).catch(fail);
                    }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {!sources.length && (
              <tr>
                <td colSpan={5} className="muted">
                  No sources yet. Enable a source plugin below, then make a source from it.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="sources-head">
          <h3>Source plugins</h3>
          <button
            disabled={adding === "opening"}
            onClick={() => {
              setAdding("opening");
              setError(null);
              api
                .openAddSource()
                .then(setAdding)
                .catch((e) => {
                  setAdding("no");
                  fail(e);
                });
            }}
          >
            Add source plugin
          </button>
        </div>
        <PluginsTable
          kind="source"
          plugins={plugins}
          enabling="Enabling lets every source made from this plugin run its program on a timer."
          onChange={load}
          onError={setError}
        />
      </div>
      {adding !== "no" && adding !== "opening" && (
        <div className="add-source">
          <div className="chat-head">
            <span className="chat-title">Claude · writing a source plugin in ~/.docket/source-plugins</span>
            <button onClick={() => setAdding("no")}>Close</button>
          </div>
          <Term spec={{ kind: "agent", agent: adding }} onExit={() => setAdding("no")} />
        </div>
      )}
    </div>
  );
}
