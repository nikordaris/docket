import type { Docket, SourceInfo } from "./api";

/** Status dot classes: `ok`, `err`, `busy` (setting up), `paused`. */
export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const docketDot = (d: Docket) =>
  d.plugins.some((p) => p.status === "error") ? "err" : d.plugins.some((p) => p.status === "creating") ? "busy" : "ok";
