/** What to call a docket or workspace. You type its `title`; its `name` is the id the backend made from
 * it (`src-tauri/src/names.rs`), which `api` calls and tab ids use. */
import type { Docket, Workspace } from "./api";

/** The longest name the backend takes. */
export const MAX_TITLE = 80;

export const titleOf = (x: { name: string; title?: string }) => x.title ?? x.name;

/** The dockets and workspaces there are, to look up what an id is called. */
export interface Named {
  dockets: Docket[];
  workspaces: Workspace[];
}

export const docketTitle = (dockets: Docket[], name: string) => titleOf(dockets.find((d) => d.name === name) ?? { name });

export const workspaceTitle = (workspaces: Workspace[], name: string) => titleOf(workspaces.find((w) => w.name === name) ?? { name });
