import type { Item, Page, TermSpec } from "./api";

/** A terminal for one context; `key` changes when the context's folder does. */
export type Shell = { key: string; spec: TermSpec };

/** How many context shells stay running (hidden) at once; the least recently shown is closed. */
export const MAX_SHELLS = 8;

/** The shell for what's selected: the item's, the workspace's folder (also for its sources), the Docket
 * folder for Settings, else home (also the Docket folder). */
export function shellFor(page: Page, item: Item | null): Shell {
  if (page.kind === "settings") return { key: "settings", spec: { kind: "settings-shell" } };
  if (page.kind === "workspace" && page.name) return { key: `workspace:${page.name}`, spec: { kind: "workspace-shell", name: page.name } };
  if (page.kind === "source") return { key: `workspace:${page.workspace}`, spec: { kind: "workspace-shell", name: page.workspace } };
  if (page.kind === "item" && item) {
    // An item's shell runs in its folder in its workspace, so a different folder is a new shell.
    return { key: `item:${item.slug}:${item.workspace?.cwd ?? ""}`, spec: { kind: "shell", slug: item.slug } };
  }
  return { key: "home", spec: { kind: "home" } };
}

/** `list` with `s` first. Drops an item's shells for an older folder, and keeps at most `max`. */
export function remember(list: Shell[], s: Shell, max = MAX_SHELLS): Shell[] {
  const itemPrefix = s.key.startsWith("item:") ? s.key.slice(0, s.key.indexOf(":", 5) + 1) : null;
  const rest = list.filter((x) => x.key !== s.key && !(itemPrefix && x.key.startsWith(itemPrefix)));
  return [s, ...rest].slice(0, max);
}
