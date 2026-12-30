/** Trusting the Docket folder in Claude once, so item sessions don't each stop on Claude's
 * "trust this folder?" dialog (`src-tauri/src/claude_trust.rs` says how Claude decides).
 *
 * Docket never records trust. The step opens Claude itself in the Docket folder (`{ kind: "trust" }`)
 * and the user answers Claude's own dialog; Docket only reads whether it's done, re-checking while
 * that Claude is open, then ends it.
 *
 * - `TrustStep` stands in front of the orchestrator in the Claude panel while the folder isn't
 *   trusted (or Docket can't tell), unless the user said Not now (remembered in localStorage).
 * - `TrustLine` is Settings → Tools' line; its button asks again (`askTrust`), which clears Not now
 *   and has the app show the panel (`useTrustAsked`). */
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, type ClaudeTrust } from "./lib/api";
import { Term } from "./Term";

const LATER = "docket.trust.later";
/** How often the step re-checks while Claude is open. */
export const POLL_MS = 1500;

interface Shared {
  trust: ClaudeTrust | null;
  error: string | null;
  later: boolean;
  /** Bumped by `askTrust`, so the app can show the panel. */
  asked: number;
}

const readLater = () => {
  try {
    return localStorage.getItem(LATER) === "1";
  } catch {
    return false;
  }
};
const writeLater = (on: boolean) => {
  try {
    if (on) localStorage.setItem(LATER, "1");
    else localStorage.removeItem(LATER);
  } catch {
    // Without storage, Not now lasts until the app restarts.
  }
};

let shared: Shared = { trust: null, error: null, later: readLater(), asked: 0 };
const subscribers = new Set<() => void>();
const set = (next: Partial<Shared>) => {
  shared = { ...shared, ...next };
  subscribers.forEach((f) => f());
};
const subscribe = (f: () => void) => (subscribers.add(f), () => void subscribers.delete(f));

/** Read whether Claude trusts the Docket folder. */
export function refreshTrust(): Promise<ClaudeTrust | null> {
  return api
    .claudeTrust()
    .then((trust) => (set({ trust, error: null }), trust))
    .catch((e) => (set({ error: String(e) }), null));
}

/** Show the step again: from Settings, after Not now. */
export function askTrust() {
  writeLater(false);
  set({ later: false, asked: shared.asked + 1 });
}

/** For tests: forget everything. */
export function resetTrust() {
  shared = { trust: null, error: null, later: readLater(), asked: 0 };
}

function useShared() {
  const s = useSyncExternalStore(subscribe, () => shared);
  useEffect(() => {
    void refreshTrust();
  }, []);
  return s;
}

/** Calls `f` each time someone asks for the step (`askTrust`). */
export function useTrustAsked(f: () => void) {
  const asked = useSyncExternalStore(subscribe, () => shared.asked);
  const [seen, setSeen] = useState(asked);
  useEffect(() => {
    if (asked !== seen) {
      setSeen(asked);
      f();
    }
  }, [asked, seen, f]);
}

/** `~/.docket` rather than `/Users/me/.docket`. */
export function shortPath(path: string, home = homeOf(path)) {
  return home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path;
}
const homeOf = (path: string) => /^(\/Users\/[^/]+|\/home\/[^/]+)/.exec(path)?.[1] ?? null;

type Phase = "offer" | "open" | "declined" | "done";

/** In the Claude panel: the step while it's needed, else `children` (the orchestrator). */
export function TrustGate({ children }: { children: ReactNode }) {
  const { trust, error, later } = useShared();
  const [phase, setPhase] = useState<Phase>("offer");
  const [passed, setPassed] = useState(false);
  const needed = trust !== null && trust.state !== "trusted" && !later;
  // Asking failed outright (not "unknown", which is answered): don't hold up the orchestrator.
  const known = trust !== null || error !== null;
  useEffect(() => {
    if (needed && phase === "done") setPhase("offer");
  }, [needed, phase]);

  const step = trust && (needed || phase === "open") && (
    <TrustStep trust={trust} phase={phase} setPhase={setPhase} />
  );
  // The orchestrator starts once nothing stands in front of it, and then stays: asking again from
  // Settings shows the step over it, never ends it.
  const show = known && !step;
  useEffect(() => {
    if (show) setPassed(true);
  }, [show]);
  return (
    <>
      {step && <div className="trust-pane">{step}</div>}
      {!known && <div className="chat-empty" />}
      {(passed || show) && (
        <div className="trust-pane" hidden={!!step}>
          {children}
        </div>
      )}
    </>
  );
}

function TrustStep({ trust, phase, setPhase }: { trust: ClaudeTrust; phase: Phase; setPhase: (p: Phase) => void }) {
  const folder = shortPath(trust.path);
  const later = () => {
    writeLater(true);
    setPhase("offer");
    set({ later: true });
  };

  // While Claude is open, watch for its record; once it's there, end that Claude.
  useEffect(() => {
    if (phase !== "open") return;
    const t = window.setInterval(() => {
      void refreshTrust().then((t) => t?.state === "trusted" && setPhase("done"));
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [phase, setPhase]);

  // Claude exits when its dialog is declined (or the user quits it).
  const exited = useCallback(() => {
    void refreshTrust().then((t) => setPhase(t?.state === "trusted" ? "done" : "declined"));
  }, [setPhase]);

  if (phase === "open")
    return (
      <div className="trust-step open">
        <p className="hint">
          Answer Claude's question about <code>{folder}</code> below. Docket closes this Claude once it's trusted.
        </p>
        <Term spec={{ kind: "trust" }} onExit={exited} />
      </div>
    );
  return (
    <div className="chat-empty trust-step">
      {phase === "declined" ? (
        <p>
          Claude didn't record trust for <code>{folder}</code>, so it will ask in each new item's folder.
        </p>
      ) : (
        <>
          <p>
            <strong>Trust {folder} in Claude?</strong>
          </p>
          <p className="hint">
            Docket runs Claude in folders under <code>{folder}</code>, a new one for each item. Claude asks whether to trust each new
            folder. Trust <code>{folder}</code> once and it won't ask again for any of them.
          </p>
          {trust.state === "unknown" && <p className="hint">Docket couldn't read Claude's settings to tell whether it already is.</p>}
          <p className="hint">This opens Claude in that folder, and you answer its own question. Docket never trusts a folder for you.</p>
        </>
      )}
      <div className="actions">
        <button className="primary" onClick={() => setPhase("open")}>
          {phase === "declined" ? "Ask again" : `Open Claude in ${folder}`}
        </button>
        <button onClick={later}>Not now</button>
      </div>
    </div>
  );
}

/** Settings → Tools: whether the Docket folder is trusted, and a way to trust it. */
export function TrustLine() {
  const { trust, error } = useShared();
  if (error) return <p className="error">{error}</p>;
  if (!trust) return null;
  const folder = shortPath(trust.path);
  if (trust.state === "trusted")
    return (
      <p className="muted trust-line">
        <span className="ok">Claude trusts {folder}</span>
        {trust.by && trust.by !== trust.path && <> (through {shortPath(trust.by)})</>}, so item sessions start without asking whether to
        trust their folder.
      </p>
    );
  return (
    <p className="muted trust-line">
      <span className="warn">
        {trust.state === "unknown" ? `Docket can't tell whether Claude trusts ${folder}` : `Claude doesn't trust ${folder}`}
      </span>
      , so it asks whether to trust each new item's folder.{" "}
      <button onClick={askTrust}>Trust {folder}…</button>
    </p>
  );
}
