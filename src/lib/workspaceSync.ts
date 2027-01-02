// Refreshing a workspace from its sidebar header: which of its dockets sync, what the refresh
// button's tooltip says, and how a finished refresh reads. `Queue.tsx` runs the syncs (one
// `sync_now` per docket; the backend runs them one at a time) and shows the result under the header.
// A docket syncs when it isn't paused and its plugin is ready: the rule the docket page's
// "Sync now" uses.

import type { Docket, SyncStatus } from "./api";
import { titleOf } from "./names";

/** The dockets a refresh syncs, and the paused ones it skips (a docket whose plugin is off is neither). */
export function syncTargets(dockets: Docket[]): { sync: Docket[]; paused: Docket[] } {
  return { sync: dockets.filter((d) => !d.paused && d.pluginReady), paused: dockets.filter((d) => d.paused) };
}

/** "3m ago" for a Unix time in seconds. */
export function agoSecs(secs: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now / 1000 - secs) / 60));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

/** The refresh button's tooltip. */
export function refreshTitle(dockets: Docket[], now = Date.now()): string {
  const { sync, paused } = syncTargets(dockets);
  if (!sync.length) return paused.length === dockets.length ? "All of this workspace's dockets are paused" : "None of this workspace's dockets can sync now";
  const last = Math.max(0, ...sync.map((d) => d.status.lastSync ?? 0));
  const parts = ["Sync this workspace's dockets now", last ? `last synced ${agoSecs(last, now)}` : "never synced"];
  if (paused.length) parts.push(`skips paused: ${paused.map(titleOf).join(", ")}`);
  return parts.join(" · ");
}

/** How one docket's sync in a refresh went. */
export interface DocketResult {
  name: string;
  title: string;
  error: string | null;
  report: SyncStatus["lastReport"];
}

/** A finished refresh's counts in words: "2 new, 1 closed", or "Up to date". Failed dockets don't count. */
export function summary(results: DocketResult[]): string {
  let added = 0,
    updated = 0,
    closed = 0;
  for (const r of results) {
    if (r.error || !r.report) continue;
    added += r.report.added;
    updated += r.report.updated;
    closed += r.report.closed;
  }
  const parts = [added && `${added} new`, updated && `${updated} updated`, closed && `${closed} closed`].filter(Boolean);
  return parts.length ? parts.join(", ") : "Up to date";
}

/** Each docket's result, from how its `sync_now` settled and its status read afterwards. */
export function results(synced: Docket[], settled: PromiseSettledResult<unknown>[], after: Docket[]): DocketResult[] {
  return synced.map((d, n) => {
    const s = settled[n];
    const now = after.find((x) => x.name === d.name)?.status;
    const error = s?.status === "rejected" ? String(s.reason instanceof Error ? s.reason.message : s.reason) : (now?.lastError ?? null);
    return { name: d.name, title: titleOf(d), error, report: now?.lastReport ?? null };
  });
}
