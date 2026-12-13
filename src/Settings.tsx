import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type PluginInfo } from "./lib/api";
import { PluginsTable } from "./Plugins";
import { ToolsSection } from "./Setup";
import { Term } from "./Term";

export type SettingsSession =
  | { state: "idle" }
  | { state: "opening" }
  | { state: "live"; agent: string }
  | { state: "ended" }
  | { state: "error"; msg: string };

/** Global settings page: the tools Docket runs, and the source and workspace plugins. */
export function SettingsPage() {
  const [sourcePlugins, setSourcePlugins] = useState<PluginInfo[]>([]);
  const [workspacePlugins, setWorkspacePlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listPlugins("source").then(setSourcePlugins);
    api.listPlugins("workspace").then(setWorkspacePlugins);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  return (
    <div className="page">
      <h2>Settings</h2>
      {error && <p className="error">{error}</p>}
      <h3>Tools</h3>
      <ToolsSection />
      <h3>Source plugins</h3>
      <p className="muted">Source plugins know how to read a service, such as GitHub. Sources made from them put work items in the queue.</p>
      <PluginsTable
        kind="source"
        plugins={sourcePlugins}
        enabling="Enabling lets every source made from this plugin run its program on a timer."
        onChange={load}
        onError={setError}
      />
      <h3>Workspace plugins</h3>
      <p className="muted">Workspace plugins set up what an item is worked on in, such as a git worktree.</p>
      <PluginsTable
        kind="workspace"
        plugins={workspacePlugins}
        enabling="Enabling lets this plugin set up its folder in the dockets you add it to and prepare directories for each item you open."
        onChange={load}
        onError={setError}
      />
    </div>
  );
}

/** The plugin-writing Claude session. It starts when Settings is shown; after it ends, a new one
 * starts the next time Settings is shown. Lives in App so it survives leaving Settings. */
export const useSettingsSession = (active: boolean) => useAgentSession(active, api.openSettingsSession);

/** A Docket-owned Claude session (Settings, Docket home) that starts when its context is shown and,
 * after it ends, starts again the next time it's shown. */
export function useAgentSession(active: boolean, start: () => Promise<string>) {
  const [session, setSession] = useState<SettingsSession>({ state: "idle" });
  const opening = useRef(false);

  const open = useCallback(() => {
    if (opening.current) return;
    opening.current = true;
    setSession({ state: "opening" });
    start()
      .then((agent) => setSession({ state: "live", agent }))
      .catch((e) => setSession({ state: "error", msg: String(e) }))
      .finally(() => {
        opening.current = false;
      });
  }, [start]);

  useEffect(() => {
    if (active && session.state === "idle") open();
    if (!active && session.state === "ended") setSession({ state: "idle" });
  }, [active, session.state, open]);

  const ended = useCallback(() => setSession({ state: "ended" }), []);
  return { session, open, ended };
}

/** A Docket-owned session's body in the Claude panel. */
export function SettingsChat({
  session,
  onRetry,
  onExit,
  where = "Settings",
}: {
  session: SettingsSession;
  onRetry: () => void;
  onExit: () => void;
  /** Where the user goes to get a new session after this one ends. */
  where?: string;
}) {
  if (session.state === "live") return <Term spec={{ kind: "agent", agent: session.agent }} onExit={onExit} />;
  return (
    <div className="chat-empty">
      {(session.state === "opening" || session.state === "idle") && <p>Starting Claude…</p>}
      {session.state === "ended" && <p>The session ended. A new one starts the next time you open {where}.</p>}
      {session.state === "error" && (
        <>
          <p className="error">{session.msg}</p>
          <button onClick={onRetry}>Try again</button>
        </>
      )}
    </div>
  );
}
