import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type PluginInfo, type Workspace } from "./lib/api";
import { ask } from "./lib/ask";
import { docketDot } from "./lib/dots";
import { titleOf, workspaceTitle } from "./lib/names";
import { ConfigSummary, EditConfig, NewFromPlugin } from "./Plugins";

/** The dockets, and the plugins and workspaces they name, kept up to date. `dockets` is `null` until loaded. */
function useDockets() {
  const [dockets, setDockets] = useState<Docket[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listPlugins().then(setPlugins);
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    const un = listen("dockets-changed", load);
    return () => void un.then((f) => f());
  }, [load]);
  return { dockets, plugins, workspaces, load };
}

/** Ask, saying what goes with it, then delete a docket. Resolves to whether it's gone. */
async function deleteDocket(d: Docket): Promise<boolean> {
  const n = (await api.listItems()).filter((i) => i.docket?.name === d.name).length;
  const what = n ? `This deletes its ${n === 1 ? "item" : `${n} items`}, with ${n === 1 ? "its" : "their"} notes and any worktree.` : "It has no items.";
  if (!(await ask(`Delete docket ${titleOf(d)}? ${what} The workspace and its folder stay as they are.`, "Delete"))) return false;
  await api.deleteDocket(d.name);
  return true;
}

const every = (d: Docket) => (d.intervalSeconds ? ` · every ${Math.round(d.intervalSeconds / 60)} min` : "");
const lastSync = (d: Docket) => (d.status.lastSync ? new Date(d.status.lastSync * 1000).toLocaleTimeString() : "—");
const lastReport = ({ status: { lastReport: r } }: Docket) => r && `+${r.added} ~${r.updated} ✓${r.closed}`;

/** The form to add a docket to a workspace. Any name will do; `onCreated` gets the id made from it. */
export function NewDocketPage({ workspace, onCreated, onCancel }: { workspace: string; onCreated: (name: string) => void; onCancel: () => void }) {
  const { plugins, workspaces } = useDockets();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="page">
      <h2>New docket in {workspaceTitle(workspaces, workspace)}</h2>
      <p className="muted">
        A docket is a queue of work items from one place: for example, the GitHub plugin pointed at a repo, bringing in the pull requests waiting for
        your review. Its items are worked on in this workspace's folder. Nothing is prepared, such as a worktree, until you start one.
      </p>
      {error && <p className="error">{error}</p>}
      {plugins?.some((p) => p.enabled) ? (
        <NewFromPlugin
          title="New docket"
          plugins={plugins}
          namePlaceholder="e.g. My reviews"
          onCreate={(title, plugin, config) =>
            api
              .createDocket(workspace, title, plugin, config)
              .then(onCreated)
              .catch((e) => setError(String(e)))
          }
          onCancel={onCancel}
        />
      ) : (
        plugins && <p className="warn">No plugin is enabled. Review and enable one in Settings first.</p>
      )}
    </div>
  );
}

