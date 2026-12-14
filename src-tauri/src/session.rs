//! Opening an item: its workspace directory, settings, Herdr workspace and Claude agent.
use crate::hooks;
use crate::store::{Status, Store, DocketBinding};
use crate::tools::Tools;
use crate::docket::{self, DocketError};
pub use crate::flow::Mode;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Session {
    pub agent: String,
    pub cwd: PathBuf,
}

#[derive(Debug, thiserror::Error)]
pub enum OpenError {
    #[error("no item `{0}`")]
    NoItem(String),
    #[error(transparent)]
    Workspace(#[from] DocketError),
    #[error("herdr: {0}")]
    Herdr(String),
    #[error("{0}")]
    Sandbox(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

/// The Herdr operations Docket needs.
pub trait Herdr: Send + Sync {
    fn ensure_server(&self) -> Result<(), String>;
    /// Whether an agent with this name is registered and Claude is still running in it. Herdr keeps
    /// a name registered after its program exits (the pane drops back to a shell); that counts as
    /// not alive, and attaching to it just detaches.
    fn agent_alive(&self, name: &str) -> bool;
    /// Close the workspace holding the agent with this name, alive or not, wherever it is (its
    /// workspace may carry another label, e.g. an item's old slug). No-op when there is none.
    fn close_agent(&self, name: &str) -> Result<(), String>;
    /// Registered agents: name, and whether its program is running.
    fn list_agents(&self) -> Result<Vec<(String, bool)>, String>;
    /// Close any workspace with this label (left over from an agent that has gone).
    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String>;
    /// Returns the root pane id.
    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String>;
    fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String>;
    /// Each registered agent's state: `idle`, `working`, `blocked` (on a dialog), `done` or
    /// `unknown`.
    fn agent_statuses(&self) -> Result<Vec<(String, String)>, String>;
    /// Type a prompt into an agent and submit it. Refused (`agent_blocked`) while it's on a dialog.
    fn prompt(&self, name: &str, text: &str) -> Result<(), String>;
}

/// Herdr session from `$DOCKET_HERDR_SESSION` (set by `npm run dev` so a dev build never touches
/// the installed app's agents); `None` means Herdr's default session. With `$DOCKET_HOME` set too
/// (every dev checkout has its own), the session gets that home's hash: agent names come from item
/// slugs, so two checkouts sharing one session would adopt each other's agents.
pub fn session_from_env() -> Option<String> {
    let base = std::env::var("DOCKET_HERDR_SESSION").ok().filter(|s| !s.is_empty())?;
    Some(herdr_session(&base, std::env::var("DOCKET_HOME").ok().as_deref()))
}

fn herdr_session(base: &str, home: Option<&str>) -> String {
    use sha2::{Digest, Sha256};
    match home.filter(|h| !h.is_empty()) {
        Some(h) => format!("{base}-{}", &hex::encode(Sha256::digest(h.as_bytes()))[..8]),
        None => base.to_string(),
    }
}

/// `dk-<first 12 hex of sha256(slug)>`. Hashes the whole slug, source included: the same work item
/// (e.g. one PR) can come from two sources, or back under a new source name, and each item needs its
/// own agent. A name shared with a stale agent made Open attach to that dead agent.
pub fn agent_name(slug: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = hex::encode(Sha256::digest(slug.as_bytes()));
    format!("dk-{}", &h[..12])
}

/// The agent for one of the item's two sessions: `dk-<12 hex>-plan` or `-build`. Plain
/// `agent_name` is the single session items had before.
pub fn mode_agent(slug: &str, mode: Mode) -> String {
    format!("{}-{}", agent_name(slug), mode.as_str())
}

/// The Herdr workspace label for one of the item's sessions.
pub fn mode_label(slug: &str, mode: Mode) -> String {
    format!("{slug}-{}", mode.as_str())
}

/// Every agent name an item can have: its sessions, and the single one from before. The order
/// matters to [`chat_agent`]: build, then review, then planning.
pub fn item_agents(slug: &str) -> [String; 4] {
    [mode_agent(slug, Mode::Plan), mode_agent(slug, Mode::Review), mode_agent(slug, Mode::Build), agent_name(slug)]
}

/// The session that fits the item's stage: the build session once the plan is locked, else the
/// planning one.
pub fn current_mode(store: &Store, slug: &str) -> Mode {
    match crate::flow::read(store, slug).stage {
        crate::flow::Stage::Build => Mode::Build,
        _ => Mode::Plan,
    }
}

/// The agent a chat panel for `mode` attaches to. Without a mode: the item's build session if it
/// runs, else its planning session, else the single session from before.
pub fn chat_agent(herdr: &dyn Herdr, slug: &str, mode: Option<Mode>) -> String {
    match mode {
        Some(m) => mode_agent(slug, m),
        None => item_agents(slug)
            .into_iter()
            .rev()
            .skip(1)
            .chain([agent_name(slug)])
            .find(|a| herdr.agent_alive(a))
            .unwrap_or_else(|| mode_agent(slug, Mode::Plan)),
    }
}

/// Open (or attach to) one of the item's two Claude sessions, in its docket: the planning session
/// (researches, writes the plan, changes no code) or the build session (builds, keeps the
/// Artifact). Both can run at once; each keeps its own conversation for the item's life. The
/// docket's workspace plugins prepare the item's directories now (e.g. a git worktree). An item
/// in no docket (from before sources belonged to dockets, with its source gone) runs in its own
/// folder.
pub fn open_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, mode: Mode) -> Result<Session, OpenError> {
    open(store, tools, herdr, slug, mode, None)
}

/// Restart one of the item's sessions: end its Claude and start it again with fresh settings, hooks
/// and skills, resuming its conversation when Claude still has it. For a session that's stuck (a
/// hook from an old install blocks every prompt, it never saw a skill) and won't take a prompt to
/// fix it.
pub fn restart_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, mode: Mode) -> Result<Session, OpenError> {
    herdr.ensure_server().map_err(OpenError::Herdr)?;
    herdr.close_agent(&mode_agent(slug, mode)).map_err(OpenError::Herdr)?;
    herdr.close_workspaces_labeled(&mode_label(slug, mode)).map_err(OpenError::Herdr)?;
    let resume = std::fs::read_to_string(session_id_file(store, slug, mode))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|id| claude_has_conversation(id));
    open(store, tools, herdr, slug, mode, resume)
}

