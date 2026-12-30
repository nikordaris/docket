import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { removeSource } from "./lib/removeSource";
import { api, type Page, type Docket, type PluginInfo, type SourceInfo } from "./lib/api";
import { sourceDot } from "./lib/dots";
import { docketTitle, titleOf, workspaceOf } from "./lib/names";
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
  const [dockets, setDockets] = useState<Docket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** The workspace picked in the form that's open. */
  const [workspace, setWorkspace] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listDockets().then(setDockets);
    api.listPlugins("source").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    // Dockets and workspaces can be renamed.
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  useEffect(() => {
    setError(null);
    setEditing(false);
    setWorkspace(null);
  }, [docket, name]);

  const fail = (e: unknown) => setError(String(e));
  const docketName = docketTitle(dockets, docket);
  const hasEnabled = plugins.some((p) => p.enabled);

  if (name === null) {
    return (
      <div className="page">
        <h2>New source in {docketName}</h2>
        <p className="muted">
          A source fills docket {docketName} with work items: for example, the GitHub plugin pointed at one repo, turning pull requests waiting for
          your review and issues assigned to you into items. They are worked on in the workspace you pick, such as that repo. Nothing is prepared
          (no worktree, no session) until you open an item.
        </p>
        {error && <p className="error">{error}</p>}
        {hasEnabled ? (
          <NewFromPlugin
            title={`New source in ${docketName}`}
            plugins={plugins}
            namePlaceholder="e.g. My GitHub PRs"
            onCreate={(title, plugin, config) =>
              api
                .createSource(docket, title, plugin, config, workspace)
                .then((created) => onOpen({ kind: "source", docket, name: created }))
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
        <h2>{titleOf(s)}</h2>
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
              removeSource(s)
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
          title={`Edit ${titleOf(s)}`}
          name={titleOf(s)}
          fields={plugin.config}
          config={s.config}
          note={`${s.paused ? "It stays paused." : "It syncs again with the new settings."} Items you've already opened stay in the workspace they were opened in.`}
          onSave={(title, config) =>
            (title === titleOf(s) ? Promise.resolve() : api.renameSource(docket, s.name, title))
              .then(() => (workspace === s.workspace ? undefined : api.setSourceWorkspace(docket, s.name, workspace)))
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
            {docketName}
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
              {workspaceOf(s)}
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

/** Sources with their settings, workspace and state. `showDocket` adds the docket each one fills. */
export function SourcesTable({
  sources,
  plugins,
  showDocket = false,
  onOpen,
  run,
}: {
  sources: SourceInfo[];
  plugins: PluginInfo[];
  showDocket?: boolean;
  onOpen: (p: Page) => void;
  /** Do something, then load again; says what went wrong. */
  run: (p: Promise<unknown>) => void;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Source</th>
          <th>Settings</th>
          <th>Workspace</th>
          <th>Status</th>
          {!showDocket && <th>Last sync</th>}
          <th />
        </tr>
      </thead>
      <tbody>
        {sources.map((s) => {
          const plugin = plugins.find((p) => p.id === s.plugin);
          const page: Page = { kind: "source", docket: s.docket, name: s.name };
          return (
            <tr key={`${s.docket}/${s.name}`}>
              <td>
                <button className="link row-name" onClick={() => onOpen(page)}>
                  <span className={`dot ${sourceDot(s)}`} />
                  <strong>{titleOf(s)}</strong>
                </button>
                <div className="muted">
                  {showDocket && `in ${s.docketTitle ?? s.docket} · `}
                  {plugin?.name ?? s.plugin}
                  {!showDocket && s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}
                </div>
              </td>
              <td className="muted">
                <ConfigSummary compact config={s.config} fields={plugin?.config} />
              </td>
              <td>
                {s.workspace ? (
                  <button className="link" onClick={() => onOpen({ kind: "workspace", name: s.workspace! })}>
                    {workspaceOf(s)}
                  </button>
                ) : (
                  <span className="muted">None</span>
                )}
              </td>
              <td>
                {!s.pluginReady ? <span className="warn">Plugin off</span> : s.paused ? "Paused" : "Active"}
                {s.status.lastError && <pre className="error small">{s.status.lastError}</pre>}
              </td>
              {!showDocket && (
                <td className="muted">
                  {s.status.lastSync ? new Date(s.status.lastSync * 1000).toLocaleTimeString() : "—"}
                  {s.status.lastReport && (
                    <div>
                      +{s.status.lastReport.added} ~{s.status.lastReport.updated} ✓{s.status.lastReport.closed}
                    </div>
                  )}
                </td>
              )}
              <td className="actions">
                {showDocket ? (
                  <button onClick={() => onOpen(page)}>Edit</button>
                ) : (
                  <>
                    {s.pluginReady && !s.paused && <button onClick={() => run(api.syncNow(s.docket, s.name))}>Sync now</button>}
                    <button onClick={() => run(api.setSourcePaused(s.docket, s.name, !s.paused))}>{s.paused ? "Resume" : "Pause"}</button>
                  </>
                )}
                <button onClick={() => run(removeSource(s))}>Remove</button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Settings → Docket sources: every docket's sources. Adding one starts by picking its docket. */
export function SourcesSection({ onOpen }: { onOpen: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[] | null>(null);
  const [dockets, setDockets] = useState<Docket[]>([]);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listDockets().then(setDockets);
    api.listPlugins("source").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.then(load).catch((e) => setError(String(e)));
  };
  return (
    <>
      <div className="sources-head">
        <h3>Docket sources</h3>
        <div className="actions">
          {dockets.length ? (
            <select aria-label="Add source" value="" onChange={(e) => onOpen({ kind: "source", docket: e.target.value, name: null })}>
              <option value="" disabled>
                Add source to…
              </option>
              {dockets.map((d) => (
                <option key={d.name} value={d.name}>
                  {titleOf(d)}
                </option>
              ))}
            </select>
          ) : (
            <button onClick={() => onOpen({ kind: "new-docket" })}>New docket</button>
          )}
        </div>
      </div>
      <p className="muted">
        A source fills a docket with work items from a service, using a source plugin, and says which workspace they're worked in.
      </p>
      {error && <p className="error">{error}</p>}
      {sources?.length ? (
        <SourcesTable showDocket sources={sources} plugins={plugins} onOpen={onOpen} run={run} />
      ) : (
        sources && <p className="muted">{dockets.length ? "No sources yet." : "No dockets yet. Make one, then add a source to it."}</p>
      )}
    </>
  );
}
