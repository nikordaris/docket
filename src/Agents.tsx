import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type AgentInfo } from "./lib/api";
import { message, removeUnused } from "./lib/remove";
import { useReveal } from "./lib/reveal";
import { NAME_RE } from "./Plugins";

/** Every agent, kept up to date. */
export function useAgents() {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const load = useCallback(() => {
    api.listAgents().then(setAgents);
  }, []);
  useEffect(() => {
    load();
    // Its files changed, or a workspace picked another.
    const un = listen("dockets-changed", load);
    return () => void un.then((u) => u());
  }, [load]);
  return { agents, load };
}

/** Settings → Agents: every agent, and the form to add one. Its files open in the editor (`onFile`). */
export function AgentsSection({ onFile }: { onFile: (path: string) => void }) {
  const { agents, load } = useAgents();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [from, setFrom] = useState("build");
  const form = useReveal<HTMLDivElement>(adding);
  const run = (p: Promise<unknown>) => {
    setError(null);
    return p.then(load).catch((e) => setError(message(e)));
  };
  const open = (agent: string, path: string) => run(api.configFile("agent", agent, path).then(onFile));
  return (
    <>
      <div className="sources-head">
        <h3>Agents</h3>
        <div className="actions">
          <button
            onClick={() => {
              setName("");
              setAdding(true);
            }}
          >
            Add agent
          </button>
        </div>
      </div>
      <p className="muted">
        An agent says what a session is for (<code>AGENTS.md</code>) and what it may do (<code>settings.json</code>), with its own <code>skills/</code>{" "}
        and <code>rules/</code>. They're Claude Code's formats, so you can copy one to or from a project's <code>.claude/</code>. Each workspace
        picks the agent for each stage.
      </p>
      {error && <p className="error">{error}</p>}
      {adding && (
        <div className="review" ref={form}>
          <h3>New agent</h3>
          <div className="form">
            <label>
              Name
              <input autoFocus value={name} placeholder="e.g. careful-build" onChange={(e) => setName(e.target.value.trim())} />
            </label>
            <label>
              Copy of
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                {agents.map((a) => (
                  <option key={a.name}>{a.name}</option>
                ))}
              </select>
            </label>
          </div>
          {name && !NAME_RE.test(name) && <p className="warn">Lowercase letters, digits and dashes, starting with a letter.</p>}
          <div className="review-actions">
            <button className="primary" disabled={!NAME_RE.test(name)} onClick={() => run(api.createAgent(name, from).then(() => setAdding(false)))}>
              Add
            </button>
            <button onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>Agent</th>
            <th>Used by</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => (
            <tr key={a.name}>
              <td>
                <strong>{a.name}</strong>
                {a.builtin && <span className="muted"> · Docket's</span>}
                {a.model && <span className="muted"> · {a.model}</span>}
                <div className="muted">{a.description}</div>
                {a.error && <pre className="error small">{a.error}</pre>}
              </td>
              <td className="muted">{a.usedBy.length ? a.usedBy.map((w) => <div key={w}>workspace {w}</div>) : "—"}</td>
              <td className="actions">
                <button onClick={() => open(a.name, "AGENTS.md")}>Edit</button>
                <button onClick={() => open(a.name, "settings.json")}>Permissions</button>
                {!a.builtin && (
                  <button
                    onClick={() =>
                      run(removeUnused("agent", a.name, a.usedBy.map((w) => `workspace ${w}`), "This deletes its folder.", () => api.removeAgent(a.name)))
                    }
                  >
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Which agent handles each stage of an item in a workspace. */
export function StageAgents({ stages, onChange }: { stages: Record<string, string>; onChange: (stage: string, agent: string) => void }) {
  const { agents } = useAgents();
  // Docket runs plan and build; a workspace's record can name more, such as review.
  const names = ["plan", "build", ...Object.keys(stages).filter((s) => s !== "plan" && s !== "build")];
  return (
    <div className="form">
      {names.map((s) => (
        <label key={s}>
          {s[0].toUpperCase() + s.slice(1)}
          <select value={stages[s] ?? "build"} onChange={(e) => onChange(s, e.target.value)}>
            {agents.map((a) => (
              <option key={a.name}>{a.name}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