/// Where the session-start hook notes Claude's session id (`session_start.py`).
pub fn session_id_file(store: &Store, slug: &str, mode: Mode) -> PathBuf {
    store.item_dir(slug).join(format!("claude-session.{}", mode.as_str()))
}

/// Whether Claude Code still has conversation `id` to resume (`--resume` fails without it, and the
/// session would end at once).
fn claude_has_conversation(id: &str) -> bool {
    let config = std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".claude")));
    config.is_some_and(|c| has_conversation_in(&c, id))
}

/// Whether Claude's config folder has a transcript for `id`, in any project.
fn has_conversation_in(config: &Path, id: &str) -> bool {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return false;
    }
    std::fs::read_dir(config.join("projects")).into_iter().flatten().flatten().any(|d| d.path().join(format!("{id}.jsonl")).is_file())
}

/// Close Docket agents (`dk-*`) whose Claude has exited and that no current item would use, e.g.
/// one left behind when its source was removed or renamed. Live agents are left alone. Returns the
/// names closed.
pub fn sweep_ended(store: &Store, herdr: &dyn Herdr) -> Result<Vec<String>, String> {
    herdr.ensure_server()?;
    let mut keep: std::collections::HashSet<String> =
        store.list_items().map_err(|e| e.to_string())?.iter().flat_map(|i| item_agents(&i.slug)).collect();
    keep.insert(crate::settings_session::AGENT.to_string());
    for d in store.list_dockets().map_err(|e| e.to_string())? {
        keep.insert(crate::docket_session::agent(&d.name));
    }
    let mut closed = Vec::new();
    for (name, running) in herdr.list_agents()? {
        if name.starts_with("dk-") && !running && !keep.contains(&name) {
            herdr.close_agent(&name)?;
            closed.push(name);
        }
    }
    Ok(closed)
}

/// End the item's session. Each workspace plugin then releases what it made for the item (the git
/// plugin removes the worktree; commits stay on their branch). The item stays in its
/// docket, with its folder and notes, and the next open prepares it again.
/// The session is always ended. If a plugin fails to release its directories, the item keeps them
/// on record (so ending again retries the cleanup) unless `force`; the failures are returned either way.
pub fn close_item(store: &Store, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    herdr.ensure_server().map_err(OpenError::Herdr)?;
    // Closing the item's Herdr workspace ends its agent (and frees the worktree). The agent's own
    // workspace too, in case it was started under another label.
    for a in item_agents(slug) {
        herdr.close_agent(&a).map_err(OpenError::Herdr)?;
    }
    for label in [slug.to_string(), mode_label(slug, Mode::Plan), mode_label(slug, Mode::Build), mode_label(slug, Mode::Review)] {
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
    }
    let errors = match &item.docket {
        Some(b) => docket::release(store, &b.name, &item),
        None => vec![],
    };
    let released = errors.is_empty() || force;
    store.update_item(slug, |now| {
        let mut r = now?;
        r.session = None;
        if released {
            if let Some(b) = &mut r.docket {
                b.dirs.clear();
            }
        }
        Some(r)
    })?;
    if released {
        let _ = std::fs::remove_file(store.item_dir(slug).join("context.json"));
    }
    Ok(errors)
}

