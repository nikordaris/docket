import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type Workspace } from "./lib/api";
import { pickFolder } from "./lib/ask";
import { workspaceDot } from "./lib/dots";
import { MAX_TITLE, titleOf } from "./lib/names";
import { message, removeUnused } from "./lib/remove";
import { useReveal } from "./lib/reveal";
import { AgentPicker } from "./Agents";

/** The workspaces, kept up to date. `null` until loaded. */
function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const load = useCallback(() => {
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    // Sources and items count as uses.
    const uns = (["dockets-changed", "sources-changed", "items-changed"] as const).map((e) => listen(e, load));
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  return { workspaces, load };
}

const removeWorkspace = (w: Workspace) =>
  removeUnused("workspace", titleOf(w), w.usedBy, `This deletes its instructions, permissions, rules and skills from Docket. ${w.folder} stays as it is.`, () => api.removeWorkspace(w.name));

/** The events a workspace can handle its own way, by skill (`docs/lifecycle.md`). */
const EVENT_SKILLS = [
  ["on-brief-submitted", "You submit the brief"],
  ["on-plan-changes-requested", "You ask for changes to the plan"],
  ["on-plan-approved", "You approve the plan"],
  ["on-work-changes-requested", "You ask for changes to the work"],
  ["on-work-accepted", "You accept the work"],
];

/** The agent that works on its items. */
const agentOf = (w: Workspace) => w.agents.build ?? "build";

/** A workspace's name, folder and agent, to add one or change it (`workspace`). */
function WorkspaceForm(props: {
  workspace?: Workspace;
  onSave: (title: string, folder: string, agent: string) => Promise<unknown>;
  onCancel: () => void;
}) {
  const w = props.workspace;
  const [name, setName] = useState(w ? titleOf(w) : "");
  const [folder, setFolder] = useState(w?.folder ?? "");
  const [agent, setAgent] = useState(w ? agentOf(w) : "build");
  const [busy, setBusy] = useState(false);
  const choose = async () => {
    const picked = await pickFolder(folder);
    if (!picked) return;
    setFolder(picked);
    // Most are called what their folder is.
    if (!name.trim()) setName(picked.split("/").pop() ?? "");
  };
  return (
    <div className="review">
      <h3>{w ? `Edit ${titleOf(w)}` : "New workspace"}</h3>
      <div className="form">
        <span>Folder</span>
        <div className="folder-field">
          <input aria-label="Folder" value={folder} placeholder="e.g. ~/work/web-app" onChange={(e) => setFolder(e.target.value)} />
          <button onClick={() => void choose()}>Choose…</button>
        </div>
        <label>
          Name
          <input value={name} maxLength={MAX_TITLE} placeholder="e.g. Web app" onChange={(e) => setName(e.target.value)} />
        </label>
        <AgentPicker value={agent} onChange={setAgent} />
      </div>
      <p className="muted">
        {w
          ? "A new folder counts from the next item you open, and can't be set while one is open. A new agent counts from the next session."
          : "Claude can change files in this folder. If it's a git repo, each item gets its own worktree, and your checkout stays as it is."}
      </p>
      <div className="review-actions">
        <button
          className="primary"
          disabled={busy || !name.trim() || !folder.trim()}
          onClick={() => {
            setBusy(true);
            void props.onSave(name.trim(), folder.trim(), agent).finally(() => setBusy(false));
          }}
        >
          {w ? "Save" : "Add"}
        </button>
        <button onClick={props.onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** Settings → Workspaces: every workspace, and the form to add one. */
export function WorkspacesSection({ onOpen }: { onOpen: (p: Page) => void }) {
  const { workspaces, load } = useWorkspaces();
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
        A workspace is a folder where items are worked on, such as a git repo, with the agent that works on them and the instructions, rules and
        permissions it works under. Sources in any docket can use it.
      </p>
      {error && <p className="error">{error}</p>}
      {adding && (
        <div ref={form}>
          <WorkspaceForm
            onSave={(title, folder, agent) =>
              run(
                api
                  .createWorkspace(title, folder)
                  // A new one already has Docket's.
                  .then((name) => (agent === "build" ? undefined : api.setWorkspaceAgent(name, agent)))
                  .then(() => setAdding(false)),
              )
            }
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      {workspaces?.length ? (
        <table>
          <thead>
            <tr>
              <th>Workspace</th>
              <th>Agent</th>
              <th>Used by</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {workspaces.map((w) => (
              <tr key={w.name}>
                <td>
                  <button className="link row-name" onClick={() => onOpen({ kind: "workspace", name: w.name })}>
                    <span className={`dot ${workspaceDot(w)}`} />
                    <strong>{titleOf(w)}</strong>
                  </button>
                  <div className="muted">{w.folder}</div>
                  {w.problem && <div className="error small">{w.problem}</div>}
                </td>
                <td className="muted">{agentOf(w)}</td>
                <td className="muted">{w.usedBy.length ? w.usedBy.map((u) => <div key={u}>{u}</div>) : "—"}</td>
                <td className="actions">
                  <button onClick={() => onOpen({ kind: "workspace", name: w.name })}>Edit</button>
                  <button onClick={() => run(removeWorkspace(w))}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        workspaces && !adding && <p className="muted">No workspaces yet. Without one, an item is worked on in its own folder of notes and files.</p>
      )}
    </>
  );
}

/** One workspace: its folder, its agent and what uses it, and the files that say how Claude works there, which
 * open in the editor (`onFile`). */
export function WorkspacePage({ name, onFile, onGone }: { name: string; onFile: (path: string) => void; onGone: () => void }) {
  const { workspaces, load } = useWorkspaces();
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

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{titleOf(w)}</h2>
        <div className="actions">
          <button disabled={editing} onClick={() => setEditing(true)}>
            Edit
          </button>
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
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {editing && (
        <WorkspaceForm
          workspace={w}
          onSave={(title, folder, agent) =>
            // The folder first: it's the one that can be refused.
            run(
              (folder === w.folder ? Promise.resolve() : api.setWorkspaceFolder(w.name, folder))
                .then(() => (title === titleOf(w) ? undefined : api.renameWorkspace(w.name, title)))
                .then(() => (agent === agentOf(w) ? undefined : api.setWorkspaceAgent(w.name, agent)))
                .then(() => setEditing(false)),
            )
          }
          onCancel={() => setEditing(false)}
        />
      )}
      <dl className="facts">
        <dt>Folder</dt>
        <dd>
          <code>{w.folder}</code>
          {w.problem ? (
            <div className="error">{w.problem}</div>
          ) : (
            <div className="muted">
              {w.worktrees
                ? "A git repo: each item gets its own worktree, and your checkout stays as it is."
                : "Not a git repo with commits: items are worked on in this folder itself, so two open at once share its files."}
            </div>
          )}
        </dd>
        <dt>Agent</dt>
        <dd>
          {agentOf(w)}
          <div className="muted">Takes an item from plan to review, in one session.</div>
        </dd>
        <dt>Used by</dt>
        <dd>{w.usedBy.length ? w.usedBy.map((u) => <div key={u}>{u}</div>) : "Nothing yet. Pick it in a source."}</dd>
      </dl>
      <h3>How Claude works here</h3>
      <p className="muted">
        For every session in this workspace, on top of its agent's own. Docket keeps these in <code>{w.dir}</code>, never in your folder. They can
        point to the project's own docs.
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
