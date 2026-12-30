import { api, type Item, type SourceInfo } from "./api";
import { ask } from "./ask";
import { titleOf } from "./names";

/** What removing a source does to its items (matches the backend's `remove_source`). */
export function removalOf(items: Item[], docket: string, name: string) {
  const mine = items.filter((i) => i.source === name && i.docket?.name === docket);
  // Still in triage and never opened: deleted with the source. The rest stay, detached.
  const removed = mine.filter((i) => i.status === "triage" && !i.session && !i.docket?.dirs.length).length;
  return { removed, kept: mine.length - removed };
}

const n = (k: number, what: string) => `${k} ${what}${k === 1 ? "" : "s"}`;

/** Ask before removing a source, saying what happens to its items; then remove it. False if you cancelled. */
export async function removeSource(source: Pick<SourceInfo, "docket" | "docketTitle" | "name" | "title">): Promise<boolean> {
  const { docket, name } = source;
  const { removed, kept } = removalOf(await api.listItems(), docket, name);
  const parts = [
    removed ? `${n(removed, "item")} still in triage ${removed === 1 ? "is" : "are"} deleted with it.` : "",
    kept
      ? `${n(kept, "item")} you've accepted or worked on stay${kept === 1 ? "s" : ""} in the docket, detached from the source: ` +
        `${kept === 1 ? "it" : "they"} no longer sync${kept === 1 ? "s" : ""}.`
      : "",
  ].filter(Boolean);
  const msg = `Remove source ${titleOf(source)} from ${source.docketTitle ?? docket}?` + (parts.length ? `\n\n${parts.join("\n")}` : "\n\nIt has no items.");
  if (!(await ask(msg, "Remove"))) return false;
  await api.deleteSource(docket, name);
  return true;
}