fn open(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, mode: Mode, resume: Option<String>) -> Result<Session, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    let item_dir = store.item_dir(slug);
    let name = mode_agent(slug, mode);
    let label = mode_label(slug, mode);

    let ws_name = item.docket.as_ref().map(|b| b.name.clone());
    let (cwd, prepared) = match &ws_name {
        Some(w) => {
            let a = docket::attach(store, w, &item)?;
            (a.cwd, a.prepared)
        }
        None => (item_dir.clone(), vec![]),
    };
    let dirs: Vec<PathBuf> = prepared.iter().flat_map(|p| p.dirs.clone()).collect();
    let binding = ws_name.map(|w| DocketBinding { name: w, cwd: cwd.clone(), dirs: dirs.clone() });
    hooks::write_context(store, slug, binding.as_ref(), &prepared)?;

    herdr.ensure_server().map_err(OpenError::Herdr)?;
    if !herdr.agent_alive(&name) {
        // The settings require the sandbox, so Claude would refuse to start without it. Say why here.
        if let Some(msg) = hooks::sandbox_missing(tools) {
            return Err(OpenError::Sandbox(msg));
        }
        let settings = hooks::write_settings(store, tools, slug, &cwd, &dirs, mode)?;
        let mcp = hooks::write_mcp_config(store, slug, mode)?;
        // Clear out whatever is left of an ended session, so the new agent can take the name.
        herdr.close_agent(&name).map_err(OpenError::Herdr)?;
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
        let env = vec![
            ("DOCKET_ITEM".to_string(), item_dir.display().to_string()),
            ("DOCKET_SESSION".to_string(), mode.as_str().to_string()),
        ];
        let pane = herdr.create_workspace(&cwd, &label, &env).map_err(OpenError::Herdr)?;
        // Plugin directories come in through the settings' additionalDirectories (file access
        // only), not --add-dir, which would also load skills and agents found there.
        // --mcp-config takes several values, so a flag must follow it.
        let mut args = vec![
            "--mcp-config".into(),
            mcp.display().to_string(),
            "--settings".into(),
            settings.display().to_string(),
            "--remote-control".into(),
            format!("{} · {}", item.title, mode.as_str()),
        ];
        if let Some(id) = &resume {
            args.extend(["--resume".into(), id.clone()]);
        }
        herdr.start_agent(&name, &pane, &args).map_err(OpenError::Herdr)?;
    }
    // Starting work on it puts it in progress, whatever it was (opening a done or declined item
    // revives it). Ending the session later leaves the status alone.
    if item.session.as_deref() != Some(&name) || item.docket != binding || item.status != Status::InProgress {
        store.update_item(slug, |now| {
            let mut r = now?;
            r.session = Some(name.clone());
            r.docket = binding.clone();
            r.status = Status::InProgress;
            Some(r)
        })?;
    }
    Ok(Session { agent: name, cwd })
}

/// How long to wait for a new pane's shell to reach its prompt.
/// Prompts like starship can take a while to draw in a big repo.
const PANE_READY_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

/// Run `start` (a Herdr `agent start`), retrying while the pane is still busy. A new pane's login
/// shell takes a moment to reach its prompt, and until then Herdr answers `agent_pane_busy`.
fn start_when_ready(
    mut start: impl FnMut() -> Result<(), String>,
    wait: std::time::Duration,
    every: std::time::Duration,
) -> Result<(), String> {
    let deadline = std::time::Instant::now() + wait;
    loop {
        match start() {
            Ok(()) => return Ok(()),
            // Claude is waiting on a dialog (e.g. folder trust); the agent exists and the chat
            // panel shows the dialog.
            Err(e) if e.starts_with("agent_not_ready") => return Ok(()),
            Err(e) if e.starts_with("agent_pane_busy") && std::time::Instant::now() < deadline => {
                std::thread::sleep(every)
            }
            Err(e) => return Err(e),
        }
    }
}

/// Whether an `agent get` reply shows the agent's program running: Herdr reports its kind (e.g.
/// `"agent": "claude"`) only while it is.
fn agent_running(v: &serde_json::Value) -> bool {
    agent_kind(&v["result"]["agent"])
}

/// Whether one agent entry (from `agent get` or `agent list`) has a running program.
fn agent_kind(a: &serde_json::Value) -> bool {
    a["agent"].as_str().is_some_and(|k| !k.is_empty())
}

/// One `agent list` entry's name and state. An agent whose program has exited is `unknown`.
fn agent_status(a: &serde_json::Value) -> Option<(String, String)> {
    let name = a["name"].as_str()?.to_string();
    let status = match a["agent_status"].as_str() {
        Some(s) if agent_kind(a) => s.to_string(),
        _ => "unknown".to_string(),
    };
    Some((name, status))
}

