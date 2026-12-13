import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type ToolCheck, type ToolSettings } from "./lib/api";

// ---- Tool checks, shared by the banner and Settings → Tools ----
//
// A check has two steps: where each tool is (from disk, instant) and then running it (version, the
// GitHub login), whose results arrive one by one. The app keeps results while they're good (a version
// until the program changes, the GitHub login for 15 minutes), so opening Settings usually runs
// nothing; Check again runs everything.

interface Checks {
  rows: ToolCheck[] | null;
  running: boolean;
  error: string | null;
}

let checks: Checks = { rows: null, running: false, error: null };
const subscribers = new Set<() => void>();
const set = (next: Partial<Checks>) => {
  checks = { ...checks, ...next };
  subscribers.forEach((f) => f());
};
let inFlight: Promise<void> | null = null;

/** While a row is being checked again, show what it said last time (if it's the same program). */
const keepLast = (found: ToolCheck[], last: ToolCheck[] | null) =>
  found.map((f) => {
    const old = last?.find((o) => o.name === f.name);
    return !f.checked && old?.checked && old.path === f.path ? { ...old, configured: f.configured, checked: false } : f;
  });

/** Locate every tool, then check what isn't known yet (everything, with `force`). Calls made while
 * one is running share it. */
export function refreshChecks(force = false): Promise<void> {
  if (inFlight) return inFlight;
  set({ running: true, error: null });
  inFlight = api
    .locateTools()
    .then((found) => {
      const rows = force ? found.map((f) => (f.path ? { ...f, checked: false } : f)) : found;
      set({ rows: keepLast(rows, checks.rows) });
      if (rows.every((r) => r.checked)) return;
      return api.checkSetup((c) => set({ rows: (checks.rows ?? []).map((r) => (r.name === c.name ? c : r)) }), force);
    })
    .catch((e) => set({ error: String(e) }))
    .finally(() => {
      inFlight = null;
      set({ running: false, rows: checks.rows && unanswered(checks.rows) });
    });
  return inFlight;
}

/** When a check is over, a row that never got its result says so instead of spinning forever (the app
 * restarted mid-check, say). */
export const NO_RESULT = "No result came back. Check again.";
const unanswered = (rows: ToolCheck[]) => rows.map((r) => (r.checked ? r : { ...r, checked: true, problem: NO_RESULT }));

/** Show where tools are right away (after a save, say), keeping the last results until they're rechecked. */
function showLocated(found: ToolCheck[]) {
  set({ rows: keepLast(found, checks.rows) });
}

/** For tests: forget every result. */
export function resetChecks() {
  inFlight = null;
  checks = { rows: null, running: false, error: null };
}

const subscribe = (f: () => void) => (subscribers.add(f), () => void subscribers.delete(f));

/** The shared checks. Starts one on mount and whenever `settings.json` changes. */
function useChecks() {
  const c = useSyncExternalStore(subscribe, () => checks);
  useEffect(() => {
    void refreshChecks();
    const un = listen("setup-changed", () => void refreshChecks());
    return () => void un.then((f) => f());
  }, []);
  return c;
}

/** Required tools with a problem: what stops sessions from opening. */
export const blocking = (checks: ToolCheck[]) => checks.filter((c) => c.required && c.problem);