/** One docket's page: how its items stand, where they come from and how the last sync went. The Claude
 * panel next to it shows the orchestrator. */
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
  const { dockets, plugins, workspaces, load } = useDockets();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setError(null);
    setEditing(false);
  }, [name]);

  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch((e) => setError(String(e)));
  };

  if (dockets === null) return <div className="page" />;
  const d = dockets.find((x) => x.name === name);
  if (!d) {
    return (
      <div className="page">
        <p>This docket no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }

  const plugin = plugins?.find((p) => p.id === d.plugin);
  const here = items.filter((i) => i.docket?.name === d.name);
  const count = (f: (i: Item) => boolean) => here.filter(f).length;
  const stats: [string, number][] = [
    ...STATUSES.map((s): [string, number] => [STATUS_LABEL[s].toLowerCase(), count((i) => i.status === s)]),
    ["with a session", count((i) => !!i.session)],
    // The source closed these but you haven't settled them yet.
    ["closed at source", count((i) => i.sourceState === "closed" && isActive(i.status))],
  ];
  const report = lastReport(d);

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{titleOf(d)}</h2>
        <div className="actions">
          {d.pluginReady && !d.paused && <button onClick={() => run(api.syncNow(d.name))}>Sync now</button>}
          <button onClick={() => run(api.setDocketPaused(d.name, !d.paused))}>{d.paused ? "Resume" : "Pause"}</button>
          <button disabled={editing || !plugins} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button onClick={() => run(deleteDocket(d).then((gone) => gone && onGone()))}>Delete</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {editing && (
        <EditConfig
          title={`Edit ${titleOf(d)}`}
          name={titleOf(d)}
          // Without its plugin, there's only the name to change.
          fields={plugin?.config ?? []}
          config={d.config}
          plugin={plugin?.enabled ? plugin.id : undefined}
          note={d.paused ? "It stays paused." : "It syncs again if you change its settings."}
          onSave={(title, config, changed) =>
            run(api.updateDocket(d.name, title === titleOf(d) ? null : title, changed ? config : {}).then(() => setEditing(false)))
          }
          onCancel={() => setEditing(false)}
        />
      )}
      <p className="muted">Ask Claude here to sort, tag or close out this docket's items, or to change what it brings in.</p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <dl className="facts">
        <dt>Workspace</dt>
        <dd>
          <button className="link" onClick={() => onOpen({ kind: "workspace", name: d.workspace })}>
            {workspaceTitle(workspaces, d.workspace)}
          </button>
        </dd>
        <dt>Plugin</dt>
        <dd>
          {plugin?.name ?? d.plugin}
          {every(d)}
        </dd>
        <dt>Settings</dt>
        <dd>
          <ConfigSummary config={d.config} fields={plugin?.config} />
        </dd>
        <dt>Status</dt>
        <dd>
          {!d.pluginReady ? <span className="warn">Plugin {d.plugin} is off. Review it in Settings.</span> : d.paused ? "Paused" : "Active"}
          {d.status.lastError && <pre className="error small">{d.status.lastError}</pre>}
        </dd>
        <dt>Last sync</dt>
        <dd>
          {lastSync(d)}
          {report && ` · ${report}`}
        </dd>
      </dl>
    </div>
  );
}

/** A workspace's dockets, with their settings and state. */
export function DocketsTable({ workspace, onOpen }: { workspace: string; onOpen: (p: Page) => void }) {
  const { dockets, plugins, load } = useDockets();
  const [error, setError] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch((e) => setError(String(e)));
  };
  const mine = dockets?.filter((d) => d.workspace === workspace);
  return (
    <>
      <div className="sources-head">
        <h3>Dockets</h3>
        <div className="actions">
          <button onClick={() => onOpen({ kind: "new-docket", workspace })}>Add docket</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {mine?.length ? (
        <table>
          <thead>
            <tr>
              <th>Docket</th>
              <th>Settings</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {mine.map((d) => {
              const plugin = plugins?.find((p) => p.id === d.plugin);
              return (
                <tr key={d.name}>
                  <td>
                    <button className="link row-name" onClick={() => onOpen({ kind: "docket", name: d.name })}>
                      <span className={`dot ${docketDot(d)}`} />
                      <strong>{titleOf(d)}</strong>
                    </button>
                    <div className="muted">
                      {plugin?.name ?? d.plugin}
                      {every(d)}
                    </div>
                  </td>
                  <td className="muted">
                    <ConfigSummary compact config={d.config} fields={plugin?.config} />
                  </td>
                  <td>
                    {!d.pluginReady ? <span className="warn">Plugin off</span> : d.paused ? "Paused" : "Active"}
                    {d.status.lastSync && (
                      <div className="muted" title="Last sync">
                        {[lastSync(d), lastReport(d)].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    {d.status.lastError && <pre className="error small">{d.status.lastError}</pre>}
                  </td>
                  <td className="actions wrap">
                    {d.pluginReady && !d.paused && <button onClick={() => run(api.syncNow(d.name))}>Sync now</button>}
                    <button onClick={() => run(api.setDocketPaused(d.name, !d.paused))}>{d.paused ? "Resume" : "Pause"}</button>
                    <button onClick={() => run(deleteDocket(d))}>Delete</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        mine && <p className="muted">No dockets yet. Add one to bring in work items.</p>
      )}
    </>
  );
}
