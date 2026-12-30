/** What to call a workspace or source. You type its `title`; its `name` is the id the backend made from
 * it (`src-tauri/src/names.rs`), which `api` calls and tab ids use. */
import type { SourceInfo, Workspace } from "./api";

/** The longest name the backend takes. */
export const MAX_TITLE = 80;

export const titleOf = (x: { name: string; title?: string }) => x.title ?? x.name;

/** The workspace a source's items are worked in, as you call it. */
export const workspaceOf = (s: Pick<SourceInfo, "workspace" | "workspaceTitle">) => s.workspaceTitle ?? s.workspace;

/** The sources and workspaces there are, to look up what an id is called. */
export interface Named {
  sources: SourceInfo[];
  workspaces: Workspace[];
}

/** A source's name from its id. One that's gone has only its id. */
export const sourceTitle = (sources: SourceInfo[], docket: string | undefined, name: string) =>
  titleOf(sources.find((s) => s.docket === docket && s.name === name) ?? { name });

export const workspaceTitle = (workspaces: Workspace[], name: string) => titleOf(workspaces.find((w) => w.name === name) ?? { name });
