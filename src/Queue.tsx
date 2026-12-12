import { useMemo, useState, type ReactNode } from "react";
import { api, effectiveTags, type Item, type Tags } from "./lib/api";

/** Docket filter values: every workspace's docket merged, or items in no workspace. Else a workspace name. */
const ALL = "";
const NONE = "\u0000none";
const DOCKET_KEY = "docket.docket";

function parseTags(s: string): Tags {
  const out: Tags = {};
  for (const part of s.split(",")) {
    const [k, ...v] = part.split("=");
    if (k.trim()) out[k.trim()] = v.join("=").trim();
  }
  return out;
}

const fmtTags = (t: Tags) =>
  Object.entries(t)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");

function ago(iso: string): string {
  const t = Date.parse(iso);
  if (isNaN(t)) return iso;
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `${Math.max(m, 0)}m`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

export function Queue({
  items,
  workspaces,
  selected,
  onSelect,
  home,
  onHome,
  children,
}: {
  items: Item[];
  /** Workspace names; each has a docket. */
  workspaces: string[];
  selected: string | null;
  /** Whether the docket home is what's shown. */
  home: boolean;
  /** Show the docket home: its overview, the Docket Claude session and a shell in the Docket folder. */
  onHome: () => void;
  /** Called on every click, also for the selected item (that's how you get back to it from a page). */
  onSelect: (slug: string) => void;
  /** Shown under the list (the sources and workspaces sidebar). */
  children?: ReactNode;
}) {
  const [docketPick, setDocketPick] = useState(() => localStorage.getItem(DOCKET_KEY) ?? ALL);
  const pickDocket = (d: string) => {
    localStorage.setItem(DOCKET_KEY, d);
    setDocketPick(d);
    setSource("");
  };
  const hasNone = items.some((i) => !i.workspace);
  // A deleted workspace's docket falls back to all.
  const docket = docketPick === NONE ? (hasNone ? NONE : ALL) : workspaces.includes(docketPick) ? docketPick : ALL;
  const inDocket = useMemo(
    () => items.filter((i) => docket === ALL || (docket === NONE ? !i.workspace : i.workspace?.name === docket)),
    [items, docket],
  );
  const [source, setSource] = useState("");
  const [tag, setTag] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const sources = useMemo(() => [...new Set(inDocket.map((i) => i.source))].sort(), [inDocket]);
  const visible = useMemo(() => {
    const q = tag.trim().toLowerCase();
    return inDocket
      .filter((i) => showDone || i.state !== "done")
      .filter((i) => !source || i.source === source)
      .filter((i) => !q || Object.entries(effectiveTags(i)).some(([k, v]) => `${k}=${v}`.toLowerCase().includes(q)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [inDocket, source, tag, showDone]);

  return (
    <aside className="queue">
      <button className={`queue-home ${home ? "sel" : ""}`} onClick={onHome} aria-current={home ? "page" : undefined}>
        <span className="title">Docket</span>
        <span className="muted">Manage items, sources and workspaces with Claude</span>
      </button>
      <div className="queue-filters">
        <select value={docket} onChange={(e) => pickDocket(e.target.value)} aria-label="Docket">
          <option value={ALL}>All dockets</option>
          {workspaces.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
          {hasNone && <option value={NONE}>No workspace</option>}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter by source">
          <option value="">All sources</option>
          {sources.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input placeholder="Filter tags (repo=, jira…)" value={tag} onChange={(e) => setTag(e.target.value)} />
        <label className="toggle">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done
        </label>
      </div>
      <ul>
        {visible.map((i) => (
          <li key={i.slug} className={`${i.slug === selected ? "sel" : ""} ${i.state}`} onClick={() => onSelect(i.slug)}>
            <div className="row1">
              <span className="title">{i.title}</span>
              <span className="when">{ago(i.updatedAt)}</span>
            </div>
            <div className="row2">
              {docket === ALL && <span className="ws">{i.workspace?.name ?? "no workspace"} ·</span>}
              <span className="src">{i.source}</span>
              {i.state === "closed_at_source" && <span className="badge">closed at source</span>}
              {i.state === "done" && <span className="badge">done</span>}
              {i.session && <span className="badge live">session</span>}
            </div>
            {i.slug === selected && (
              <div className="tags" onClick={(e) => e.stopPropagation()}>
                {editing === i.slug ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      api.setUserTags(i.slug, parseTags(draft));
                      setEditing(null);
                    }}
                  >
                    <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="key=value, key=value" />
                    <button type="submit">Save</button>
                  </form>
                ) : (
                  <>
                    {Object.entries(effectiveTags(i)).map(([k, v]) => (
                      <span key={k} className={`tag ${k in i.userTags ? "mine" : ""}`} title={`${k}=${v}`}>
                        {k}={v.length > 24 ? v.slice(0, 24) + "…" : v}
                      </span>
                    ))}
                    <button
                      className="link"
                      onClick={() => {
                        setDraft(fmtTags(i.userTags));
                        setEditing(i.slug);
                      }}
                    >
                      edit tags
                    </button>
                    <button className="link" onClick={() => api.setDone(i.slug, i.state !== "done")}>
                      {i.state === "done" ? "reopen" : "mark done"}
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
        {visible.length === 0 && (
          <li className="empty">
            {docket === ALL ? "Nothing in any docket." : "Nothing in this docket."} Add a source to a workspace with + under Workspaces.
          </li>
        )}
      </ul>
      {children}
    </aside>
  );
}
