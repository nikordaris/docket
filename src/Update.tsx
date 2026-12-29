/** Updating the installed app from `main` (`src-tauri/src/update.rs` does the work): a popup in the
 * bottom right when there's an update, while it builds, and when it fails. It isn't a macOS
 * notification. Folding it leaves a button in the bottom bar; it unfolds by itself for a newer commit
 * or a failure. The app restarts itself when the update is done, so there's no "done" state here. */
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { api, type UpdateStatus } from "./lib/api";

const FOLDED = "docket.updateFolded";

type Shown = Exclude<UpdateStatus, { state: "off" } | { state: "current" }>;

/** What folding applies to: a commit's update, or its failure. */
const foldKey = (s: Shown) => (s.state === "failed" ? `failed:${s.commit}` : s.commit);

export interface Update {
  /** `null` when there's nothing to show. */
  status: Shown | null;
  folded: boolean;
  setFolded: (folded: boolean) => void;
}

export function useUpdate(): Update {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [foldedKey, setFoldedKey] = useState(() => localStorage.getItem(FOLDED));
  useEffect(() => {
    // An event that arrives before the first read is newer than it.
    let heard = false;
    const un = listen<UpdateStatus>("update-status", (e) => {
      heard = true;
      setStatus(e.payload);
    });
    api.updateStatus().then((s) => heard || setStatus(s));
    return () => void un.then((u) => u());
  }, []);
  const shown = status && status.state !== "off" && status.state !== "current" ? status : null;
  return {
    status: shown,
    folded: !!shown && foldedKey === foldKey(shown),
    setFolded: (folded) => {
      const key = folded && shown ? foldKey(shown) : "";
      localStorage.setItem(FOLDED, key);
      setFoldedKey(key);
    },
  };
}

const HEADING = { available: "Update available", updating: "Updating Docket", failed: "Update failed" };

export function UpdatePopup({ update: { status: s, folded, setFolded } }: { update: Update }) {
  if (!s || folded) return null;
  const more = s.state === "available" ? s.count - s.titles.length : 0;
  return (
    <section className="update-popup" role="status" aria-label={HEADING[s.state]}>
      <strong>
        {HEADING[s.state]}
        {s.state === "available" && s.count > 0 && <span className="muted"> · {s.count === 1 ? "1 change" : `${s.count} changes`}</span>}
      </strong>
      {s.state === "available" && (
        <>
          {s.titles.length > 0 && (
            <ul>
              {s.titles.map((t, i) => (
                <li key={i} title={t}>
                  {t}
                </li>
              ))}
              {more > 0 && <li className="muted">and {more} more</li>}
            </ul>
          )}
          <p className="muted">Docket builds the update, then restarts. Claude sessions keep running; terminals close.</p>
        </>
      )}
      {s.state === "updating" && (
        <>
          <p>{s.step}…</p>
          <p className="muted">You can keep working. Docket restarts when it's ready. Claude sessions keep running; terminals close.</p>
        </>
      )}
      {s.state === "failed" && (
        <>
          <p>You're still on the version you had.</p>
          <pre>{s.message}</pre>
        </>
      )}
      <div className="update-actions">
        {s.state === "failed" && <button onClick={() => revealItemInDir(s.log)}>Show log</button>}
        <button onClick={() => setFolded(true)}>{s.state === "updating" ? "Hide" : "Later"}</button>
        {s.state !== "updating" && (
          <button className="primary" onClick={() => api.installUpdate()}>
            {s.state === "failed" ? "Retry" : "Update"}
          </button>
        )}
      </div>
    </section>
  );
}

/** Stands in for the folded popup, in the bottom bar. */
export function UpdateButton({ update: { status: s, folded, setFolded } }: { update: Update }) {
  if (!s || !folded) return null;
  return (
    <button className="update-button" onClick={() => setFolded(false)}>
      {s.state === "available" ? "Update" : s.state === "updating" ? "Updating…" : "Update failed"}
    </button>
  );
}
