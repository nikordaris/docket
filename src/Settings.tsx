import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type PluginInfo } from "./lib/api";
import { PluginsTable } from "./Plugins";
import { Term } from "./Term";

type Session = { state: "idle" } | { state: "opening" } | { state: "live"; agent: string } | { state: "ended" } | { state: "error"; msg: string };

/** Global settings: the plugins, and a Claude session that writes them. The session starts when the
 * screen is shown and stays attached while it's hidden. */
export function Settings({ active }: { active: boolean }) {
  const [sourcePlugins, setSourcePlugins] = useState<PluginInfo[]>([]);
  const [workspacePlugins, setWorkspacePlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session>({ state: "idle" });
  const opening = useRef(false);

  const load = useCallback(() => {
    api.listPlugins("source").then(setSourcePlugins);
    api.listPlugins("workspace").then(setWorkspacePlugins);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("sources-changed", load), listen("workspaces-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);

  const open = useCallback(() => {
    if (opening.current) return;
    opening.current = true;
    setSession({ state: "opening" });
    api
      .openSettingsSession()
      .then((agent) => setSession({ state: "live", agent }))
      .catch((e) => setSession({ state: "error", msg: String(e) }))
      .finally(() => {
        opening.current = false;
      });
  }, []);

  // Start on show; after the session ends, start a new one the next time Settings is shown.
  useEffect(() => {
    if (active && session.state === "idle") open();
    if (!active && session.state === "ended") setSession({ state: "idle" });
  }, [active, session.state, open]);

  return (
    <div className="settings">
      <div className="settings-main">
        <h2>Settings</h2>
        {error && <p className="error">{error}</p>}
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
          enabling="Enabling lets this plugin set up its folder in the workspaces you add it to and prepare directories for each item you open."
          onChange={load}
          onError={setError}
        />
      </div>
      <section className="settings-claude">
        <div className="chat-head">
          <span className="chat-title">Claude · writes and edits plugins</span>
        </div>
        {session.state === "live" ? (
          <Term spec={{ kind: "agent", agent: session.agent }} onExit={() => setSession({ state: "ended" })} />
        ) : (
          <div className="chat-empty">
            {(session.state === "opening" || session.state === "idle") && <p>Starting Claude…</p>}
            {session.state === "ended" && <p>The session ended. A new one starts the next time you open Settings.</p>}
            {session.state === "error" && (
              <>
                <p className="error">{session.msg}</p>
                <button onClick={open}>Try again</button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
