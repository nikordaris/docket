// The queue: every workspace as one foldable list of the items all its dockets bring in, each row
// badged with the docket it came from. A docket is a source, not a group: its page opens from the
// workspace's page, and its sync state shows on its source chip and on the workspace's header.
// Clicking a workspace's header opens its page; the + on it adds a docket.
// Each workspace has its own search, status pick and source chips (`lib/queueFilter.ts`, kept
// across restarts), shown by the funnel on its header, which stays lit while any of them narrows
// the list. Next to the funnel, the refresh button syncs the workspace's dockets now (the unpaused
// ones whose plugin is ready, `lib/workspaceSync.ts`): its icon spins and it's disabled until every
// sync settles, then a line under the header says what came in ("2 new, 1 closed", or "Up to
// date", gone after a few seconds) and each docket whose sync failed (kept until closed or the next
// refresh). The header's controls are icon buttons from `Icons.tsx`. Active items (triage, todo,
// in progress) show by default. The list is grouped by status
// under foldable sub-headers in process order from the bottom (`LIST_ORDER`: triage last, declined
// on top, so items move up as they progress), or, with the Updated sort, one flat list; the sort is
// kept with the filters. When done or declined groups show next to active
// ones they start folded, so the archive doesn't crowd out what needs attention; a group's fold is
// remembered per workspace (`status:<workspace>:<status>` in `docket.collapsed`, and in
// `docket.statusOpen` for an archive group unfolded by hand). Each row shows the
// item's attention status (`lib/attention.ts`), from its progress and its sessions, next to the
// status you set. An item whose session or one of its tasks waits on a dialog also gets a "needs
// you" line per blocked session, with Claude's reason. Old items whose docket is gone are a group
// of their own at the end.
// With `layout="board"` (App picks it from the panel's width, `lib/board.ts`) the same workspaces,
// filters and folds show as swimlanes of a board of status columns (`Board.tsx`), whose cards show
// what rows do (`rowBody`). Switching keeps what's selected in view.

import { useEffect, useRef, useState } from "react";
import { api, effectiveTags, isActive, STATUS_LABEL, STATUSES, type AgentState, type CodeState, type Docket, type Item, type Progress, type Status, type Tags, type Workspace } from "./lib/api";
import { docketDot, workspaceDot } from "./lib/dots";
import { titleOf } from "./lib/names";
import { sourceLabel } from "./lib/tabs";
import { blockedSessions, reasonText } from "./lib/panel";
import { attention, ATTENTION_LABEL } from "./lib/attention";
import { codeReasons } from "./lib/code";
import { FilterIcon, PlusIcon, RefreshIcon } from "./Icons";
import { refreshTitle, results, summary, syncTargets, type DocketResult } from "./lib/workspaceSync";
import { ACTIVE, DEFAULT_FILTER, EVERY, groupByStatus, loadFilter, matches, saveFilter, shownStatuses, sortItems, type QueueFilter, type Sort } from "./lib/queueFilter";
import { Board, type Lane } from "./Board";

/** Current-docket values besides a docket's name: none picked (no dockets yet), or old items in no docket. */
export const ALL_DOCKETS = "";
export const NO_DOCKET = "\u0000none";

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

/** A set of names kept in localStorage under `key`, with a setter that adds (`on`) or removes one. */
function useStoredSet(key: string): [Set<string>, (name: string, on: boolean) => void] {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const put = (name: string, on: boolean) =>
    setSet((c) => {
      if (c.has(name) === on) return c;
      const next = new Set(c);
      if (on) next.add(name);
      else next.delete(name);
      try {
        localStorage.setItem(key, JSON.stringify([...next]));
      } catch {
        // Not kept, but it still applies.
      }
      return next;
    });
  return [set, put];
}

/** The workspaces folded in the queue (as `workspace:<name>`, and the no-docket group), remembered across restarts. */
const COLLAPSED_KEY = "docket.collapsed";
/** The workspaces whose filter row is open, remembered across restarts. */
const FILTERS_OPEN_KEY = "docket.filtersOpen";
/** Done and declined groups unfolded by hand (they start folded next to active ones), as `status:<workspace>:<status>`. */
const STATUS_OPEN_KEY = "docket.statusOpen";

/** How long a refresh's counts stay under the header. Errors stay until closed. */
const SYNC_NOTE_MS = 5000;

/** A workspace's refresh: running, or finished with each docket's result and, for a while, the counts. */
type SyncRun = { id: number; syncing: true } | { id: number; syncing: false; results: DocketResult[]; note: string | null };

