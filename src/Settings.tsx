import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Page, type PluginInfo } from "./lib/api";
import { PluginsTable } from "./Plugins";
import { ToolsSection } from "./Setup";
import { Term } from "./Term";
import { WorkspacesSection } from "./Workspaces";

/** A Docket-owned Claude session, as the panel shows it (see `useAgentSession`). */
export type AgentSessionState =
  | { state: "idle" }
  | { state: "opening" }
  | { state: "live"; agent: string }
  | { state: "ended" }
  | { state: "error"; msg: string };

/** Global settings page: the tools Docket runs, the workspaces, and the source and workspace plugins. The
 * orchestrator, in the Claude panel, can write plugins and change all of this too. */
export function SettingsPage({ onOpen }: { onOpen: (p: Page) => void }) {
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
      <p className="muted">Claude, in the panel, can do all of this for you: write a plugin, turn one on once you approve, and change these settings.</p>
      <h3>Tools</h3>
      <ToolsSection />
      <WorkspacesSection onOpen={onOpen} />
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
        enabling="Enabling lets this plugin set up the workspaces you make from it and prepare directories for each item you open."
        onChange={load}
        onError={setError}
      />
    </div>
  );
}

/** A Docket-owned Claude session (the orchestrator) that starts when it's shown and, after it ends, starts again the next time it's shown or on Start again. */
export function useAgentSession(active: boolean, start: () => Promise<string>) {
  const [session, setSession] = useState<AgentSessionState>({ state: "idle" });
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

/** A Docket-owned session's terminal, or what it's doing instead. */
export function AgentChat({
  session,
  onRetry,
  onExit,
  watch = false,
}: {
  session: AgentSessionState;
  onRetry: () => void;
  onExit: () => void;
  /** Read-only: no typing, no resizing it. */
  watch?: boolean;
}) {
  if (session.state === "live")
    return <Term key={watch ? "watch" : "type"} spec={{ kind: "agent", agent: session.agent }} watch={watch} onExit={onExit} />;
  return (
    <div className="chat-empty">
      {(session.state === "opening" || session.state === "idle") && <p>Starting Claude…</p>}
      {session.state === "ended" && (
        <>
          <p>The session ended.</p>
          <button onClick={onRetry}>Start again</button>
        </>
      )}
      {session.state === "error" && (
        <>
          <p className="error">{session.msg}</p>
          <button onClick={onRetry}>Try again</button>
        </>
      )}
    </div>
  );
}
