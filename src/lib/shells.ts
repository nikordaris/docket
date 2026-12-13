import type { Item, Page, Step, TermSpec } from "./api";

/** A terminal for one context; `key` changes when the context's folder does. */
export type Shell = { key: string; spec: TermSpec };

/** How many context shells stay running (hidden) at once; the least recently shown is closed. */
export const MAX_SHELLS = 8;

/** The shell for what's selected: the item's step's folder, the current docket's folder (its page and
 * its sources), the Docket folder for Settings, else home (also the Docket folder).
 *
 * An item's terminal follows its step, like the chat panel: the Item step opens in the docket's
 * folder (where the docket session runs), Plan in the item's folder (where `plan.md` is), and
 * Artifact in the item's worktree (where the build happens), or its folder until it has one. */
export function shellFor(page: Page, item: Item | null, docket: string | null = null, step: Step | null = null): Shell {
  if (page.kind === "settings") return { key: "settings", spec: { kind: "settings-shell" } };
  const docketShell = (name: string): Shell => ({ key: `docket:${name}`, spec: { kind: "docket-shell", name } });
  if (page.kind === "source" || page.kind === "workspace") return docketShell(page.docket);
  if (page.kind === "home" && docket) return docketShell(docket);
  if (page.kind === "item" && item) {
    const at = step ?? "item";
    if (at === "item" && item.docket) return docketShell(item.docket.name);
    // A different folder is a new shell.
    const cwd = item.docket?.cwd ?? "";
    if (at === "artifact") {
      const dir = item.docket?.dirs[0] ?? cwd;
      return { key: `item:${item.slug}:artifact:${dir}`, spec: { kind: "shell", slug: item.slug, step: "artifact" } };
    }
    return { key: `item:${item.slug}:plan:${cwd}`, spec: { kind: "shell", slug: item.slug } };
  }
  return { key: "home", spec: { kind: "home" } };
}

/** `list` with `s` first. Drops the item step's shells for an older folder, and keeps at most `max`. */
export function remember(list: Shell[], s: Shell, max = MAX_SHELLS): Shell[] {
  // `item:<slug>:<step>:` (slugs have no colons).
  const itemPrefix = s.key.startsWith("item:") ? s.key.split(":").slice(0, 3).join(":") + ":" : null;
  const rest = list.filter((x) => x.key !== s.key && !(itemPrefix && x.key.startsWith(itemPrefix)));
  return [s, ...rest].slice(0, max);
}