const workspaceKey = (name: string) => `workspace:${name}`;
const statusKey = (workspace: string, s: Status) => `status:${workspace}:${s}`;

/** The queue: each workspace as one list of its dockets' items, with its own filters behind the
 * funnel on its header. A header opens its workspace's page; its chevron folds it. Old items in no
 * docket are a group of their own at the end. */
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
  states = [],
  progress = {},
  code = {},
  layout = "list",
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
  /** What each Claude session is doing, for the "needs you" lines. */
  states?: AgentState[];
  /** Each item's progress by slug, for its attention status. */
  progress?: Record<string, Progress>;
  /** Where each item's code stands by slug (`lib/code.ts`), for its attention status and reasons. */
  code?: Record<string, CodeState>;
  /** The grouped list, or the board of status columns when the panel is wide (`lib/board.ts`). */
  layout?: "list" | "board";
}) {
  /** Each workspace's filter, once changed here; until then, what it saved. */
  const [filters, setFilters] = useState<Record<string, QueueFilter>>({});
  const filterOf = (w: string) => filters[w] ?? loadFilter(w);
  const setFilter = (w: string, change: Partial<QueueFilter>) => {
    const next = { ...filterOf(w), ...change };
    saveFilter(w, next);
    setFilters((all) => ({ ...all, [w]: next }));
  };
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [collapsed, setFolded] = useStoredSet(COLLAPSED_KEY);
  const [filtersOpen, setFiltersOpen] = useStoredSet(FILTERS_OPEN_KEY);
  const [statusOpen, setStatusOpen] = useStoredSet(STATUS_OPEN_KEY);
  const [syncRuns, setSyncRuns] = useState<Record<string, SyncRun>>({});
  // Which workspaces are refreshing right now, so a second click in the same tick doesn't start another.
  const syncing = useRef(new Set<string>());
  const syncRunId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  /** Sync a workspace's dockets now, then show what came in. */
  const refresh = async (ws: string, mine: Docket[]) => {
    const { sync } = syncTargets(mine);
    if (!sync.length || syncing.current.has(ws)) return;
    syncing.current.add(ws);
    const id = ++syncRunId.current;
    setSyncRuns((r) => ({ ...r, [ws]: { id, syncing: true } }));
    const settled = await Promise.allSettled(sync.map((d) => api.syncNow(d.name)));
    let after: Docket[] = [];
    try {
      after = await api.listDockets();
    } catch {
      // Then the results say only what the syncs themselves returned.
    }
    syncing.current.delete(ws);
    const rs = results(sync, settled, after);
    setSyncRuns((r) => ({ ...r, [ws]: { id, syncing: false, results: rs, note: rs.every((x) => x.error) ? null : summary(rs) } }));
    const t = setTimeout(() => {
      timers.current.delete(t);
      setSyncRuns((r) => {
        const run = r[ws];
        if (!run || run.id !== id || run.syncing) return r;
        const rest = { ...r };
        if (run.results.some((x) => x.error)) rest[ws] = { ...run, note: null };
        else delete rest[ws];
        return rest;
      });
    }, SYNC_NOTE_MS);
    timers.current.add(t);
  };
  /** Close a refresh's error lines. */
  const dismissSync = (ws: string) =>
    setSyncRuns((r) => {
      const rest = { ...r };
      delete rest[ws];
      return rest;
    });
  // The workspace of what's open stays unfolded (or the no-docket group, for an old item).
  const selectedDocket = items.find((i) => i.slug === selected)?.docket?.name ?? (selected ? NO_DOCKET : null);
  const openDocket = selectedDocket ?? (docket === ALL_DOCKETS ? null : docket);
  const openWorkspace = dockets.find((d) => d.name === openDocket)?.workspace ?? null;
  useEffect(() => {
    if (openDocket === NO_DOCKET) setFolded(NO_DOCKET, false);
    if (openWorkspace) setFolded(workspaceKey(openWorkspace), false);
  }, [openDocket, openWorkspace]);

  const byTitle = (a: { name: string; title?: string }, b: { name: string; title?: string }) => titleOf(a).localeCompare(titleOf(b));
  const docketTitle = (name: string) => {
    const d = dockets.find((d) => d.name === name);
    return d ? titleOf(d) : name;
  };

  /** What a list row and a board card show. A card leaves out the status badge: its column says it. */
  const rowBody = (i: Item, onBoard = false) => {
    const att = attention(i, progress[i.slug], states, code[i.slug]);
    // What in its code needs you, when that's why it does (a waiting dialog says why itself).
    const blocked = blockedSessions(states, i);
    const why = att === "needs_you" && blocked.length === 0 ? codeReasons(code[i.slug], !!progress[i.slug]?.accepted, false) : [];
    return (
      <>
        <div className="row1">
          <span className="title">{i.title}</span>
          <span className="when">{ago(i.updatedAt)}</span>
        </div>
        <div className="row2">
          <span className="src">{sourceLabel(i)}</span>
          {i.docket && (
            <span className="badge docket" title={`From the docket ${docketTitle(i.docket.name)}`}>
              {docketTitle(i.docket.name)}
            </span>
          )}
          {!onBoard && <span className={`badge status ${i.status}`}>{STATUS_LABEL[i.status].toLowerCase()}</span>}
          {att && att !== "done" && <span className={`badge attention ${att}`}>{ATTENTION_LABEL[att].toLowerCase()}</span>}
          {i.sourceState === "closed" && (
            <span className="badge warn" title="The source closed this item. Decide whether it's done or declined.">
              closed at source
            </span>
          )}
          {i.session && <span className="badge live">session</span>}
        </div>
        {why.map((r) => (
          <div key={r.kind + r.text} className="needs-you code" title={`Its code needs you: ${r.text}`}>
            <span className="dot err" />
            <span className="needs-you-label">needs you</span>
            <span className="needs-you-why">{r.text}</span>
          </div>
        ))}
        {blocked.map((s) => (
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
          // Clicks, keys and presses here are the tags' and the pick's, not the row's (or a card drag's).
          <div className="tags" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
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
      </>
    );
  };

  const row = (i: Item) => (
    <li key={i.slug} className={`${i.slug === selected ? "sel" : ""} ${i.status}`} onClick={() => onSelect(i.slug)}>
      {rowBody(i)}
    </li>
  );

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

  /** Why a docket isn't bringing in items, or null when it is. */
  const docketProblem = (d: Docket) => {
    const dot = docketDot(d);
    return dot === "ok" ? null : d.paused ? "Paused" : (d.status.lastError ?? `Plugin ${d.plugin} is off`);
  };

  /** The status pick, for `list`'s items (its counts are theirs). */
  const statusSelect = (f: QueueFilter, list: Item[], label: string, set: (status: string) => void) => (
    <select value={f.status} onChange={(e) => set(e.target.value)} aria-label={label}>
      <option value={ACTIVE}>Active (triage, todo, in progress)</option>
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
          {s === "declined" ? " (archive)" : ""} · {list.filter((i) => i.status === s).length}
        </option>
      ))}
      <option value={EVERY}>Everything</option>
    </select>
  );

  /** The items of one workspace's list, grouped by status under foldable sub-headers. Done and
   * declined start folded when active items show too. */
  const statusGroups = (ws: string, shown: Item[]) => {
    const groups = groupByStatus(shown);
    const crowded = groups.some(([s]) => isActive(s));
    return groups.map(([s, list]) => {
      const key = statusKey(ws, s);
      const folded = collapsed.has(key) || (!isActive(s) && crowded && !statusOpen.has(key));
      const label = STATUS_LABEL[s];
      const toggle = () => {
        setFolded(key, !folded);
        setStatusOpen(key, folded);
      };
      return (
        <li key={key} className="status-group" aria-label={`${label} items`}>
          <div className="status-group-head" onClick={toggle}>
            <button
              className="fold"
              aria-label={folded ? `Expand ${label}` : `Collapse ${label}`}
              aria-expanded={!folded}
              onClick={(e) => {
                e.stopPropagation();
                toggle();
              }}
            >
              {folded ? "▸" : "▾"}
            </button>
            <span className="title">{label}</span>
            <span className="when">{list.length}</span>
          </div>
          {!folded && <ul>{list.map(row)}</ul>}
        </li>
      );
    });
  };

  const sortSelect = (f: QueueFilter, label: string, set: (sort: Sort) => void) => (
    <select value={f.sort} onChange={(e) => set(e.target.value as Sort)} aria-label={label}>
      <option value="status">Group by status</option>
      <option value="updated">Newest updated first</option>
    </select>
  );

  /** A workspace's header, filters and items, for either layout. */
  const workspaceParts = (w: Workspace) => {
    const key = workspaceKey(w.name);
    const name = titleOf(w);
    const folded = collapsed.has(key);
    const current = workspace === w.name;
    const mine = dockets.filter((d) => d.workspace === w.name).sort(byTitle);
    const names = mine.map((d) => d.name);
    const all = items.filter((i) => i.docket && names.includes(i.docket.name));
    const f = filterOf(w.name);
    const shown = sortItems(all.filter((i) => matches(i, f, names)));
    const triage = all.filter((i) => i.status === "triage").length;
    const open = filtersOpen.has(w.name);
    // Whether anything narrows the list, so a closed funnel still says so.
    const filtering = !!f.q.trim() || f.status !== ACTIVE || f.sources.some((s) => names.includes(s));
    // The header's dot: the workspace's own problem, else its dockets'.
    const problems = [
      ...(w.problem ? [w.problem] : []),
      ...mine.flatMap((d) => {
        const p = docketProblem(d);
        return p ? [`${titleOf(d)}: ${p}`] : [];
      }),
    ];
    const dot = workspaceDot(w) === "err" || mine.some((d) => docketDot(d) === "err") ? "err" : problems.length ? "paused" : null;
    const run = syncRuns[w.name];
    const canSync = syncTargets(mine).sync.length > 0;
    const toggleSource = (d: string) =>
      setFilter(w.name, { sources: f.sources.includes(d) ? f.sources.filter((s) => s !== d) : [...f.sources.filter((s) => names.includes(s)), d] });
    const header = (
      <>
        <div
          className={`workspace-head ${current ? "sel" : ""}`}
          aria-current={current ? "page" : undefined}
          onClick={(e) => {
            // A click on one of its buttons is the button's, even a disabled one (which has no handler to stop it).
            if ((e.target as Element).closest("button")) return;
            setFolded(key, false);
            onWorkspace(w.name);
          }}
        >
          {foldButton(key, `workspace ${name}`)}
          <span className="title" title={w.folder}>
            {name}
          </span>
          {dot && <span className={`dot ${dot}`} title={problems.join("\n")} />}
          {mine.length > 0 && <span className="when">{triage ? `${triage} to triage` : `${shown.length}`}</span>}
          {mine.length > 0 && (
            <button
              className={`icon-btn filter-toggle ${open ? "on" : ""} ${filtering ? "applied" : ""}`}
              aria-label={`Filters for ${name}`}
              aria-pressed={open}
              title={filtering ? `Filters for ${name} (some applied)` : `Filters for ${name}`}
              onClick={(e) => {
                e.stopPropagation();
                setFiltersOpen(w.name, !open);
                if (!open) setFolded(key, false);
              }}
            >
              <FilterIcon size={13} />
            </button>
          )}
          {mine.length > 0 && (
            <button
              className="icon-btn refresh"
              aria-label={`Sync ${name}'s dockets now`}
              aria-busy={run?.syncing ? true : undefined}
              title={run?.syncing ? `Syncing ${name}'s dockets…` : refreshTitle(mine)}
              disabled={!!run?.syncing || !canSync}
              onClick={(e) => {
                e.stopPropagation();
                refresh(w.name, mine);
              }}
            >
              <RefreshIcon size={13} />
            </button>
          )}
          <button
            className="icon-btn new-docket"
            aria-label={`New docket in ${name}`}
            title={`New docket in ${name}`}
            onClick={(e) => {
              e.stopPropagation();
              onNewDocket(w.name);
            }}
          >
            <PlusIcon size={13} />
          </button>
        </div>
        {run && !run.syncing && (run.note || run.results.some((x) => x.error)) && (
          <div className="queue-sync" role="status" aria-label={`Sync of ${name}`}>
            {run.note && <div className="note">{run.note}</div>}
            {run.results
              .filter((x) => x.error)
              .map((x) => (
                <div key={x.name} className="err-line">
                  <span>
                    <b>{x.title}:</b> {x.error}
                  </span>
                </div>
              ))}
            {run.results.some((x) => x.error) && (
              <button className="dismiss" aria-label={`Close ${name}'s sync errors`} title="Close" onClick={() => dismissSync(w.name)}>
                ×
              </button>
            )}
          </div>
        )}
        {!folded && open && mine.length > 0 && (
          <div className="queue-filters">
            <input placeholder="Search title or tags…" aria-label={`Search ${name}`} value={f.q} onChange={(e) => setFilter(w.name, { q: e.target.value })} />
            {statusSelect(f, all, `Filter ${name} by status`, (status) => setFilter(w.name, { status }))}
            {/* The board's columns are its grouping, newest first in each, so it has no sort. */}
            {layout === "list" && sortSelect(f, `Sort ${name}`, (sort) => setFilter(w.name, { sort }))}
            {mine.length > 1 && (
              <div className="sources" role="group" aria-label={`Sources in ${name}`}>
                {mine.map((d) => {
                  const p = docketProblem(d);
                  return (
                    <button
                      key={d.name}
                      className="chip"
                      aria-pressed={f.sources.includes(d.name)}
                      title={p ? `${titleOf(d)}: ${p}` : `Only show ${titleOf(d)} (with any other picked)`}
                      onClick={() => toggleSource(d.name)}
                    >
                      {titleOf(d)}
                      {p && <span className={`dot ${docketDot(d)}`} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </>
    );
    const noDockets = <p className="queue-empty muted">No dockets yet. Add one with + to bring in items.</p>;
    return { key, name, folded, mine, all, f, shown, header, noDockets };
  };

  /** A workspace in the list: its header, its filters, and one list of the items all its dockets bring in. */
  const workspaceSection = (w: Workspace) => {
    const { key, name, folded, mine, all, f, shown, header, noDockets } = workspaceParts(w);
    return (
      <section key={key} className="workspace" aria-label={`Workspace ${name}`}>
        {header}
        {!folded && mine.length > 0 && (
          <ul>
            {f.sort === "status" ? statusGroups(w.name, shown) : shown.map(row)}
            {shown.length === 0 && (
              <li className="empty">{all.length ? "Nothing matches the filters." : mine.some((d) => d.status.lastSync) ? "Nothing here." : "Nothing here yet."}</li>
            )}
          </ul>
        )}
        {!folded && !mine.length && noDockets}
      </section>
    );
  };

  /** Old items whose docket is gone, active ones only. Its header opens their page. */
  const noDocketParts = () => {
    const all = items.filter((i) => !i.docket);
    const shown = sortItems(all.filter((i) => matches(i, DEFAULT_FILTER)));
    const current = home && docket === NO_DOCKET;
    const header = (
      <div
        className={`group-head ${current ? "sel" : ""}`}
        aria-current={current ? "page" : undefined}
        onClick={() => {
          setFolded(NO_DOCKET, false);
          onDocket(NO_DOCKET);
        }}
      >
        {foldButton(NO_DOCKET, "No docket")}
        <span className="title">No docket</span>
        <span className="when">{shown.length}</span>
      </div>
    );
    return { shown, header, folded: collapsed.has(NO_DOCKET) };
  };

  const noDocket = () => {
    const { shown, header, folded } = noDocketParts();
    return (
      <section key={NO_DOCKET} className="group" aria-label="No docket">
        {header}
        {!folded && (
          <ul>
            {shown.map(row)}
            {shown.length === 0 && <li className="empty">Nothing active.</li>}
          </ul>
        )}
      </section>
    );
  };

  /** The board's lanes: a workspace each, then the no-docket group when it has items. */
  const lanes = (): Lane[] => {
    const out: Lane[] = [...workspaces].sort(byTitle).map((w) => {
      const { name, folded, mine, f, shown, header, noDockets } = workspaceParts(w);
      return { key: w.name, label: name, head: header, folded, items: shown, shown: shownStatuses(f), empty: mine.length ? undefined : noDockets };
    });
    if (items.some((i) => !i.docket)) {
      const { shown, header, folded } = noDocketParts();
      out.push({ key: NO_DOCKET, label: "No docket", head: header, folded, items: shown, shown: shownStatuses(DEFAULT_FILTER) });
    }
    return out;
  };

  // Switching layouts keeps what's selected in view.
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    aside.current?.querySelector(".sel:is(li)")?.scrollIntoView?.({ block: "nearest" });
  }, [layout]);

  return (
    <aside className={`queue ${layout}`} ref={aside}>
      {layout === "board" ? (
        <Board lanes={lanes()} selected={selected} onSelect={onSelect} onMove={(slug, s) => api.setStatus(slug, s)} card={(i) => rowBody(i, true)} />
      ) : (
        <div className="queue-list">
          {[...workspaces].sort(byTitle).map(workspaceSection)}
          {items.some((i) => !i.docket) && noDocket()}
        </div>
      )}
      {workspaces.length === 0 && <p className="queue-empty muted">No workspaces yet. Add one with + above.</p>}
    </aside>
  );
}
