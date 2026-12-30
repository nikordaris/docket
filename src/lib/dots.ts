import type { SourceInfo, Workspace } from "./api";

/** Status dot classes: `ok`, `err`, `paused`. */
export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const workspaceDot = (w: Workspace) => (w.problem ? "err" : "ok");
/** A docket's dot: whether items can be worked on in the workspaces its sources use. */
export function docketDot(docket: string, sources: SourceInfo[], workspaces: Workspace[]): string {
  const used = new Set(sources.filter((s) => s.docket === docket).map((s) => s.workspace));
  return workspaces.some((w) => used.has(w.name) && w.problem) ? "err" : "ok";
}
