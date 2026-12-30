import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type PluginInfo, type Workspace } from "./lib/api";
import { workspaceDot } from "./lib/dots";
import { titleOf } from "./lib/names";
import { message, removeUnused } from "./lib/remove";
import { useReveal } from "./lib/reveal";
import { StageAgents } from "./Agents";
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

const removeWorkspace = (w: Workspace) =>
  removeUnused("workspace", titleOf(w), w.usedBy, "This deletes its folder: its rules and skills, and any clone in it.", () => api.removeWorkspace(w.name));

/** The events a workspace can handle its own way, by skill (`docs/lifecycle.md`). */
const EVENT_SKILLS = [
  ["on-brief-submitted", "You submit the brief"],
  ["on-plan-changes-requested", "You ask for changes to the plan"],
  ["on-plan-approved", "You approve the plan"],
  ["on-work-changes-requested", "You ask for changes to the work"],
  ["on-work-accepted", "You accept the work"],
];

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
              namePlaceholder="e.g. Web app"
              submitLabel="Add"
              onCreate={(title, plugin, config) => run(api.createWorkspace(title, plugin, config).then(() => setAdding(false)))}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <p className="warn">No workspace plugin is enabled. Review and enable one under Plugins first.</p>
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
                      <strong>{titleOf(w)}</strong>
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

/** One workspace: its plugin, settings, status and what uses it, the agent for each stage, and its files,
 * which open in the editor (`onFile`). */
export function WorkspacePage({ name, onFile, onGone }: { name: string; onFile: (path: string) => void; onGone: () => void }) {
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

  const open = (path: string) => run(api.configFile("workspace", name, path).then(onFile));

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
        <h2>{titleOf(w)}</h2>
        <div className="actions">
          {w.status === "error" && <button onClick={() => run(api.retryWorkspace(w.name))}>Retry</button>}
          <button disabled={editing || (!!w.plugin && !plugin) || w.status === "creating"} onClick={() => setEditing(true)}>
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
      {editing && (plugin || !w.plugin) && (
        <EditConfig
          title={`Edit ${titleOf(w)}`}
          name={titleOf(w)}
          fields={plugin?.config ?? []}
          config={w.config}
          note={plugin && "Its checkout was set up from these settings, so changing them (not its name) deletes it (clones and worktrees included) and sets it up again. Its rules and skills stay. Not while an item in it has a Claude session."}
          onSave={(title, config, changed) =>
            run(
              (title === titleOf(w) ? Promise.resolve() : api.renameWorkspace(w.name, title))
                // Not for a new name alone: it can set the checkout up again.
                .then(() => (changed ? api.updateWorkspaceConfig(w.name, config) : undefined))
                .then(() => setEditing(false)),
            )
          }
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
      <h3>Agents</h3>
      <p className="muted">
        Who handles each stage of an item. With one agent for both, the session that plans also builds. A change counts from the next session.
      </p>
      <StageAgents stages={w.agents} onChange={(stage, agent) => run(api.setWorkspaceAgents(w.name, { [stage]: agent }))} />
      <h3>How Claude works here</h3>
      <p className="muted">
        For every session in this workspace, on top of its agent's own. Docket keeps these in <code>{w.dir}</code>, never in the repo. They can point to
        the repo's own docs.
      </p>
      <dl className="facts">
        <dt>
          <button className="link" onClick={() => open("AGENTS.md")}>
            Instructions
          </button>
        </dt>
        <dd>
          What to know and follow here. More can go in <code>rules/</code>, one topic per file.
        </dd>
        <dt>
          <button className="link" onClick={() => open("settings.json")}>
            Permissions
          </button>
        </dt>
        <dd>Claude Code settings. A rule here wins over the same rule in the agent's.</dd>
      </dl>
      <h3>What happens when…</h3>
      <p className="muted">
        Each opens the skill Claude gets then, starting from Docket's. Other skills can go in <code>skills/</code> too.
      </p>
      <ul>
        {EVENT_SKILLS.map(([skill, when]) => (
          <li key={skill}>
            <button className="link" onClick={() => open(`skills/${skill}/SKILL.md`)}>
              {when}
            </button>
          </li>
        ))}
      </ul>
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
            {titleOf(w)}
          </option>
        ))}
      </select>
    </label>
  );
}