/// A Herdr CLI reply. Results come as JSON on stdout; errors as `{"error":{"code","message"}}`,
/// on stderr. Errors become `"<code>: <message>"` so callers can match on the code.
fn parse_reply(ok: bool, stdout: &str, stderr: &str) -> Result<serde_json::Value, String> {
    let json = |s: &str| serde_json::from_str::<serde_json::Value>(s.trim()).ok();
    let v = json(stdout).filter(|v| !v.is_null()).or_else(|| json(stderr)).unwrap_or(serde_json::Value::Null);
    if ok && v.get("error").is_none() {
        return Ok(v);
    }
    let code = v["error"]["code"].as_str().unwrap_or("");
    Err(match v["error"]["message"].as_str() {
        Some(msg) if !code.is_empty() => format!("{code}: {msg}"),
        Some(msg) => msg.to_string(),
        None => format!("{} {}", stdout.trim(), stderr.trim()).trim().to_string(),
    })
}

/// The real Herdr, through its CLI.
pub struct HerdrCli {
    pub tools: Tools,
    /// Herdr session name; `None` is Herdr's default session (shared with the Herdr TUI).
    pub session: Option<String>,
}

impl HerdrCli {
    fn herdr(&self) -> std::process::Command {
        let mut c = self.tools.cmd("herdr");
        if let Some(s) = &self.session {
            c.args(["--session", s]);
        }
        c
    }

    fn run(&self, args: &[&str]) -> Result<serde_json::Value, String> {
        let o = self.herdr().args(args).output().map_err(|e| format!("cannot run herdr: {e}"))?;
        parse_reply(o.status.success(), &String::from_utf8_lossy(&o.stdout), &String::from_utf8_lossy(&o.stderr))
    }

