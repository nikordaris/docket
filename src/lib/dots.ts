import type { Docket, Workspace } from "./api";

/** Status dot classes: `ok`, `err`, `paused`. */
export const workspaceDot = (w: Workspace) => (w.problem ? "err" : "ok");
/** Whether a docket is bringing in items. Its workspace has a dot of its own. */
export const docketDot = (d: Docket) => (d.paused ? "paused" : !d.pluginReady || d.status.lastError ? "err" : "ok");
