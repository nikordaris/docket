// The queue: every workspace, its dockets as foldable groups, and their items. Clicking a workspace's
// or a docket's header opens its page; the + on a workspace adds a docket to it.
// Active items (triage, todo, in progress) show by default, and the status filter applies to
// every group. Each row shows the item's attention status (`lib/attention.ts`), from its progress
// and its sessions, next to the status you set. An item whose session or one of its tasks waits on
// a dialog also gets a "needs you" line per blocked session, with Claude's reason.

import { useEffect, useMemo, useState } from "react";
import { api, effectiveTags, isActive, STATUS_LABEL, STATUSES, type AgentState, type Docket, type Item, type Progress, type Status, type Tags, type Workspace } from "./lib/api";
import { docketDot, workspaceDot } from "./lib/dots";
import { titleOf } from "./lib/names";
import { sourceLabel } from "./lib/tabs";
import { blockedSessions, reasonText } from "./lib/panel";
import { attention, ATTENTION_LABEL } from "./lib/attention";

/** Current-docket values besides a docket's name: none picked (no dockets yet), or old items in no docket. */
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

/** The dockets collapsed in the queue (and workspaces, as `workspace:<name>`), remembered across restarts. */
const COLLAPSED_KEY = "docket.collapsed";
function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

const workspaceKey = (name: string) => `workspace:${name}`;

/** The queue: each workspace with its dockets, and each docket with its items. A header opens its
 * workspace's or docket's page; its chevron folds it. Old items in no docket are a group of their own
 * at the end. The filters apply to every group. */