    fn server_running(&self) -> bool {
        self.herdr()
            .args(["status", "server"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("status: running"))
            .unwrap_or(false)
    }
}

impl Herdr for HerdrCli {
    fn ensure_server(&self) -> Result<(), String> {
        if self.server_running() {
            return Ok(());
        }
        // `herdr server` runs the headless server in the foreground. Start it detached, in its
        // own process group, so it keeps running after Docket quits; then wait until it answers.
        let mut c = self.herdr();
        c.arg("server")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            c.process_group(0);
        }
        let mut child = c.spawn().map_err(|e| format!("cannot start herdr server: {e}"))?;
        // Reap it whenever it exits so it never lingers as a zombie.
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        for _ in 0..100 {
            if self.server_running() {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        Err("the Herdr server did not start; run `herdr status` in a terminal".into())
    }

    fn agent_alive(&self, name: &str) -> bool {
        self.run(&["agent", "get", name]).is_ok_and(|v| agent_running(&v))
    }

    fn list_agents(&self) -> Result<Vec<(String, bool)>, String> {
        let v = self.run(&["agent", "list"])?;
        let list = v["result"]["agents"].as_array().cloned().unwrap_or_default();
        Ok(list
            .iter()
            .filter_map(|a| {
                let name = a["name"].as_str()?.to_string();
                Some((name, agent_kind(a)))
            })
            .collect())
    }

    fn agent_statuses(&self) -> Result<Vec<(String, String)>, String> {
        let v = self.run(&["agent", "list"])?;
        let list = v["result"]["agents"].as_array().cloned().unwrap_or_default();
        Ok(list.iter().filter_map(agent_status).collect())
    }

    fn prompt(&self, name: &str, text: &str) -> Result<(), String> {
        self.run(&["agent", "prompt", name, text]).map(|_| ())
    }

    fn close_agent(&self, name: &str) -> Result<(), String> {
        let v = match self.run(&["agent", "get", name]) {
            Ok(v) => v,
            Err(e) if e.starts_with("agent_not_found") => return Ok(()),
            Err(e) => return Err(e),
        };
        match v["result"]["agent"]["workspace_id"].as_str() {
            Some(id) => self.run(&["workspace", "close", id]).map(|_| ()),
            None => Ok(()),
        }
    }

    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String> {
        let v = self.run(&["workspace", "list"])?;
        let list = v["result"]["workspaces"].as_array().cloned().unwrap_or_default();
        for w in list {
            if w["label"].as_str() == Some(label) {
                if let Some(id) = w["workspace_id"].as_str() {
                    self.run(&["workspace", "close", id])?;
                }
            }
        }
        Ok(())
    }

    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String> {
        let cwd = cwd.display().to_string();
        let envs: Vec<String> = env.iter().map(|(k, v)| format!("{k}={v}")).collect();
        let mut args = vec!["workspace", "create", "--cwd", &cwd, "--label", label, "--no-focus"];
        for e in &envs {
            args.push("--env");
            args.push(e);
        }
        let v = self.run(&args)?;
        v["result"]["root_pane"]["pane_id"].as_str().map(str::to_string).ok_or_else(|| "no pane id in herdr reply".into())
    }

    fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String> {
        let mut a: Vec<&str> = vec!["agent", "start", name, "--kind", "claude", "--pane", pane, "--timeout", "60000", "--"];
        a.extend(args.iter().map(String::as_str));
        start_when_ready(|| self.run(&a).map(|_| ()), PANE_READY_WAIT, std::time::Duration::from_millis(200))
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::store::{ItemRecord, SourceState};
    use std::sync::Mutex;

    #[derive(Default)]
    pub(crate) struct FakeHerdr {
        /// Agents with Claude running.
        pub(crate) agents: Mutex<Vec<String>>,
        /// Registered agents whose Claude has exited.
        pub(crate) dead: Mutex<Vec<String>>,
        pub(crate) calls: Mutex<Vec<String>>,
        /// Each started agent's workspace label, and the label of the workspace made last.
        pub(crate) labels: Mutex<std::collections::HashMap<String, String>>,
        pub(crate) last_label: Mutex<String>,
        /// Agents' states other than `idle` (live agents default to idle).
        pub(crate) statuses: Mutex<std::collections::HashMap<String, String>>,
    }

    impl Herdr for FakeHerdr {
        fn ensure_server(&self) -> Result<(), String> {
            Ok(())
        }
        fn agent_alive(&self, name: &str) -> bool {
            self.agents.lock().unwrap().iter().any(|a| a == name)
        }
        fn list_agents(&self) -> Result<Vec<(String, bool)>, String> {
            let live = self.agents.lock().unwrap().iter().map(|a| (a.clone(), true)).collect::<Vec<_>>();
            Ok(live.into_iter().chain(self.dead.lock().unwrap().iter().map(|a| (a.clone(), false))).collect())
        }
        fn close_agent(&self, name: &str) -> Result<(), String> {
            let mut agents = self.agents.lock().unwrap();
            let mut dead = self.dead.lock().unwrap();
            if agents.iter().chain(dead.iter()).any(|a| a == name) {
                agents.retain(|a| a != name);
                dead.retain(|a| a != name);
                self.calls.lock().unwrap().push(format!("close-agent {name}"));
            }
            Ok(())
        }
        fn close_workspaces_labeled(&self, label: &str) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("close {label}"));
            let labels = self.labels.lock().unwrap();
            // Agents started outside any workspace this fake made count as in every one.
            self.agents.lock().unwrap().retain(|a| labels.get(a).is_some_and(|l| l != label));
            Ok(())
        }
        fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String> {
            self.calls.lock().unwrap().push(format!("create {label} {} {}", cwd.display(), env[0].0));
            *self.last_label.lock().unwrap() = label.to_string();
            Ok("w1:p1".into())
        }
        fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("start {name} {pane} {}", args.join(" ")));
            self.labels.lock().unwrap().insert(name.into(), self.last_label.lock().unwrap().clone());
            self.agents.lock().unwrap().push(name.into());
            Ok(())
        }
        fn agent_statuses(&self) -> Result<Vec<(String, String)>, String> {
            let st = self.statuses.lock().unwrap();
            let live = self.agents.lock().unwrap().iter().map(|a| (a.clone(), st.get(a).cloned().unwrap_or_else(|| "idle".into()))).collect::<Vec<_>>();
            Ok(live.into_iter().chain(self.dead.lock().unwrap().iter().map(|a| (a.clone(), "unknown".into()))).collect())
        }
        fn prompt(&self, name: &str, text: &str) -> Result<(), String> {
            if self.statuses.lock().unwrap().get(name).is_some_and(|s| s == "blocked") {
                return Err("agent_blocked: on a dialog".into());
            }
            self.calls.lock().unwrap().push(format!("prompt {name}: {text}"));
            Ok(())
        }
    }

    fn item(store: &Store, slug: &str, session: Option<&str>) {
        store
            .write_item(&ItemRecord {
                slug: slug.into(),
                source: "manual".into(),
                id: "x".into(),
                title: "Look at this".into(),
                updated_at: "2026-12-10".into(),
                tags: Default::default(),
                user_tags: Default::default(),
                payload: serde_json::Value::Null,
                status: Status::Triage,
                source_state: SourceState::Open,
                session: session.map(str::to_string),
                docket: None,
            })
            .unwrap();
    }

    #[test]
    fn ended_session_is_cleared_and_started_again() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        let name = mode_agent(slug, Mode::Plan);
        item(&store, slug, Some(&name));
        let herdr = FakeHerdr::default();
        // Claude exited, but Herdr still has the name, in a workspace under some other label.
        herdr.dead.lock().unwrap().push(name.clone());
        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        let calls = herdr.calls.lock().unwrap().clone();
        let at = |p: &str| calls.iter().position(|c| c.starts_with(p)).unwrap_or_else(|| panic!("no {p}: {calls:?}"));
        assert!(at(&format!("close-agent {name}")) < at("start "), "{calls:?}");
        assert!(herdr.agent_alive(&name));
    }

    #[test]
    fn restart_starts_claude_again_resuming_only_a_conversation_it_has() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        let name = mode_agent(slug, Mode::Plan);
        item(&store, slug, Some(&name));
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        // The hook noted a session id, but Claude has no transcript for it: start fresh.
        std::fs::write(session_id_file(&store, slug, Mode::Plan), "no-such-conversation-0000").unwrap();
        restart_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        let calls = herdr.calls.lock().unwrap().clone();
        let starts: Vec<_> = calls.iter().filter(|c| c.starts_with("start ")).collect();
        assert_eq!(starts.len(), 2, "{calls:?}");
        assert!(!starts[1].contains("--resume"), "{calls:?}");
        let closed = calls.iter().position(|c| c == &format!("close-agent {name}")).unwrap();
        assert!(closed < calls.iter().rposition(|c| c.starts_with("start ")).unwrap());
        assert!(herdr.agent_alive(&name));
        // With the transcript there, it resumes.
        let config = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(config.path().join("projects/-w-item")).unwrap();
        std::fs::write(config.path().join("projects/-w-item/abc-123.jsonl"), "{}").unwrap();
        assert!(has_conversation_in(config.path(), "abc-123"));
        assert!(!has_conversation_in(config.path(), "abc-124"));
        assert!(!has_conversation_in(config.path(), "../abc-123"));
    }

    #[test]
    fn end_session_closes_the_agent_wherever_it_is() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        let name = agent_name(slug);
        item(&store, slug, Some(&name));
        let herdr = FakeHerdr::default();
        herdr.dead.lock().unwrap().push(name.clone());
        close_item(&store, &herdr, slug, false).unwrap();
        assert!(herdr.calls.lock().unwrap().contains(&format!("close-agent {name}")));
        assert!(herdr.dead.lock().unwrap().is_empty());
    }

    #[test]
    fn sweep_closes_only_ended_agents_nobody_uses() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let herdr = FakeHerdr::default();
        let mine = mode_agent(slug, Mode::Build);
        herdr.dead.lock().unwrap().extend([mine.clone(), "dk-orphan".into(), "other".into(), "dk-settings".into()]);
        herdr.agents.lock().unwrap().push("dk-live-orphan".into());
        assert_eq!(sweep_ended(&store, &herdr).unwrap(), vec!["dk-orphan".to_string()]);
        assert_eq!(*herdr.dead.lock().unwrap(), vec![mine, "other".to_string(), "dk-settings".to_string()]);
        assert_eq!(*herdr.agents.lock().unwrap(), vec!["dk-live-orphan".to_string()]);
    }

    #[test]
    fn planning_and_build_sessions_run_side_by_side() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let herdr = FakeHerdr::default();
        let plan = open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        let build = open_item(&store, &Tools::current(), &herdr, slug, Mode::Build).unwrap();
        assert_eq!((plan.agent.clone(), build.agent.clone()), (mode_agent(slug, Mode::Plan), mode_agent(slug, Mode::Build)));
        assert!(herdr.agent_alive(&plan.agent) && herdr.agent_alive(&build.agent), "starting the build session leaves the planner running");
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(!calls.iter().any(|c| c == &format!("close-agent {}", plan.agent)), "{calls:?}");
        assert!(calls.iter().any(|c| c.starts_with(&format!("create {slug}-build "))), "{calls:?}");
        assert!(store.item_dir(slug).join("settings.build.json").exists());

        // The chat panel attaches to the session asked for; without a mode, the build session.
        assert_eq!(chat_agent(&herdr, slug, Some(Mode::Plan)), plan.agent);
        assert_eq!(chat_agent(&herdr, slug, None), build.agent);

        // Ending the session ends both, and a leftover single-session agent from before.
        herdr.dead.lock().unwrap().push(agent_name(slug));
        close_item(&store, &herdr, slug, false).unwrap();
        assert!(herdr.agents.lock().unwrap().is_empty() && herdr.dead.lock().unwrap().is_empty());
    }

    #[test]
    fn the_stage_picks_the_session() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        assert_eq!(current_mode(&store, slug), Mode::Plan);
        crate::flow::start_plan(&store, slug).unwrap();
        std::fs::write(store.item_dir(slug).join("plan.md"), "# Plan\n").unwrap();
        crate::flow::implement(&store, slug, true).unwrap().unwrap();
        assert_eq!(current_mode(&store, slug), Mode::Build);
    }

    #[test]
    fn statuses_come_from_the_agent_list() {
        let live = serde_json::json!({"name": "dk-x-plan", "agent": "claude", "agent_status": "working"});
        let gone = serde_json::json!({"name": "dk-y-plan", "agent_status": "idle"});
        assert_eq!(agent_status(&live), Some(("dk-x-plan".into(), "working".into())));
        assert_eq!(agent_status(&gone), Some(("dk-y-plan".into(), "unknown".into())), "its program exited");
    }

    #[test]
    fn agent_running_needs_a_kind() {
        let live = serde_json::json!({"result": {"agent": {"agent": "claude", "name": "dk-x"}}});
        let ended = serde_json::json!({"result": {"agent": {"agent_status": "unknown", "name": "dk-x"}}});
        assert!(agent_running(&live));
        assert!(!agent_running(&ended));
    }

    #[test]
    fn same_item_id_from_two_sources_gets_two_agents() {
        let id = "62486e508c75";
        let a = agent_name(&format!("source-a-{id}"));
        let b = agent_name(&format!("source-b-{id}"));
        assert_ne!(a, b);
        assert!(a.starts_with("dk-") && a.len() == 15, "{a}");
        assert_eq!(a, agent_name(&format!("source-a-{id}")));
    }

    #[test]
    fn missing_agent_is_recreated() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", Some(&mode_agent("manual-0123456789ab", Mode::Plan)));
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab", Mode::Plan).unwrap();
        assert_eq!(s.agent, mode_agent("manual-0123456789ab", Mode::Plan));
        assert_eq!(s.cwd, store.item_dir("manual-0123456789ab"));
        let calls = herdr.calls.lock().unwrap().clone();
        assert_eq!(calls.len(), 3, "{calls:?}");
        assert!(calls[1].starts_with("create manual-0123456789ab-plan "), "{calls:?}");
        assert!(calls[2].contains("--settings") && calls[2].contains("--remote-control Look at this · plan"));
        assert!(store.item_dir("manual-0123456789ab").join("settings.plan.json").exists());
        let mcp = store.item_dir("manual-0123456789ab").join("mcp.plan.json");
        assert!(calls[2].contains(&format!("--mcp-config {} --settings", mcp.display())), "{}", calls[2]);
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&mcp).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:manual-0123456789ab:plan");

        // Second open finds the live agent and starts nothing.
        open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab", Mode::Plan).unwrap();
        assert_eq!(herdr.calls.lock().unwrap().len(), 3);
    }

    /// Put the item in docket `ws`, as sync does: bound, nothing prepared.
    fn in_docket(store: &Store, slug: &str, ws: &str) {
        let mut it = store.read_item(slug).unwrap().unwrap();
        it.docket = Some(DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![] });
        store.write_item(&it).unwrap();
    }

    #[test]
    fn opening_prepares_the_item_in_its_own_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        assert!(!store.docket_dir("docket").join("code/wt/one").exists(), "nothing prepared before opening");
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        // Claude starts in the item's data folder in the docket; the plugin's worktree is an
        // additional directory in the settings, not --add-dir.
        let want = store.docket_item_dir("docket", slug).canonicalize().unwrap();
        assert_eq!(s.cwd, want);
        let wt = store.docket_dir("docket").join("code/wt/one").canonicalize().unwrap();
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), &b.cwd, &b.dirs), ("docket", &want, &vec![wt.clone()]));
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls[1].starts_with(&format!("create {slug}-plan {}", want.display())), "{calls:?}");
        assert!(!calls[2].contains("--add-dir"), "{calls:?}");
        let settings: serde_json::Value =
            serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.plan.json")).unwrap()).unwrap();
        assert_eq!(settings["permissions"]["additionalDirectories"][0], wt.display().to_string());
        let ctx = std::fs::read_to_string(store.item_dir(slug).join("context.json")).unwrap();
        assert!(ctx.contains("repo at wt/one"), "{ctx}");
    }

    #[test]
    fn ending_the_session_releases_dirs_and_keeps_the_item_in_its_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        std::fs::write(store.docket_item_dir("docket", slug).join("notes/a.md"), "kept").unwrap();

        assert_eq!(store.read_item(slug).unwrap().unwrap().status, Status::InProgress, "opening starts work");
        assert!(close_item(&store, &herdr, slug, false).unwrap().is_empty());
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.status, Status::InProgress, "ending the session keeps it in progress");
        let b = it.docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0));
        assert!(herdr.agents.lock().unwrap().is_empty());
        // The plugin's directory for the item is gone; notes stay. Opening again prepares it again.
        assert!(!store.docket_dir("docket").join("code/wt/one").exists());
        assert!(store.docket_item_dir("docket", slug).join("notes/a.md").exists());
        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        assert!(store.docket_dir("docket").join("code/wt/one").exists());
    }

    #[test]
    fn failed_cleanup_keeps_the_dirs_on_record_unless_forced() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        std::fs::write(store.root.join("ctl/release.fail"), "").unwrap();

        let errors = close_item(&store, &herdr, slug, false).unwrap();
        assert_eq!(errors.len(), 1, "{errors:?}");
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.docket.unwrap().dirs.len(), 1, "still on record so ending again retries");
        assert!(store.docket_dir("docket").join("code/wt/one").exists());

        std::fs::remove_file(store.root.join("ctl/release.fail")).unwrap();
        assert!(close_item(&store, &herdr, slug, false).unwrap().is_empty());
        assert!(!store.docket_dir("docket").join("code/wt/one").exists());
        assert!(store.read_item(slug).unwrap().unwrap().docket.unwrap().dirs.is_empty());

        open_item(&store, &Tools::current(), &herdr, slug, Mode::Plan).unwrap();
        std::fs::write(store.root.join("ctl/release.fail"), "").unwrap();
        assert_eq!(close_item(&store, &herdr, slug, true).unwrap().len(), 1);
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0), "forced");
    }

    #[test]
    fn docket_failure_leaves_item_usable() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", None);
        in_docket(&store, "manual-0123456789ab", "missing");
        let it = store.read_item("manual-0123456789ab").unwrap().unwrap();
        let herdr = FakeHerdr::default();
        let err = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab", Mode::Plan).unwrap_err();
        assert!(matches!(err, OpenError::Workspace(DocketError::NoDocket(_))), "{err:?}");
        assert!(herdr.calls.lock().unwrap().is_empty());
        assert_eq!(store.read_item("manual-0123456789ab").unwrap().unwrap(), it);
    }

    #[test]
    fn herdr_errors_on_stderr_keep_their_code() {
        let busy = r#"{"error":{"code":"agent_pane_busy","message":"agent target pane w3:p1 is not an available shell"},"id":"cli:agent:start"}"#;
        assert_eq!(parse_reply(false, "", busy), Err("agent_pane_busy: agent target pane w3:p1 is not an available shell".into()));
        assert_eq!(parse_reply(true, r#"{"result":{"x":1}}"#, "").unwrap()["result"]["x"], 1);
        assert_eq!(parse_reply(false, "", "boom"), Err("boom".into()));
        assert!(parse_reply(true, busy, "").unwrap_err().starts_with("agent_pane_busy"), "error on stdout counts too");
    }

    #[test]
    fn agent_start_waits_for_a_busy_pane() {
        use std::time::Duration;
        let mut n = 0;
        let r = start_when_ready(
            || {
                n += 1;
                if n < 3 { Err("agent_pane_busy: not an available shell".into()) } else { Ok(()) }
            },
            Duration::from_secs(5),
            Duration::from_millis(1),
        );
        assert_eq!((r, n), (Ok(()), 3));
        // Dialog at startup counts as started; other errors and a pane that stays busy do not.
        assert_eq!(start_when_ready(|| Err("agent_not_ready: blocked".into()), Duration::ZERO, Duration::ZERO), Ok(()));
        assert!(start_when_ready(|| Err("agent_pane_busy: x".into()), Duration::from_millis(20), Duration::from_millis(1)).is_err());
        assert!(start_when_ready(|| Err("pane_not_found".into()), Duration::from_secs(5), Duration::ZERO).is_err());
    }

    /// Live check against the installed Herdr, in a throwaway session.
    /// Run with `cargo test --lib -- --ignored herdr_server`.
    #[test]
    #[ignore]
    fn herdr_server_starts_detached() {
        let h = HerdrCli { tools: Tools::login(), session: Some("docket-test".into()) };
        let t = std::time::Instant::now();
        h.ensure_server().unwrap();
        assert!(t.elapsed() < std::time::Duration::from_secs(12));
        assert!(h.server_running());
        h.ensure_server().unwrap(); // already running: returns at once
        let _ = h.herdr().args(["server", "stop"]).output();
    }

    #[test]
    fn path_comes_from_login_shell() {
        // A fake login shell whose startup puts a tools dir on PATH, as ~/.zprofile would.
        let t = tempfile::tempdir().unwrap();
        let tooldir = t.path().join("tools");
        std::fs::create_dir_all(&tooldir).unwrap();
        std::fs::write(tooldir.join("gh"), "#!/bin/sh\n").unwrap();
        let shell = t.path().join("fakesh");
        std::fs::write(&shell, format!("#!/bin/sh\nPATH={}:/usr/bin:/bin\nexport PATH\nshift 3\necho welcome banner\nexec /bin/sh -c \"$1\"\n", tooldir.display())).unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).unwrap();

        let p = crate::shellenv::login_shell_path(shell.to_str().unwrap(), "/usr/bin:/bin");
        let tools = Tools { path: p };
        assert_eq!(tools.which("gh"), Some(tooldir.join("gh")));
        assert!(!tools.path.contains("welcome"));

        // And the real login shell finds git with only /usr/bin:/bin to start from.
        let real = crate::shellenv::login_shell_path("/bin/zsh", "/usr/bin:/bin");
        assert!(Tools { path: real }.which("git").is_some());
    }

    #[test]
    fn each_docket_home_gets_its_own_herdr_session() {
        let (a, b) = (herdr_session("docket-dev", Some("/w/a/.docket-dev")), herdr_session("docket-dev", Some("/w/b/.docket-dev")));
        assert!(a.starts_with("docket-dev-") && a.len() == "docket-dev-".len() + 8, "{a}");
        assert_ne!(a, b);
        assert_eq!(herdr_session("docket-dev", None), "docket-dev");
    }
}