/** Across the top of the main panel when a required tool is missing or broken. */
export function SetupBanner({ onOpen }: { onOpen: () => void }) {
  const { rows } = useChecks();
  const missing = rows ? blocking(rows) : [];
  if (!missing.length) return null;
  return (
    <div className="setup-banner" role="alert">
      <span>
        Claude sessions can't start yet: {missing.map((c) => `${c.name} (${c.problem})`).join(", ")}.
      </span>
      <button onClick={onOpen}>Set up</button>
    </div>
  );
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

/** Settings → Tools: what Docket found, and where to look instead. */
export function ToolsSection() {
  const { rows, running, error: checkError } = useChecks();
  const [saved, setSaved] = useState<ToolSettings | null>(null);
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .getToolSettings()
      .then((raw) => {
        // Older builds left out empty keys; don't trust the shape.
        const s: ToolSettings = { tools: raw?.tools ?? {}, extraPath: raw?.extraPath ?? [] };
        setSaved(s);
        setPaths(s.tools);
        setExtra(s.extraPath.join("\n"));
      })
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    load();
    const un = listen("setup-changed", load);
    return () => void un.then((f) => f());
  }, [load]);

  const form: ToolSettings = {
    tools: Object.fromEntries(Object.entries(paths).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
    extraPath: lines(extra),
  };
  const dirty = !!saved && JSON.stringify(form) !== JSON.stringify({ tools: saved.tools, extraPath: saved.extraPath });

  const save = () => {
    setBusy(true);
    setError(null);
    api
      .saveToolSettings(form)
      .then((found) => {
        showLocated(found);
        setSaved(form);
        void refreshChecks();
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="tools">
      <p className="muted">
        The programs Docket runs, found on your login shell's PATH. To use a different one, give its full path; leave it empty
        to use the one on PATH. Saved in <code>~/.docket/settings.json</code>.
      </p>
      {(error || checkError) && <p className="error">{error ?? checkError}</p>}
      <table>
        <thead>
          <tr>
            <th>Tool</th>
            <th>Found</th>
            <th>Path</th>
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((c) => (
            <tr key={c.name}>
              <td>
                <strong>{c.name}</strong>
                {!c.required && <span className="muted"> (optional)</span>}
                <div className="muted">{c.purpose}</div>
              </td>
              <td aria-busy={!c.checked}>
                {c.path && (
                  <div>
                    <code>{c.path}</code>
                    {c.version && <div className="muted">{c.version}</div>}
                  </div>
                )}
                {c.checked && c.path && c.checkedAt && <div className="muted small">{checkedAgo(c.checkedAt)}</div>}
                {!c.checked ? (
                  <Checking />
                ) : c.problem ? (
                  <div className={c.required ? "error" : "warn"}>
                    {c.problem}
                    {!c.path && !c.configured && (
                      <div className="muted">
                        Install: <code>{c.install}</code>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ok">Ready</div>
                )}
              </td>
              <td>
                {c.configurable ? (
                  <input
                    aria-label={`${c.name} path`}
                    value={paths[c.name] ?? ""}
                    placeholder="From PATH"
                    spellCheck={false}
                    onChange={(e) => setPaths({ ...paths, [c.name]: e.target.value })}
                  />
                ) : (
                  <span className="muted">Herdr starts it from your shell's PATH; change it in your shell config.</span>
                )}
              </td>
            </tr>
          ))}
          {!rows && !checkError && (
            <tr>
              <td colSpan={3}>
                <Checking />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <label className="field">
        <span>Extra PATH folders</span>
        <span className="muted">One per line, searched before the login shell's PATH, by Docket and its plugins.</span>
        <textarea
          aria-label="Extra PATH folders"
          rows={3}
          value={extra}
          placeholder="~/.local/bin"
          spellCheck={false}
          onChange={(e) => setExtra(e.target.value)}
        />
      </label>
      <div className="actions">
        <button disabled={busy || !dirty} onClick={save}>
          Save
        </button>
        <button disabled={busy || running} onClick={() => void refreshChecks(true)}>
          Check again
        </button>
        {running && rows && <Checking />}
      </div>
      <p className="muted">
        The first time Claude opens in a folder, it asks whether to trust it. Answer in the Claude panel; it asks once per folder.
      </p>
    </section>
  );
}

/** "checked just now", "checked 4 min ago": how old a reused result is. */
export function checkedAgo(at: number, now = Date.now() / 1000) {
  const min = Math.floor((now - at) / 60);
  if (min < 1) return "checked just now";
  if (min < 60) return `checked ${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `checked ${h} h ago` : `checked ${Math.floor(h / 24)} d ago`;
}

/** A small spinner with its label, for a row (or the table) still being checked. */
function Checking() {
  return (
    <span className="checking muted" role="status">
      <span className="spinner" aria-hidden="true" />
      Checking…
    </span>
  );
}
