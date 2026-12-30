import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ask } from "./lib/ask";
import { api, type Page, type PluginInfo, type Workspace } from "./lib/api";
import { workspaceDot } from "./lib/dots";
import { useReveal } from "./lib/reveal";
import { ConfigSummary, EditConfig, NewFromPlugin } from "./Plugins";

/** The workspaces and the plugins they're made from, kept up to date. `null` until loaded. */
function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const load = useCallback(() => {
    api.listWorkspaces().then(setWorkspaces);
    api.listPlugins("workspace").then(setPlugins);
  }, []);
  useEffect(() => {
    load();
    // Sources and items count as uses, and plugins turn on and off.
    const uns = (["dockets-changed", "sources-changed", "items-changed"] as const).map((e) => listen(e, load));
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  return { workspaces, plugins, load };
}

/** Remove a workspace after asking. One in use isn't: the error says what uses it. Resolves to whether
 * it's gone. */
async function removeWorkspace(w: Workspace): Promise<boolean> {
  if (w.usedBy.length) throw new Error(`${w.name} is in use by ${w.usedBy.join(", ")}. Point those elsewhere or end them first.`);
  if (!(await ask(`Remove workspace ${w.name}? This deletes its folder: its rules and skills, and any clone in it.`, "Remove"))) return false;
  await api.removeWorkspace(w.name);
  return true;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Status({ w }: { w: Workspace }) {
  return (
    <>
      {w.status === "ready" ? "Ready" : w.status === "creating" ? "Setting up…" : <span className="error">Failed</span>}
      {w.error && <pre className="error small">{w.error}</pre>}
    </>
  );
}

/** Settings → Workspaces: every workspace, and the form to add one. */
export function WorkspacesSection({ onOpen }: { onOpen: (p: Page) => void }) {
  const { workspaces, plugins, load } = useWorkspaces();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useReveal<HTMLDivElement>(adding);
  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch((e) => setError(message(e)));
  };
  return (
    <>
      <div className="sources-head">
        <h3>Workspaces</h3>
        <div className="actions">
          <button onClick={() => setAdding(true)}>Add workspace</button>
        </div>
      </div>
      <p className="muted">
        A workspace is where items are worked on, such as a git repo, and the instructions, rules and permissions Claude works under there. Sources in
        any docket can use it.
      </p>
      {error && <p className="error">{error}</p>}
      {adding && (
        <div ref={form}>
          {plugins.some((p) => p.enabled) ? (
            <NewFromPlugin
              title="New workspace"
              plugins={plugins}
              namePlaceholder="e.g. web, api"
              submitLabel="Add"
              onCreate={(n, plugin, config) => run(api.createWorkspace(n, plugin, config).then(() => setAdding(false)))}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <p className="warn">No workspace plugin is enabled. Review and enable one below first.</p>
          )}
        </div>
      )}
      {workspaces?.length ? (
        <table>
          <thead>
            <tr>
              <th>Workspace</th>
              <th>Settings</th>
              <th>Status</th>
              <th>Used by</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {workspaces.map((w) => {
              const plugin = plugins.find((p) => p.id === w.plugin);
              return (
                <tr key={w.name}>
                  <td>
                    <button className="link row-name" onClick={() => onOpen({ kind: "workspace", name: w.name })}>
                      <span className={`dot ${workspaceDot(w)}`} />
                      <strong>{w.name}</strong>
                    </button>
                    <div className="muted">{plugin?.name ?? w.plugin ?? "Rules only"}</div>
                  </td>
                  <td className="muted">
                    <ConfigSummary compact config={w.config} fields={plugin?.config} />
                  </td>
                  <td>
                    <Status w={w} />
                  </td>
                  <td className="muted">{w.usedBy.length ? w.usedBy.map((u) => <div key={u}>{u}</div>) : "—"}</td>
                  <td className="actions">
                    {w.status === "error" && <button onClick={() => run(api.retryWorkspace(w.name))}>Retry</button>}
                    <button onClick={() => onOpen({ kind: "workspace", name: w.name })}>Edit</button>
                    {w.status !== "creating" && <button onClick={() => run(removeWorkspace(w))}>Remove</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        workspaces && !adding && <p className="muted">No workspaces yet. Without one, an item is worked on in its own folder of notes and files.</p>
      )}
    </>
  );
}

/** One workspace: its plugin, settings, status and what uses it, with Edit, Retry and Remove. */
export function WorkspacePage({ name, onGone }: { name: string; onGone: () => void }) {
  const { workspaces, plugins, load } = useWorkspaces();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setError(null);
    setEditing(false);
  }, [name]);
  const fail = (e: unknown) => setError(message(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch(fail);
  };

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
  const plugin = plugins.find((p) => p.id === w.plugin);

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{w.name}</h2>
        <div className="actions">
          {w.status === "error" && <button onClick={() => run(api.retryWorkspace(w.name))}>Retry</button>}
          <button disabled={editing || !plugin || w.status === "creating"} onClick={() => setEditing(true)}>
            Edit
          </button>
          {w.status !== "creating" && (
            <button
              onClick={() => {
                setError(null);
                removeWorkspace(w)
                  .then((gone) => gone && onGone())
                  .catch(fail);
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
          note="Its checkout was set up from these settings, so saving new ones deletes it (clones and worktrees included) and sets it up again. Its rules and skills stay. Not while an item in it has a Claude session."
          onSave={(config) => run(api.updateWorkspaceConfig(w.name, config).then(() => setEditing(false)))}
          onCancel={() => setEditing(false)}
        />
      )}
      <dl className="facts">
        <dt>Plugin</dt>
        <dd>{plugin?.name ?? w.plugin ?? "None: it only holds rules and skills"}</dd>
        <dt>Settings</dt>
        <dd>
          <ConfigSummary config={w.config} fields={plugin?.config} />
        </dd>
        <dt>Status</dt>
        <dd>
          <Status w={w} />
        </dd>
        <dt>Used by</dt>
        <dd>{w.usedBy.length ? w.usedBy.map((u) => <div key={u}>{u}</div>) : "Nothing yet. Pick it in a source."}</dd>
      </dl>
      <h3>Rules for Claude here</h3>
      <p className="muted">
        In <code>{w.dir}</code>, which the Files tree shows. All optional.
      </p>
      <dl className="facts">
        <dt>
          <code>AGENTS.md</code>
        </dt>
        <dd>Instructions for every session in this workspace. Say here to follow the repo's own, such as its CLAUDE.md.</dd>
        <dt>
          <code>rules/</code>
        </dt>
        <dd>More instructions, one topic per file.</dd>
        <dt>
          <code>skills/</code>
        </dt>
        <dd>
          Skills its sessions can use. One named <code>on-plan-approved</code>, <code>on-brief-submitted</code> or <code>on-work-accepted</code> replaces
          what Docket does then.
        </dd>
        <dt>
          <code>settings.json</code>
        </dt>
        <dd>Claude Code settings, such as permission rules, on top of the agent's own.</dd>
      </dl>
    </div>
  );
}

/** The field that picks a source's workspace. */
export function WorkspacePicker({ value, onChange }: { value: string | null; onChange: (w: string | null) => void }) {
  const { workspaces } = useWorkspaces();
  return (
    <label>
      Workspace
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">None: each item gets only its own folder</option>
        {workspaces?.map((w) => (
          <option key={w.name} value={w.name}>
            {w.name}
          </option>
        ))}
      </select>
    </label>
  );
}
