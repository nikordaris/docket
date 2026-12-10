import { useEffect, useState } from "react";
import { api } from "./lib/api";

type Row = { repo: string; path: string };

/** Map `owner/name` to a local clone, for item worktrees. */
export function Settings() {
  const [rows, setRows] = useState<Row[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.getConfig().then((c) => setRows(Object.entries(c.repos).map(([repo, path]) => ({ repo, path }))));
  }, []);

  const update = (i: number, r: Partial<Row>) => {
    setSaved(false);
    setRows(rows.map((x, j) => (j === i ? { ...x, ...r } : x)));
  };

  const save = () => {
    const repos: Record<string, string> = {};
    for (const r of rows) if (r.repo.trim() && r.path.trim()) repos[r.repo.trim()] = r.path.trim();
    api.saveConfig({ repos }).then(() => setSaved(true));
  };

  return (
    <div className="settings">
      <h2>Repos</h2>
      <p className="muted">Items with a <code>repo</code> tag get a git worktree from the clone mapped here.</p>
      <table>
        <thead>
          <tr>
            <th>Repo (owner/name)</th>
            <th>Local clone</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input value={r.repo} placeholder="owner/name" onChange={(e) => update(i, { repo: e.target.value })} />
              </td>
              <td>
                <input value={r.path} placeholder="~/code/name" onChange={(e) => update(i, { path: e.target.value })} />
              </td>
              <td>
                <button onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="review-actions">
        <button onClick={() => setRows([...rows, { repo: "", path: "" }])}>Add repo</button>
        <button className="primary" onClick={save}>
          Save
        </button>
        {saved && <span className="muted">Saved to ~/.docket/config.json</span>}
      </div>
    </div>
  );
}
