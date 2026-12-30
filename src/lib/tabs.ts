/** The content panel's tabs, as ids. Pure.
 *
 * One strip holds every tab you opened, and each closes:
 * - `item:<slug>`: an item (its Brief → Plan → Review). Several can be open.
 * - `docket:<name>`: a docket's overview; `docket:` is every docket at a glance.
 * - `settings`, `new-docket`.
 * - `source:<docket>:<name>`: a docket's source page (`source:<docket>:` is a new source).
 * - `workspace:<name>`: a workspace's page.
 * File tabs are paths, opened in one of these as their context (`Viewer.tsx`). The active tab
 * decides the Claude panel's session (`panel.ts`) and the terminal (`shells.ts`). */
import type { Item, Page } from "./api";
import { docketTitle, sourceTitle, workspaceTitle, type Named } from "./names";

export const itemTab = (slug: string) => `item:${slug}`;
export const docketTab = (name: string) => `docket:${name}`;
export const SETTINGS = "settings";
export const NEW_DOCKET = "new-docket";

/** What a tab shows: the page, and the item or docket it's about. */
export function tabPage(id: string): { page: Page; slug: string | null; docket: string | null } {
  const [kind, ...rest] = id.split(":");
  const tail = rest.join(":");
  if (kind === "item") return { page: { kind: "item" }, slug: tail, docket: null };
  if (kind === "docket") return { page: { kind: "home" }, slug: null, docket: tail || null };
  if (kind === "source") {
    const [docket, ...name] = rest;
    return { page: { kind: "source", docket, name: name.join(":") || null }, slug: null, docket };
  }
  // Tabs saved before workspaces left their dockets are `workspace:<docket>:<name>`.
  if (kind === "workspace") return { page: { kind: "workspace", name: rest[rest.length - 1] }, slug: null, docket: null };
  if (id === SETTINGS) return { page: { kind: "settings" }, slug: null, docket: null };
  if (id === NEW_DOCKET) return { page: { kind: "new-docket" }, slug: null, docket: null };
  return { page: { kind: "home" }, slug: null, docket: null };
}

/** The tab for a page (not an item: that's `itemTab`). */
export function pageTab(p: Page, docket: string | null = null): string {
  if (p.kind === "settings") return SETTINGS;
  if (p.kind === "new-docket") return NEW_DOCKET;
  if (p.kind === "source") return `source:${p.docket}:${p.name ?? ""}`;
  if (p.kind === "workspace") return `workspace:${p.name}`;
  return docketTab(docket ?? "");
}

/** A tab's label in the strip. `noDocket` is the queue's id for items in no docket, and
 * `named` says what dockets, sources and workspaces are called. */
export function tabLabel(id: string, items: Item[], noDocket: string, named: Named = { dockets: [], sources: [], workspaces: [] }): string {
  const { page, slug, docket } = tabPage(id);
  if (slug !== null) return items.find((i) => i.slug === slug)?.title ?? slug;
  if (page.kind === "settings") return "Settings";
  if (page.kind === "new-docket") return "New docket";
  if (page.kind === "source") return page.name ? `Source · ${sourceTitle(named.sources, page.docket, page.name)}` : "New source";
  if (page.kind === "workspace") return `Workspace · ${workspaceTitle(named.workspaces, page.name)}`;
  if (docket === noDocket) return "No docket";
  return docket ? docketTitle(named.dockets, docket) : "All dockets";
}

/** `open` with `id` added at the end, if it isn't there yet. */
export function withTab(open: string[], id: string): string[] {
  return open.includes(id) ? open : [...open, id];
}

/** Close `id`: the tabs left, and the one to show if `id` was showing (its right neighbour, else
 * its left, else none: ""). */
export function closeTab(open: string[], id: string): { open: string[]; next: string } {
  const i = open.indexOf(id);
  const left = open.filter((t) => t !== id);
  return { open: left, next: left[Math.min(Math.max(i, 0), left.length - 1)] ?? "" };
}

/** Where an item came from, short, for the link to it: `GH:#50` for GitHub issue 50. */
export function sourceLabel(item: Item): string {
  const url = item.tags.url ?? "";
  let host = "";
  try {
    host = url ? new URL(url).hostname : "";
  } catch {
    host = "";
  }
  const abbr = /(^|\.)github\.com$/.test(host)
    ? "GH"
    : /(^|\.)gitlab\.com$/.test(host)
      ? "GL"
      : /(^|\.)linear\.app$/.test(host)
        ? "LIN"
        : /atlassian\.net$/.test(host)
          ? "JIRA"
          : item.source.slice(0, 2).toUpperCase();
  const n = item.id.match(/#\d+$/)?.[0];
  return `${abbr}:${n ?? item.id}`;
}