export function Queue({
  items,
  workspaces,
  dockets,
  docket,
  onDocket,
  workspace = null,
  onWorkspace,
  onNewDocket,
  selected,
  onSelect,
  home,
  showFilters = true,
  states = [],
  progress = {},
}: {
  items: Item[];
  workspaces: Workspace[];
  dockets: Docket[];
  /** The current docket: a name, [`NO_DOCKET`], or [`ALL_DOCKETS`] when there's none. */
  docket: string;
  /** Open a docket's context (a name or [`NO_DOCKET`]). */
  onDocket: (d: string) => void;
  /** The workspace whose page is shown, if one is. */
  workspace?: string | null;
  onWorkspace: (name: string) => void;
  /** Add a docket to a workspace. */
  onNewDocket: (workspace: string) => void;
  selected: string | null;
  /** Whether the current docket's context is what's shown (so its header is selected). */
  home: boolean;
  /** Called on every click, also for the selected item (that's how you get back to it from a page). */
  onSelect: (slug: string) => void;
  /** Whether the filters show. Hidden, not unmounted, so they keep applying while folded away. */
  showFilters?: boolean;
  /** What each Claude session is doing, for the "needs you" lines. */
  states?: AgentState[];
  /** Each item's progress by slug, for its attention status. */
  progress?: Record<string, Progress>;
}) {
  const [tag, setTag] = useState("");
  const [statusPick, setStatusPick] = useState<string>(ACTIVE);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const setFolded = (d: string, folded: boolean) =>
    setCollapsed((c) => {
      if (c.has(d) === folded) return c;
      const next = new Set(c);
      if (folded) next.add(d);
      else next.delete(d);
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      return next;
    });
  // The docket of what's open stays unfolded, and so does its workspace.
  const selectedDocket = items.find((i) => i.slug === selected)?.docket?.name ?? (selected ? NO_DOCKET : null);
  const openDocket = selectedDocket ?? (docket === ALL_DOCKETS ? null : docket);
  const openWorkspace = dockets.find((d) => d.name === openDocket)?.workspace ?? null;
  useEffect(() => {
    if (openDocket) setFolded(openDocket, false);
    if (openWorkspace) setFolded(workspaceKey(openWorkspace), false);
  }, [openDocket, openWorkspace]);

  const visible = useMemo(() => {
    const q = tag.trim().toLowerCase();
    return items
      .filter((i) => (statusPick === ACTIVE ? isActive(i.status) : statusPick === EVERY || i.status === statusPick))
      .filter((i) => !q || Object.entries(effectiveTags(i)).some(([k, v]) => `${k}=${v}`.toLowerCase().includes(q)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [items, tag, statusPick]);
  const count = (s: Status) => items.filter((i) => i.status === s).length;

  const byTitle = (a: { name: string; title?: string }, b: { name: string; title?: string }) => titleOf(a).localeCompare(titleOf(b));
  const inGroup = (key: string) => (i: Item) => (key === NO_DOCKET ? !i.docket : i.docket?.name === key);

  const row = (i: Item) => {
    const att = attention(i, progress[i.slug], states);
    return (
      <li key={i.slug} className={`${i.slug === selected ? "sel" : ""} ${i.status}`} onClick={() => onSelect(i.slug)}>
        <div className="row1">
          <span className="title">{i.title}</span>
          <span className="when">{ago(i.updatedAt)}</span>
        </div>
        <div className="row2">
          <span className="src">{sourceLabel(i)}</span>
          <span className={`badge status ${i.status}`}>{STATUS_LABEL[i.status].toLowerCase()}</span>
          {att && att !== "done" && <span className={`badge attention ${att}`}>{ATTENTION_LABEL[att].toLowerCase()}</span>}
          {i.sourceState === "closed" && (
            <span className="badge warn" title="The source closed this item. Decide whether it's done or declined.">
              closed at source
            </span>
          )}
          {i.session && <span className="badge live">session</span>}
        </div>
        {blockedSessions(states, i).map((s) => (
          <div key={s.agent} className="needs-you" title={`${s.task ? `The ${s.task} session` : "The item's session"} is waiting on you: ${reasonText(s)}`}>
            <span className="dot err" />
            <span className="needs-you-label">needs you</span>
            <span className="needs-you-why">
              {s.task && <b>{s.task}: </b>}
              {reasonText(s)}
            </span>
          </div>
        ))}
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
                <select className="status-pick" value={i.status} aria-label="Status" onChange={(e) => api.setStatus(i.slug, e.target.value as Status)}>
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
    );
  };

  const foldButton = (key: string, name: string) => {
    const folded = collapsed.has(key);
    return (
      <button
        className="fold"
        aria-label={folded ? `Expand ${name}` : `Collapse ${name}`}
        aria-expanded={!folded}
        onClick={(e) => {
          e.stopPropagation();
          setFolded(key, !folded);
        }}
      >
        {folded ? "▸" : "▾"}
      </button>
    );
  };

  /** A docket (`null`: the old items in none) with its items. */
  const group = (key: string, name: string, d: Docket | null) => {
    const all = items.filter(inGroup(key));
    const shown = visible.filter(inGroup(key));
    const current = home && docket === key;
    const triage = all.filter((i) => i.status === "triage").length;
    const dot = d ? docketDot(d) : "ok";
    return (
      <section key={key} className="group" aria-label={name}>
        <div
          className={`group-head ${current ? "sel" : ""}`}
          aria-current={current ? "page" : undefined}
          onClick={() => {
            setFolded(key, false);
            onDocket(key);
          }}
        >
          {foldButton(key, name)}
          <span className="home-icon" aria-hidden>
            {d ? name.slice(0, 1).toUpperCase() : "∗"}
          </span>
          <span className="title">{name}</span>
          {dot !== "ok" && <span className={`dot ${dot}`} title={d?.paused ? "Paused" : (d?.status.lastError ?? `Plugin ${d?.plugin} is off`)} />}
          <span className="when">{triage ? `${triage} to triage` : `${shown.length}`}</span>
        </div>
        {!collapsed.has(key) && (
          <ul>
            {shown.map(row)}
            {shown.length === 0 && (
              <li className="empty">{all.length ? "Nothing matches the filters." : d?.status.lastSync ? "Nothing here." : "Nothing here yet."}</li>
            )}
          </ul>
        )}
      </section>
    );
  };

  return (
    <aside className="queue">
      <div className="queue-filters" hidden={!showFilters}>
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
      <div className="queue-list">
        {[...workspaces].sort(byTitle).map((w) => {
          const key = workspaceKey(w.name);
          const name = titleOf(w);
          const folded = collapsed.has(key);
          const current = workspace === w.name;
          const mine = dockets.filter((d) => d.workspace === w.name).sort(byTitle);
          return (
            <section key={key} className="workspace" aria-label={`Workspace ${name}`}>
              <div
                className={`workspace-head ${current ? "sel" : ""}`}
                aria-current={current ? "page" : undefined}
                onClick={() => {
                  setFolded(key, false);
                  onWorkspace(w.name);
                }}
              >
                {foldButton(key, `workspace ${name}`)}
                <span className="title" title={w.folder}>
                  {name}
                </span>
                {w.problem && <span className={`dot ${workspaceDot(w)}`} title={w.problem} />}
                <button
                  className="link new-docket"
                  aria-label={`New docket in ${name}`}
                  title={`New docket in ${name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onNewDocket(w.name);
                  }}
                >
                  +
                </button>
              </div>
              {!folded && mine.map((d) => group(d.name, titleOf(d), d))}
              {!folded && !mine.length && <p className="queue-empty muted">No dockets yet. Add one with + to bring in items.</p>}
            </section>
          );
        })}
        {items.some((i) => !i.docket) && group(NO_DOCKET, "No docket", null)}
        {workspaces.length === 0 && <p className="queue-empty muted">No workspaces yet. Add one with + above.</p>}
      </div>
    </aside>
  );
}
