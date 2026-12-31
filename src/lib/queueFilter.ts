// What a workspace's list in the queue shows: its search, status pick and sources, and the order.
// Each workspace keeps its own filter, saved in localStorage as `docket.filters.<workspace>`
// (JSON `{ q, status, sources, sort }`) so it survives restarts. Saved state outlives dockets: a source
// that no longer exists is ignored, and when none is left the list shows every source. A saved
// filter without a `sort` (or with an unknown one) sorts by status.

import { effectiveTags, isActive, type Item, type Status } from "./api";

/** Status picks besides one status: active (triage, todo, in progress), or everything. */
export const ACTIVE = "";
export const EVERY = "all";

export interface QueueFilter {
  /** Search text, matched against the title and `key=value` tags. */
  q: string;
  /** `ACTIVE`, `EVERY` or a status. */
  status: string;
  /** Docket names to show. Empty: all of them. */
  sources: string[];
  /** `status`: grouped by status (`STATUS_ORDER`), newest first in each group. `updated`: one list, newest first. */
  sort: Sort;
}

export type Sort = "status" | "updated";
export const SORTS: Sort[] = ["status", "updated"];

export const DEFAULT_FILTER: QueueFilter = { q: "", status: ACTIVE, sources: [], sort: "status" };

/** The order of the status groups: what's being worked, then what needs a decision, then what's
 * ready, then the archive. */
export const STATUS_ORDER: Status[] = ["in_progress", "triage", "todo", "done", "declined"];

/** Whether `item` passes `f`. `dockets` are the workspace's docket names, to ignore stale sources. */
export function matches(item: Item, f: QueueFilter, dockets: string[] = []): boolean {
  if (f.status === ACTIVE ? !isActive(item.status) : f.status !== EVERY && item.status !== f.status) return false;
  const sources = f.sources.filter((s) => dockets.includes(s));
  if (sources.length && !sources.includes(item.docket?.name ?? "")) return false;
  const q = f.q.trim().toLowerCase();
  if (!q) return true;
  if (item.title.toLowerCase().includes(q)) return true;
  return Object.entries(effectiveTags(item)).some(([k, v]) => `${k}=${v}`.toLowerCase().includes(q));
}

/** The order of a list: newest updated first, whichever docket an item came from. */
export const sortItems = (items: Item[]): Item[] => [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** `items` in status groups, in `STATUS_ORDER`, each newest first. Empty groups are left out. */
export const groupByStatus = (items: Item[]): [Status, Item[]][] =>
  STATUS_ORDER.map((s) => [s, sortItems(items.filter((i) => i.status === s))] as [Status, Item[]]).filter(([, list]) => list.length > 0);

const key = (workspace: string) => `docket.filters.${workspace}`;

/** The workspace's saved filter, or the default. */
export function loadFilter(workspace: string): QueueFilter {
  try {
    const v = JSON.parse(localStorage.getItem(key(workspace)) ?? "null");
    if (!v || typeof v !== "object") return DEFAULT_FILTER;
    return {
      q: typeof v.q === "string" ? v.q : "",
      status: typeof v.status === "string" ? v.status : ACTIVE,
      sources: Array.isArray(v.sources) ? v.sources.filter((s: unknown) => typeof s === "string") : [],
      sort: SORTS.includes(v.sort) ? v.sort : DEFAULT_FILTER.sort,
    };
  } catch {
    return DEFAULT_FILTER;
  }
}

export function saveFilter(workspace: string, f: QueueFilter) {
  try {
    localStorage.setItem(key(workspace), JSON.stringify(f));
  } catch {
    // Not kept, but it still applies.
  }
}
