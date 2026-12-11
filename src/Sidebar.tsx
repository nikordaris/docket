import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type SourceInfo, type Workspace } from "./lib/api";

export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const workspaceDot = (w: Workspace) =>
  w.plugins.some((p) => p.status === "error") ? "err" : w.plugins.some((p) => p.status === "creating") ? "busy" : "ok";

/** Sources and workspaces under the queue: each opens its page in the main area; `+` makes a new one. */
export function Sidebar({ current, onOpen }: { current: Page; onOpen: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listWorkspaces().then(setWorkspaces);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("workspaces-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  const isOn = (kind: "source" | "workspace", name: string) => current.kind === kind && current.name === name;
  const section = <T extends { name: string }>(kind: "source" | "workspace", title: string, list: T[], dot: (x: T) => string) => (
    <div className="side-section">
      <div className="side-head">
        <span>{title}</span>
        <button className="link" aria-label={`New ${kind}`} title={`New ${kind}`} onClick={() => onOpen({ kind, name: null })}>
          +
        </button>
      </div>
      <ul>
        {list.map((x) => (
          <li key={x.name} className={isOn(kind, x.name) ? "sel" : ""} onClick={() => onOpen({ kind, name: x.name })}>
            <span className={`dot ${dot(x)}`} data-testid={`dot-${x.name}`} />
            {x.name}
          </li>
        ))}
        {!list.length && <li className="empty">None yet</li>}
      </ul>
    </div>
  );

  return (
    <div className="sidebar">
      {section("source", "Sources", sources, sourceDot)}
      {section("workspace", "Workspaces", workspaces, workspaceDot)}
    </div>
  );
}
