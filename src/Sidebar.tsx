import { Fragment, useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type SourceInfo, type Workspace } from "./lib/api";

export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const workspaceDot = (w: Workspace) =>
  w.plugins.some((p) => p.status === "error") ? "err" : w.plugins.some((p) => p.status === "creating") ? "busy" : "ok";

/** Workspaces under the queue, each with the sources that fill its docket. Each opens its page in the
 * main area; `+` makes a new workspace, or a new source in a workspace. */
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

  const wsOn = (name: string) => current.kind === "workspace" && current.name === name;
  const srcOn = (s: SourceInfo) => current.kind === "source" && current.workspace === s.workspace && current.name === s.name;

  return (
    <div className="sidebar">
      <div className="side-section">
        <div className="side-head">
          <span>Workspaces</span>
          <button className="link" aria-label="New workspace" title="New workspace" onClick={() => onOpen({ kind: "workspace", name: null })}>
            +
          </button>
        </div>
        <ul>
          {workspaces.map((w) => (
            <Fragment key={w.name}>
              <li className={wsOn(w.name) ? "sel" : ""} onClick={() => onOpen({ kind: "workspace", name: w.name })}>
                <span className={`dot ${workspaceDot(w)}`} data-testid={`dot-${w.name}`} />
                {w.name}
                <button
                  className="link add-source"
                  aria-label={`New source in ${w.name}`}
                  title={`New source in ${w.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen({ kind: "source", workspace: w.name, name: null });
                  }}
                >
                  +
                </button>
              </li>
              {sources
                .filter((s) => s.workspace === w.name)
                .map((s) => (
                  <li
                    key={`${w.name}/${s.name}`}
                    className={`nested ${srcOn(s) ? "sel" : ""}`}
                    onClick={() => onOpen({ kind: "source", workspace: w.name, name: s.name })}
                  >
                    <span className={`dot ${sourceDot(s)}`} data-testid={`dot-${w.name}/${s.name}`} />
                    {s.name}
                  </li>
                ))}
            </Fragment>
          ))}
          {!workspaces.length && <li className="empty">None yet. A workspace's sources fill its docket.</li>}
        </ul>
      </div>
    </div>
  );
}
