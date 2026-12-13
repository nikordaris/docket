import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, effectiveTags, isActive, STATUS_LABEL, STATUSES, type Item, type Status, type Tags } from "./lib/api";

/** Current-docket values besides a docket's name: every docket merged, or old items in no docket. */
export const ALL_DOCKETS = "";
export const NO_DOCKET = "\u0000none";
/** Status filter values: active (triage, todo, in progress), everything, or one status. */
const ACTIVE = "";
const EVERY = "all";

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
  dockets,
  docket,
  onDocket,
  selected,
  onSelect,
  home,
  onHome,
  children,
}: {
  items: Item[];
  /** Docket names. */
  dockets: string[];
  /** The current docket: a name, [`ALL_DOCKETS`] or [`NO_DOCKET`]. */
  docket: string;
  onDocket: (d: string) => void;
  selected: string | null;
  /** Whether the current docket's context (or every docket's) is what's shown. */
  home: boolean;
  /** Show the current docket's context: its page and tabs, its Claude session and a shell in its folder. */
  onHome: () => void;
  /** Called on every click, also for the selected item (that's how you get back to it from a page). */
  onSelect: (slug: string) => void;
  /** Shown under the list (the dockets sidebar). */
  children?: ReactNode;
}) {
  const hasNone = items.some((i) => !i.docket);
  const inDocket = useMemo(
    () => items.filter((i) => docket === ALL_DOCKETS || (docket === NO_DOCKET ? !i.docket : i.docket?.name === docket)),
    [items, docket],
  );
  const [source, setSource] = useState("");
  // A source filter from another docket would hide everything.
  useEffect(() => setSource(""), [docket]);
  const [tag, setTag] = useState("");
  const [statusPick, setStatusPick] = useState<string>(ACTIVE);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const sources = useMemo(() => [...new Set(inDocket.map((i) => i.source))].sort(), [inDocket]);
  const visible = useMemo(() => {
    const q = tag.trim().toLowerCase();
    return inDocket
      .filter((i) => (statusPick === ACTIVE ? isActive(i.status) : statusPick === EVERY || i.status === statusPick))
      .filter((i) => !source || i.source === source)
      .filter((i) => !q || Object.entries(effectiveTags(i)).some(([k, v]) => `${k}=${v}`.toLowerCase().includes(q)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [inDocket, source, tag, statusPick]);
  const count = (s: Status) => inDocket.filter((i) => i.status === s).length;

  return (
    <aside className="queue">
      <div className="queue-filters">
        <select value={docket} onChange={(e) => onDocket(e.target.value)} aria-label="Docket">
          <option value={ALL_DOCKETS}>All dockets</option>
          {dockets.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
          {hasNone && <option value={NO_DOCKET}>No docket</option>}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter by source">
          <option value="">All sources</option>
          {sources.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input placeholder="Filter tags (repo=, jira…)" value={tag} onChange={(e) => setTag(e.target.value)} />
        <select value={statusPick} onChange={(e) => setStatusPick(e.target.value)} aria-label="Filter by status">
          <option value={ACTIVE}>Active (triage, todo, in progress)</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
              {s === "declined" ? " (archive)" : ""} · {count(s)}
            </option>
          ))}
          <option value={EVERY}>Everything</option>
        </select>
      </div>
      <ul>
        {/* Pinned above the items (sticky while they scroll): the docket's own context. */}
        <li className={`queue-home ${home ? "sel" : ""}`} onClick={onHome} aria-current={home ? "page" : undefined}>
          <span className="home-icon" aria-hidden>
            {docket === ALL_DOCKETS || docket === NO_DOCKET ? "∗" : docket.slice(0, 1).toUpperCase()}
          </span>
          <div className="home-text">
            <div className="row1">
              <span className="title">{docket === ALL_DOCKETS ? "All dockets" : docket === NO_DOCKET ? "No docket" : docket}</span>
              <span className="when">{inDocket.filter((i) => i.status === "triage").length} to triage</span>
            </div>
            <div className="row2">
              <span className="src">
                {docket === ALL_DOCKETS || docket === NO_DOCKET
                  ? "Every docket at a glance"
                  : "Its sources and workspace plugins, with its Claude session"}
              </span>
            </div>
          </div>
        </li>
        {visible.map((i) => (
          <li key={i.slug} className={`${i.slug === selected ? "sel" : ""} ${i.status}`} onClick={() => onSelect(i.slug)}>
            <div className="row1">
              <span className="title">{i.title}</span>
              <span className="when">{ago(i.updatedAt)}</span>
            </div>
            <div className="row2">
              {docket === ALL_DOCKETS && <span className="ws">{i.docket?.name ?? "no docket"} ·</span>}
              <span className="src">{i.source}</span>
              <span className={`badge status ${i.status}`}>{STATUS_LABEL[i.status].toLowerCase()}</span>
              {i.sourceState === "closed" && (
                <span className="badge warn" title="The source closed this item. Decide whether it's done or declined.">
                  closed at source
                </span>
              )}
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
                    <select
                      className="status-pick"
                      value={i.status}
                      aria-label="Status"
                      onChange={(e) => api.setStatus(i.slug, e.target.value as Status)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
        {visible.length === 0 && (
          <li className="empty">
            {docket === ALL_DOCKETS ? "Nothing in any docket." : "Nothing in this docket."} Add a source with + next to a docket under Dockets.
          </li>
        )}
      </ul>
      {children}
    </aside>
  );
}
