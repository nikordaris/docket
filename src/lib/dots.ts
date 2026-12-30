import type { SourceInfo, Workspace } from "./api";

/** Status dot classes: `ok`, `err`, `busy` (setting up), `paused`. */
export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const workspaceDot = (w: Workspace) => (w.status === "error" ? "err" : w.status === "creating" ? "busy" : "ok");
/** A docket's dot: how the workspaces its sources use are doing. */
export function docketDot(docket: string, sources: SourceInfo[], workspaces: Workspace[]): string {
  const used = new Set(sources.filter((s) => s.docket === docket).map((s) => s.workspace));
  const dots = workspaces.filter((w) => used.has(w.name)).map(workspaceDot);
  return dots.includes("err") ? "err" : dots.includes("busy") ? "busy" : "ok";
}
