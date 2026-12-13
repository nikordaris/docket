import { Fragment, useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Docket, type Page, type SourceInfo } from "./lib/api";

export const sourceDot = (s: SourceInfo) => (s.paused ? "paused" : !s.pluginReady || s.status.lastError ? "err" : "ok");
export const docketDot = (d: Docket) =>
  d.plugins.some((p) => p.status === "error") ? "err" : d.plugins.some((p) => p.status === "creating") ? "busy" : "ok";

/** Dockets under the queue, each with the sources that fill it. Clicking a docket makes it the current
 * one (its queue, its page and its Claude session); a source opens its page. `+` makes a new docket,
 * or a new source in a docket. */
export function Sidebar({
  current,
  docket,
  onDocket,
  onOpen,
}: {
  current: Page;
  /** The current docket; `null` is all of them. */
  docket: string | null;
  onDocket: (name: string) => void;
  onOpen: (p: Page) => void;
}) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [dockets, setDockets] = useState<Docket[]>([]);
  const load = useCallback(() => {
    api.listSources().then(setSources);
    api.listDockets().then(setDockets);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  const docketOn = (name: string) => current.kind === "home" && docket === name;
  const srcOn = (s: SourceInfo) => current.kind === "source" && current.docket === s.docket && current.name === s.name;

  return (
    <div className="sidebar">
      <div className="side-section">
        <div className="side-head">
          <span>Dockets</span>
          <button className="link" aria-label="New docket" title="New docket" onClick={() => onOpen({ kind: "new-docket" })}>
            +
          </button>
        </div>
        <ul>
          {dockets.map((d) => (
            <Fragment key={d.name}>
              <li className={docketOn(d.name) ? "sel" : ""} onClick={() => onDocket(d.name)}>
                <span className={`dot ${docketDot(d)}`} data-testid={`dot-${d.name}`} />
                {d.name}
                <button
                  className="link add-source"
                  aria-label={`New source in ${d.name}`}
                  title={`New source in ${d.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen({ kind: "source", docket: d.name, name: null });
                  }}
                >
                  +
                </button>
              </li>
              {sources
                .filter((s) => s.docket === d.name)
                .map((s) => (
                  <li
                    key={`${d.name}/${s.name}`}
                    className={`nested ${srcOn(s) ? "sel" : ""}`}
                    onClick={() => onOpen({ kind: "source", docket: d.name, name: s.name })}
                  >
                    <span className={`dot ${sourceDot(s)}`} data-testid={`dot-${d.name}/${s.name}`} />
                    {s.name}
                  </li>
                ))}
            </Fragment>
          ))}
          {!dockets.length && <li className="empty">None yet. Make a docket, then add sources to fill it.</li>}
        </ul>
      </div>
    </div>
  );
}
