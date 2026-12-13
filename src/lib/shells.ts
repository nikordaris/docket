import type { Item, Page, TermSpec } from "./api";

/** A terminal for one context; `key` changes when the context's folder does. */
export type Shell = { key: string; spec: TermSpec };

/** How many context shells stay running (hidden) at once; the least recently shown is closed. */
export const MAX_SHELLS = 8;

/** The shell for what's selected: the item's folder, the current docket's folder (its page and its
 * sources), the Docket folder for Settings, else home (also the Docket folder). */
export function shellFor(page: Page, item: Item | null, docket: string | null = null): Shell {
  if (page.kind === "settings") return { key: "settings", spec: { kind: "settings-shell" } };
  const docketShell = (name: string): Shell => ({ key: `docket:${name}`, spec: { kind: "docket-shell", name } });
  if (page.kind === "source" || page.kind === "workspace") return docketShell(page.docket);
  if (page.kind === "home" && docket) return docketShell(docket);
  if (page.kind === "item" && item) {
    // An item's shell runs in its folder in its docket, so a different folder is a new shell.
    return { key: `item:${item.slug}:${item.docket?.cwd ?? ""}`, spec: { kind: "shell", slug: item.slug } };
  }
  return { key: "home", spec: { kind: "home" } };
}

/** `list` with `s` first. Drops an item's shells for an older folder, and keeps at most `max`. */
export function remember(list: Shell[], s: Shell, max = MAX_SHELLS): Shell[] {
  const itemPrefix = s.key.startsWith("item:") ? s.key.slice(0, s.key.indexOf(":", 5) + 1) : null;
  const rest = list.filter((x) => x.key !== s.key && !(itemPrefix && x.key.startsWith(itemPrefix)));
  return [s, ...rest].slice(0, max);
}
