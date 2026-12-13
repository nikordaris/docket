import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type ToolCheck, type ToolSettings } from "./lib/api";

/** Every tool check, run on mount and again whenever `settings.json` changes. */
function useChecks() {
  const [checks, setChecks] = useState<ToolCheck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(() => {
    api
      .checkSetup()
      .then((c) => (setChecks(c), setError(null)))
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    run();
    const un = listen("setup-changed", run);
    return () => void un.then((f) => f());
  }, [run]);
  return { checks, setChecks, error, run };
}

/** Required tools with a problem: what stops sessions from opening. */
export const blocking = (checks: ToolCheck[]) => checks.filter((c) => c.required && c.problem);

/** Across the top of the main panel when a required tool is missing or broken. */
export function SetupBanner({ onOpen }: { onOpen: () => void }) {
  const { checks } = useChecks();
  const missing = checks ? blocking(checks) : [];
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
  const { checks, setChecks, error: checkError, run } = useChecks();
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
      .then((c) => {
        setChecks(c);
        setSaved(form);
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
          {(checks ?? []).map((c) => (
            <tr key={c.name}>
              <td>
                <strong>{c.name}</strong>
                {!c.required && <span className="muted"> (optional)</span>}
                <div className="muted">{c.purpose}</div>
              </td>
              <td>
                {c.path && (
                  <div>
                    <code>{c.path}</code>
                    {c.version && <div className="muted">{c.version}</div>}
                  </div>
                )}
                {c.problem ? (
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
          {!checks && !checkError && (
            <tr>
              <td colSpan={3} className="muted">
                Checking…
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
        <button disabled={busy} onClick={run}>
          Check again
        </button>
      </div>
      <p className="muted">
        The first time Claude opens in a folder, it asks whether to trust it. Answer in the Claude panel; it asks once per folder.
      </p>
    </section>
  );
}
