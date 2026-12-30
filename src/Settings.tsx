import { useCallback, useEffect, useRef, useState } from "react";
import type { Page } from "./lib/api";
import { AgentsSection } from "./Agents";
import { PluginsSection } from "./Plugins";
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

const SECTIONS = { workspaces: "Workspaces", agents: "Agents", plugins: "Plugins", tools: "Tools" };
type Section = keyof typeof SECTIONS;
const STORE = "docket.settings.section";

/** Have Settings open on `section` next time. */
export const pickSection = (section: Section) => localStorage.setItem(STORE, section);

/** Settings: the workspaces, agents and plugins, and the tools Docket runs, one at a time. The
 * orchestrator, in the Claude panel, can change all of it too. `onFile` opens a file in the editor. */
export function SettingsPage({
  onOpen,
  onFile,
  onSection,
}: {
  onOpen: (p: Page) => void;
  onFile: (path: string) => void;
  /** Told the section shown, as it changes (the app reports it to the orchestrator). */
  onSection?: (section: Section) => void;
}) {
  const [section, setSection] = useState<Section>(() => {
    const s = localStorage.getItem(STORE);
    return s && s in SECTIONS ? (s as Section) : "workspaces";
  });
  useEffect(() => onSection?.(section), [section, onSection]);
  return (
    <div className="page">
      <h2>Settings</h2>
      <nav className="sections">
        {(Object.keys(SECTIONS) as Section[]).map((s) => (
          <button
            key={s}
            className={s === section ? "on" : ""}
            aria-current={s === section ? "page" : undefined}
            onClick={() => {
              pickSection(s);
              setSection(s);
            }}
          >
            {SECTIONS[s]}
          </button>
        ))}
      </nav>
      {section === "workspaces" && <WorkspacesSection onOpen={onOpen} />}
      {section === "agents" && <AgentsSection onFile={onFile} />}
      {section === "plugins" && <PluginsSection onFile={onFile} />}
      {section === "tools" && (
        <>
          <h3>Tools</h3>
          <ToolsSection />
        </>
      )}
      <p className="muted">Claude, in the panel, can do all of this for you. It asks you before it changes any of it.</p>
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
