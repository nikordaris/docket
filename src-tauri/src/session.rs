//! Opening an item: its worktree, settings, Herdr workspace and Claude agent.
//!
//! Opening an item makes its worktree (`worktree.rs`). Claude then starts
//! in the item's data folder, with those directories added to its settings and the agent's and
//! workspace's guidance beside it (`workspace::install_guidance`). Ending the session releases the
//! directories, and the item stays in its docket.
//!
//! Sessions run on herdr-core through the [`Herdr`] trait; [`crate::hc::HcRuntime`] is the real
//! one, and says how agents map onto hc terminals. `DOCKET_HERDR_SESSION` picks the hc session
//! (`npm run dev` uses one per checkout, so dev never touches the installed app's agents or another
//! checkout's: agent names don't say which store they belong to). Agents are named `dk-<hash>` for items and `dk-orchestrator` for
//! the orchestrator. An item's session runs its workspace's agent
//! (`workspace.rs`), in the permission mode the item is in (`flow.rs`), given as `--permission-mode`
//! as well as in the settings. Approving the plan ([`approve_plan`]) keeps the same session, which
//! leaves plan mode itself (`plan_hook.py`), unless you clear context: then
//! [`restart_item`] starts a new one in the mode you chose.
//!
//! The name is Docket's handle on an agent, and hc allows only `a-z0-9-_.` in it, so what people
//! see in Herdr clients goes in labels instead: an item session carries `docket.item`,
//! `docket.title` and `docket.task` ([`item_labels`]). These are set when the agent starts and
//! again each time the item is opened, so a renamed item shows its new title on the next open.
//!
//! Starting and ending an item's session take several steps, some slow (deleting a worktree), so
//! [`open_item`], [`restart_item`], [`close_item`] and [`start_over`] run one at a time per item
//! ([`item_lock`]). Without that, a session opened while the last one was still ending kept running
//! with its worktree deleted and no session on the item. Other changes to an item don't wait.
//! [`sweep`] repairs what still slips through (the app quit halfway, say) at the next start.
//! Sessions aren't ended for being idle: a session started again is a new conversation.
use crate::hooks;
use crate::store::{Status, Store, DocketBinding};
use crate::tools::Tools;
use crate::docket::{self, DocketError};
use crate::workspace;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Held while an item's session is started or ended, by the item's folder (see the module comment).
static ITEM_LOCKS: Mutex<Option<HashMap<PathBuf, Arc<Mutex<()>>>>> = Mutex::new(None);

/// The item's session lock. Read the item only once it's held: whoever had it may have changed it.
fn item_lock(store: &Store, slug: &str) -> Arc<Mutex<()>> {
    let mut all = ITEM_LOCKS.lock().unwrap_or_else(|e| e.into_inner());
    all.get_or_insert_default().entry(store.item_dir(slug)).or_default().clone()
}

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
    #[error("hc: {0}")]
    Herdr(String),
    #[error("{0}")]
    Sandbox(String),
    #[error("{0}")]
    Agent(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

/// The runtime operations Docket needs (Herdr, in the design's words).
pub trait Herdr: Send + Sync {
    /// Connect to the runtime, starting it if it isn't running.
    fn ensure_server(&self) -> Result<(), String>;
    /// Whether an agent with this name exists and Claude is still running in it. An agent whose
    /// Claude has exited can stay listed until it's closed; that counts as not alive.
    fn agent_alive(&self, name: &str) -> bool;
    /// End and remove the agent with this name, alive or not, whatever its workspace label (it may
    /// carry another, e.g. an item's old slug). No-op when there is none.
    fn close_agent(&self, name: &str) -> Result<(), String>;
    /// Docket's agents, running or not.
    fn list_agents(&self) -> Result<Vec<Agent>, String>;
    /// End and remove every agent with this workspace label (left over from one that has gone).
    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String>;
    /// Where the next agent runs: its folder, workspace label and environment. Returns the handle
    /// to start it with.
    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String>;
    /// Start Claude with `args` as the agent `name`, where `pane` (from `create_workspace`) says.
    /// `labels` are what Herdr clients show for it (see [`item_labels`]).
    fn start_agent(&self, name: &str, pane: &str, args: &[String], labels: &[(String, String)]) -> Result<(), String>;
    /// Set labels on a running agent, replacing those with the same keys.
    fn label_agent(&self, name: &str, labels: &[(String, String)]) -> Result<(), String>;
    /// Each registered agent's status: see [`AgentStatus`].
    fn agent_statuses(&self) -> Result<Vec<(String, AgentStatus)>, String>;
    /// Type a prompt into an agent and submit it. Refused (`agent_blocked`) while it's on a dialog.
    fn prompt(&self, name: &str, text: &str) -> Result<(), String>;
}

/// One of Docket's agents, as the runtime lists it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Agent {
    pub name: String,
    /// Whether its program is running.
    pub running: bool,
    /// The folder it was started in.
    pub cwd: PathBuf,
}

/// What one agent is doing, as Claude reported it to hc (OSC 7501).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AgentStatus {
    /// `idle`, `working`, `blocked` (on a dialog), `done` or `unknown` (not reported, or not live).
    pub state: String,
    /// Why it's blocked: `permission`, `question` or `auth`, when Claude said.
    pub kind: Option<String>,
    /// What it's waiting on, in Claude's words (e.g. "trust this folder"), when it said.
    pub msg: Option<String>,
}

impl From<&str> for AgentStatus {
    fn from(state: &str) -> Self {
        AgentStatus { state: state.into(), ..Default::default() }
    }
}

/// hc session from `$DOCKET_HERDR_SESSION` (set by `npm run dev` so a dev build never touches
/// the installed app's agents); `None` means core's default session.
pub fn session_from_env() -> Option<String> {
    std::env::var("DOCKET_HERDR_SESSION").ok().filter(|s| !s.is_empty())
}

/// `dk-<first 12 hex of sha256(slug)>`. Hashes the whole slug, docket included: the same work item
/// (e.g. one PR) can be in two dockets, and each needs its own agent. A name shared with a stale agent made Open attach to that dead agent.
pub fn agent_name(slug: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = hex::encode(Sha256::digest(slug.as_bytes()));
    format!("dk-{}", &h[..12])
}

/// The planning and build sessions items had before one session (`dk-<12 hex>-plan`, `-build`),
/// with their Herdr workspace labels (`<slug>-plan`, `-build`). Ending an item closes them too.
fn old_sessions(slug: &str) -> [(String, String); 2] {
    ["plan", "build"].map(|m| (format!("{}-{m}", agent_name(slug)), format!("{slug}-{m}")))
}

/// What Herdr clients (the desktop app, TUI and phone companion) show for the item's session,
/// since the `dk-…` name says nothing: the item's slug and title, and the agent the session runs
/// (`None` leaves what a running one shows).
pub fn item_labels(slug: &str, title: &str, agent: Option<&str>) -> Vec<(String, String)> {
    [("docket.item", Some(slug)), ("docket.title", Some(title)), ("docket.task", agent)]
        .into_iter()
        .filter_map(|(k, v)| Some((k.to_string(), v?.to_string())))
        .collect()
}

/// The sessions an item had under it before it had one session, as people see them: the planning
/// and build sessions (`plan`, `build`). Ending an item closes them too.
pub fn task_agents(_store: &Store, slug: &str) -> Vec<(String, String)> {
    old_sessions(slug).iter().zip(["plan", "build"]).map(|((a, _), t)| (a.clone(), t.to_string())).collect()
}

/// Every agent name an item can have: its session, and the two from before.
pub fn item_agents(store: &Store, slug: &str) -> Vec<String> {
    std::iter::once(agent_name(slug)).chain(task_agents(store, slug).into_iter().map(|(a, _)| a)).collect()
}

/// Open (or attach to) the item's Claude session in its docket. A session that has gone is started
/// again; it picks up from the plan and the item doc (see `flow.rs`). The
/// item's workspace prepares its directories now (e.g. a git worktree). An item
/// in no docket runs in its own folder.
pub fn open_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    let lock = item_lock(store, slug);
    let _g = lock.lock().unwrap_or_else(|e| e.into_inner());
    open(store, tools, herdr, slug, None)
}

/// End the item's session and start a new conversation, in the permission mode the item is in now
/// (its settings are written afresh), with `prompt` first.
pub fn restart_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, prompt: String) -> Result<Session, OpenError> {
    let lock = item_lock(store, slug);
    let _g = lock.lock().unwrap_or_else(|e| e.into_inner());
    herdr.ensure_server().map_err(OpenError::Herdr)?;
    herdr.close_agent(&agent_name(slug)).map_err(OpenError::Herdr)?;
    open(store, tools, herdr, slug, Some(prompt))
}

/// Approve the item's plan with `approval`, and have it built. The same session builds it, unless the
/// approval clears context; then a new session starts from the plan. Returns whether it did.
pub fn approve_plan(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, approval: crate::flow::Approval) -> Result<bool, String> {
    store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let same = approval.keeps_context();
    crate::flow::approve(store, slug, approval)?;
    let prompt = crate::flow::approved_prompt(store, slug, approval, same)?;
    if same {
        return crate::flow::enqueue_prompt(store, slug, prompt).map(|_| false);
    }
    restart_item(store, tools, herdr, slug, prompt).map(|_| true).map_err(|e| e.to_string())
}

/// Put right the Docket agents (`dk-*`) that items lost track of. Returns the names closed.
///
/// - Claude has exited and no current item would use it (its docket was deleted): closed.
/// - Claude is running for an item with no session on record: recorded again, so the item shows it
///   and End session reaches it. Its status is left alone.
/// - Claude is running, no item has it and its folder is gone (its docket was deleted): closed.
///
/// The sessions the orchestrator replaced end too ([`crate::orchestrator::close_replaced`]).
///
/// A running agent counts only if it was started inside this store: another checkout's dev build, or
/// another store on the same hc session, has items this one doesn't know.
pub fn sweep(store: &Store, herdr: &dyn Herdr) -> Result<Vec<String>, String> {
    herdr.ensure_server()?;
    crate::orchestrator::close_replaced(store, herdr)?;
    let items = store.list_items().map_err(|e| e.to_string())?;
    let mut keep: std::collections::HashSet<String> = items.iter().flat_map(|i| item_agents(store, &i.slug)).collect();
    keep.insert(crate::orchestrator::AGENT.to_string());
    // Agents start in canonical folders, which can't be worked out again once a folder is gone.
    let root = store.root.canonicalize().unwrap_or_else(|_| store.root.clone());
    let mut closed = Vec::new();
    for a in herdr.list_agents()? {
        if !a.name.starts_with("dk-") {
            continue;
        }
        let ours = a.cwd.starts_with(&root) || a.cwd.starts_with(&store.root);
        if let Some(i) = items.iter().find(|i| a.running && ours && agent_name(&i.slug) == a.name) {
            let lock = item_lock(store, &i.slug);
            let _g = lock.lock().unwrap_or_else(|e| e.into_inner());
            // It may have ended while we waited.
            if herdr.agent_alive(&a.name) {
                store
                    .update_item(&i.slug, |now| {
                        let mut r = now.filter(|r| r.session.is_none())?;
                        r.session = Some(a.name.clone());
                        Some(r)
                    })
                    .map_err(|e| e.to_string())?;
            }
        } else if !keep.contains(&a.name) && (!a.running || (ours && !a.cwd.exists())) {
            herdr.close_agent(&a.name)?;
            closed.push(a.name);
        }
    }
    Ok(closed)
}

/// End the item's session, then remove its worktree (commits stay on their branch). The item stays in its
/// docket, with its folder and notes, and the next open prepares it again.
/// The session is always ended. If removing the worktree fails, the item keeps it
/// on record (so ending again retries the cleanup) unless `force`; the failures are returned either way.
pub fn close_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let lock = item_lock(store, slug);
    let _g = lock.lock().unwrap_or_else(|e| e.into_inner());
    close(store, tools, herdr, slug, force)
}

/// [`close_item`], with the item's lock held.
fn close(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    herdr.ensure_server().map_err(OpenError::Herdr)?;
    // Closing the item's Herdr workspace ends its agent (and frees the worktree). The agent's own
    // workspace too, in case it was started under another label.
    for a in item_agents(store, slug) {
        herdr.close_agent(&a).map_err(OpenError::Herdr)?;
    }
    for label in std::iter::once(slug.to_string()).chain(old_sessions(slug).map(|(_, l)| l)) {
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
    }
    // The item stays where it is (`flow.rs`): the next session picks up from its docs, and gets
    // whatever is still waiting in its outbox.
    let errors = workspace::release(tools, store, &item);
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

/// Start the item over: end its session as [`close_item`] does, then forget what it left, so the
/// next Start plans from the item alone, in plan mode again. Gone: the docs but the brief
/// (each removed as a version, so its history can bring it back; `itemdoc::clear`), the notes, the
/// comment threads and the outbox. The item, its source copy (`item.md`), the brief and its status
/// stay. Returns `close_item`'s release failures;
/// the state is cleared either way.
pub fn start_over(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let lock = item_lock(store, slug);
    let _g = lock.lock().unwrap_or_else(|e| e.into_inner());
    let errors = close(store, tools, herdr, slug, force)?;
    // Worker tasks from before (`tasks.json` and their session files).
    let _ = std::fs::remove_file(store.item_dir(slug).join("tasks.json"));
    let _ = std::fs::remove_dir_all(store.item_dir(slug).join("tasks"));
    crate::itemdoc::clear(tools, store, slug).map_err(OpenError::Agent)?;
    for dir in [crate::flow::doc_dir(store, slug), store.item_dir(slug)] {
        for e in std::fs::read_dir(dir.join("notes")).into_iter().flatten().flatten() {
            let p = e.path();
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
        }
    }
    crate::flow::reset(store, slug).map_err(OpenError::Agent)?;
    Ok(errors)
}

/// [`open_item`], with the item's lock held; `prompt` goes first in a session it starts.
fn open(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, prompt: Option<String>) -> Result<Session, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    let item_dir = store.item_dir(slug);
    let name = agent_name(slug);
    let label = slug.to_string();

    let ws_name = item.docket.as_ref().map(|b| b.name.clone());
    let (cwd, ws, prepared) = match &ws_name {
        Some(w) => {
            let a = docket::attach(store, tools, w, &item)?;
            (a.cwd, Some(a.workspace), a.prepared)
        }
        None => (item_dir.clone(), None, vec![]),
    };
    let dirs: Vec<PathBuf> = prepared.iter().flat_map(|p| p.dirs.clone()).collect();
    let binding = ws_name.map(|w| DocketBinding {
        name: w,
        cwd: cwd.clone(),
        dirs: dirs.clone(),
    });
    hooks::write_context(store, slug, binding.as_ref(), &prepared)?;

    herdr.ensure_server().map_err(OpenError::Herdr)?;
    if herdr.agent_alive(&name) {
        // The title may have changed since it started. The session works either way.
        let _ = herdr.label_agent(&name, &item_labels(slug, &item.title, None));
    } else {
        // The settings require the sandbox, so Claude would refuse to start without it. Say why here.
        if let Some(msg) = hooks::sandbox_missing(tools) {
            return Err(OpenError::Sandbox(msg));
        }
        // Its workspace's agent, in the item's permission mode.
        let agent = workspace::session_agent(store, ws.as_ref()).map_err(OpenError::Agent)?;
        workspace::install_guidance(store, &cwd, ws.as_ref(), &agent.name)?;
        let settings = hooks::write_settings(store, tools, slug, &agent, &cwd, &dirs)?;
        let mcp = hooks::write_mcp_config(store, slug)?;
        // Clear out whatever is left of an ended session, so the new agent can take the name.
        herdr.close_agent(&name).map_err(OpenError::Herdr)?;
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
        let mut env = vec![("DOCKET_ITEM".to_string(), item_dir.display().to_string())];
        env.extend(hooks::git_env(tools));
        let pane = herdr.create_workspace(&cwd, &label, &env).map_err(OpenError::Herdr)?;
        // Its worktree comes in through the settings' additionalDirectories (file access
        // only), not --add-dir, which would also load skills and agents found there.
        // --mcp-config takes several values, so a flag must follow it. No --remote-control: only
        // the orchestrator is reachable from elsewhere (see `orchestrator.rs`).
        let mut args = vec!["--mcp-config".into(), mcp.display().to_string(), "--settings".into(), settings.display().to_string()];
        args.extend(agent.cli_args());
        // The mode is in the settings too; the flag also wins over a resumed conversation's own mode.
        args.extend(["--permission-mode".into(), crate::flow::read(store, slug).mode.unwrap_or_else(|| "plan".into())]);
        if let Some(p) = prompt {
            args.push(p);
        }
        herdr.start_agent(&name, &pane, &args, &item_labels(slug, &item.title, Some(&agent.name))).map_err(OpenError::Herdr)?;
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
        /// Each started agent's folder, and the folder of the workspace made last.
        pub(crate) cwds: Mutex<std::collections::HashMap<String, PathBuf>>,
        pub(crate) last_cwd: Mutex<PathBuf>,
        /// Each agent's labels, from `start_agent` and `label_agent`.
        pub(crate) agent_labels: Mutex<std::collections::HashMap<String, Vec<(String, String)>>>,
        /// Agents' states other than `idle` (live agents default to idle).
        pub(crate) statuses: Mutex<std::collections::HashMap<String, String>>,
        /// Why a blocked agent is blocked: `(kind, msg)`.
        pub(crate) reasons: Mutex<std::collections::HashMap<String, (String, String)>>,
    }

    impl Herdr for FakeHerdr {
        fn ensure_server(&self) -> Result<(), String> {
            Ok(())
        }
        fn agent_alive(&self, name: &str) -> bool {
            self.agents.lock().unwrap().iter().any(|a| a == name)
        }
        fn list_agents(&self) -> Result<Vec<Agent>, String> {
            let cwds = self.cwds.lock().unwrap();
            let agent = |name: &String, running| Agent { name: name.clone(), running, cwd: cwds.get(name).cloned().unwrap_or_default() };
            let live = self.agents.lock().unwrap().iter().map(|a| agent(a, true)).collect::<Vec<_>>();
            Ok(live.into_iter().chain(self.dead.lock().unwrap().iter().map(|a| agent(a, false))).collect())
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
            *self.last_cwd.lock().unwrap() = cwd.into();
            Ok("w1:p1".into())
        }
        fn start_agent(&self, name: &str, pane: &str, args: &[String], labels: &[(String, String)]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("start {name} {pane} {}", args.join(" ")));
            self.agent_labels.lock().unwrap().insert(name.into(), labels.to_vec());
            self.labels.lock().unwrap().insert(name.into(), self.last_label.lock().unwrap().clone());
            self.cwds.lock().unwrap().insert(name.into(), self.last_cwd.lock().unwrap().clone());
            self.agents.lock().unwrap().push(name.into());
            Ok(())
        }
        fn label_agent(&self, name: &str, labels: &[(String, String)]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("label {name}"));
            let mut all = self.agent_labels.lock().unwrap();
            let mine = all.entry(name.into()).or_default();
            for (k, v) in labels {
                match mine.iter_mut().find(|(have, _)| have == k) {
                    Some(l) => l.1 = v.clone(),
                    None => mine.push((k.clone(), v.clone())),
                }
            }
            Ok(())
        }
        fn agent_statuses(&self) -> Result<Vec<(String, AgentStatus)>, String> {
            let st = self.statuses.lock().unwrap();
            let why = self.reasons.lock().unwrap();
            let live = self
                .agents
                .lock()
                .unwrap()
                .iter()
                .map(|a| {
                    let (kind, msg) = why.get(a).cloned().map_or((None, None), |(k, m)| (Some(k), Some(m)));
                    (a.clone(), AgentStatus { state: st.get(a).cloned().unwrap_or_else(|| "idle".into()), kind, msg })
                })
                .collect::<Vec<_>>();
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
        let name = agent_name(slug);
        item(&store, slug, Some(&name));
        let herdr = FakeHerdr::default();
        // Claude exited, but Herdr still has the name, in a workspace under some other label.
        herdr.dead.lock().unwrap().push(name.clone());
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        let calls = herdr.calls.lock().unwrap().clone();
        let at = |p: &str| calls.iter().position(|c| c.starts_with(p)).unwrap_or_else(|| panic!("no {p}: {calls:?}"));
        assert!(at(&format!("close-agent {name}")) < at("start "), "{calls:?}");
        assert!(herdr.agent_alive(&name));
    }

    #[test]
    fn the_terminal_carries_the_item_title_and_worker_task() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        let want = |title: &str| {
            [("docket.item", slug), ("docket.title", title), ("docket.task", crate::agent::BUILD)]
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .to_vec()
        };
        assert_eq!(herdr.agent_labels.lock().unwrap()[&s.agent], want("Look at this"));

        // Reopening the running session relabels it with the item's current title.
        store.update_item(slug, |r| r.map(|mut r| (r.title = "Renamed".into(), r).1)).unwrap();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        assert_eq!(herdr.agent_labels.lock().unwrap()[&s.agent], want("Renamed"));
        assert_eq!(herdr.calls.lock().unwrap().iter().filter(|c| c.starts_with("start ")).count(), 1);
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
        close_item(&store, &Tools::current(), &herdr, slug, false).unwrap();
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
        let mine = agent_name(slug);
        herdr.dead.lock().unwrap().extend([mine.clone(), "dk-orphan".into(), "other".into(), "dk-orchestrator".into()]);
        herdr.agents.lock().unwrap().push("dk-live-orphan".into());
        assert_eq!(sweep(&store, &herdr).unwrap(), vec!["dk-orphan".to_string()]);
        assert_eq!(*herdr.dead.lock().unwrap(), vec![mine, "other".to_string(), "dk-orchestrator".to_string()]);
        assert_eq!(*herdr.agents.lock().unwrap(), vec!["dk-live-orphan".to_string()]);
    }

    #[test]
    fn sweep_puts_a_running_session_back_on_its_item() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let herdr = FakeHerdr::default();
        let name = open_item(&store, &Tools::current(), &herdr, slug).unwrap().agent;
        let lost = |status| store.update_item(slug, |r| r.map(|mut r| (r.session = None, r.status = status, r).2)).unwrap();
        lost(Status::Done);
        assert!(sweep(&store, &herdr).unwrap().is_empty());
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!((it.session, it.status), (Some(name.clone()), Status::Done), "its status is the user's");
        assert!(herdr.agent_alive(&name));

        // The same item in another checkout's store, on the same hc session.
        lost(Status::Todo);
        herdr.cwds.lock().unwrap().insert(name.clone(), "/elsewhere/.docket-dev/items/x".into());
        assert!(sweep(&store, &herdr).unwrap().is_empty());
        assert_eq!(store.read_item(slug).unwrap().unwrap().session, None);
        assert!(herdr.agent_alive(&name));
    }

    #[test]
    fn sweep_ends_a_running_session_whose_item_and_folder_are_gone() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let herdr = FakeHerdr::default();
        let here = store.root.join("dockets/x");
        std::fs::create_dir_all(&here).unwrap();
        for (name, cwd) in [
            ("dk-gone", store.root.canonicalize().unwrap().join("dockets/deleted")),
            ("dk-here", here),
            ("dk-elsewhere", "/elsewhere/.docket-dev/dockets/deleted".into()),
            ("dk-orchestrator", store.root.join("deleted")),
        ] {
            herdr.agents.lock().unwrap().push(name.into());
            herdr.cwds.lock().unwrap().insert(name.into(), cwd);
        }
        assert_eq!(sweep(&store, &herdr).unwrap(), ["dk-gone"]);
        assert_eq!(*herdr.agents.lock().unwrap(), ["dk-here", "dk-elsewhere", "dk-orchestrator"]);
    }

    #[test]
    fn ending_an_item_closes_its_session_and_the_two_from_before() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        assert_eq!(s.agent, agent_name(slug));
        herdr.dead.lock().unwrap().extend([format!("{}-plan", s.agent), format!("{}-build", s.agent)]);
        close_item(&store, &Tools::current(), &herdr, slug, false).unwrap();
        assert!(herdr.agents.lock().unwrap().is_empty() && herdr.dead.lock().unwrap().is_empty());
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c == &format!("close {slug}-build")), "{calls:?}");
    }

    #[test]
    fn same_item_id_in_two_dockets_gets_two_agents() {
        let id = "62486e508c75";
        let a = agent_name(&format!("docket-a-{id}"));
        let b = agent_name(&format!("docket-b-{id}"));
        assert_ne!(a, b);
        assert!(a.starts_with("dk-") && a.len() == 15, "{a}");
        assert_eq!(a, agent_name(&format!("docket-a-{id}")));
    }

    #[test]
    fn missing_agent_is_recreated() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", Some(&agent_name("manual-0123456789ab")));
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(s.agent, agent_name("manual-0123456789ab"));
        assert_eq!(s.cwd, store.item_dir("manual-0123456789ab"));
        let calls = herdr.calls.lock().unwrap().clone();
        assert_eq!(calls.len(), 3, "{calls:?}");
        assert!(calls[1].starts_with("create manual-0123456789ab "), "{calls:?}");
        assert!(calls[2].contains("--settings"));
        assert!(calls[2].ends_with(" --agent build --permission-mode plan"), "runs the build agent, planning: {}", calls[2]);
        assert!(!calls[2].contains("--remote-control"), "item sessions are local only: {}", calls[2]);
        assert!(store.item_dir("manual-0123456789ab").join("settings.json").exists());
        let mcp = store.item_dir("manual-0123456789ab").join("mcp.json");
        assert!(calls[2].contains(&format!("--mcp-config {} --settings", mcp.display())), "{}", calls[2]);
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&mcp).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:manual-0123456789ab");

        // Second open finds the live agent and starts nothing; it only refreshes the labels.
        open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(herdr.calls.lock().unwrap()[3..], [format!("label {}", s.agent)]);
    }

    /// Put the item in docket `ws`, as sync does: bound, nothing prepared.
    fn in_docket(store: &Store, slug: &str, ws: &str) {
        let mut it = store.read_item(slug).unwrap().unwrap();
        it.docket = Some(docket::tests::binding(store, ws, slug));
        store.write_item(&it).unwrap();
    }

    #[test]
    fn opening_prepares_the_item_in_its_own_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        assert!(!docket::tests::worktree(&store, slug).exists(), "nothing prepared before opening");
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        // Claude starts in the item's data folder in the docket; the worktree is an
        // additional directory in the settings, not --add-dir.
        let want = store.docket_item_dir("docket", slug).canonicalize().unwrap();
        assert_eq!(s.cwd, want);
        let wt = docket::tests::worktree(&store, slug);
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), &b.cwd, &b.dirs), ("docket", &want, &vec![wt.clone()]));
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls[1].starts_with(&format!("create {slug} {}", want.display())), "{calls:?}");
        assert!(!calls[2].contains("--add-dir"), "{calls:?}");
        let settings: serde_json::Value =
            serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.json")).unwrap()).unwrap();
        assert_eq!(settings["permissions"]["additionalDirectories"][0], wt.display().to_string());
        let ctx = std::fs::read_to_string(store.item_dir(slug).join("context.json")).unwrap();
        assert!(ctx.contains("Git worktree of "), "{ctx}");
    }

    #[test]
    fn ending_the_session_releases_dirs_and_keeps_the_item_in_its_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        std::fs::write(store.docket_item_dir("docket", slug).join("notes/a.md"), "kept").unwrap();
        crate::flow::submit_brief(&store, slug, "# Do it\n").unwrap();
        std::fs::write(crate::flow::doc_dir(&store, slug).join(crate::itemdoc::PLAN), "# Plan\n").unwrap();
        crate::flow::approve(&store, slug, crate::flow::Approval::AcceptEdits).unwrap();

        assert_eq!(store.read_item(slug).unwrap().unwrap().status, Status::InProgress, "opening starts work");
        assert!(close_item(&store, &Tools::current(), &herdr, slug, false).unwrap().is_empty());
        let v = crate::flow::view(&store, slug, None, vec![], None);
        assert!(v.started && v.mode.as_deref() == Some("acceptEdits"), "the item stays where it was: no Submit brief again");
        assert!(crate::flow::claim(&store, slug).is_some(), "what's waiting goes to the next session");
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.status, Status::InProgress, "ending the session keeps it in progress");
        let b = it.docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0));
        assert!(herdr.agents.lock().unwrap().is_empty());
        // The item's worktree is gone; notes stay. Opening again prepares it again.
        assert!(!docket::tests::worktree(&store, slug).exists());
        assert!(store.docket_item_dir("docket", slug).join("notes/a.md").exists());
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        assert!(docket::tests::worktree(&store, slug).exists());
    }

    #[test]
    fn opening_while_the_session_is_ending_waits_for_the_end() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        // git is slow to remove the worktree, and the user opens the item again meanwhile.
        let ctl = t.path().join("bin");
        std::fs::create_dir_all(&ctl).unwrap();
        let real = Tools::current().which("git").unwrap();
        let slow = format!(
            "#!/bin/sh\nif [ \"$2\" = remove ]; then touch {c}/started; while [ -f {c}/hold ]; do sleep 0.02; done; fi\nexec {} \"$@\"\n",
            real.display(),
            c = ctl.display()
        );
        std::fs::write(ctl.join("git"), slow).unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(ctl.join("git"), std::fs::Permissions::from_mode(0o755)).unwrap();
        let tools = Tools { path: format!("{}:{}", ctl.display(), Tools::current().path) };
        std::fs::write(ctl.join("hold"), "").unwrap();
        std::thread::scope(|s| {
            let end = s.spawn(|| close_item(&store, &tools, &herdr, slug, false).unwrap());
            while !ctl.join("started").exists() {
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
            let open = s.spawn(|| open_item(&store, &Tools::current(), &herdr, slug).unwrap());
            std::thread::sleep(std::time::Duration::from_millis(500));
            std::fs::remove_file(ctl.join("hold")).unwrap();
            assert!(end.join().unwrap().is_empty());
            open.join().unwrap();
        });
        let it = store.read_item(slug).unwrap().unwrap();
        assert!(herdr.agent_alive(&agent_name(slug)));
        assert_eq!(it.session, Some(agent_name(slug)), "the running session is on record");
        assert!(docket::tests::worktree(&store, slug).exists(), "with its worktree");
        assert_eq!(it.docket.unwrap().dirs.len(), 1);
    }

    #[test]
    fn failed_cleanup_keeps_the_dirs_on_record_unless_forced() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        // Nothing can be removed from a read-only folder.
        let lock = |on| {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::Permissions::from_mode(if on { 0o555 } else { 0o755 });
            std::fs::set_permissions(docket::tests::worktree(&store, slug).parent().unwrap(), mode).unwrap();
        };
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        lock(true);

        let errors = close_item(&store, &Tools::current(), &herdr, slug, false).unwrap();
        assert_eq!(errors.len(), 1, "{errors:?}");
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.docket.unwrap().dirs.len(), 1, "still on record so ending again retries");
        assert!(docket::tests::worktree(&store, slug).exists());

        lock(false);
        assert!(close_item(&store, &Tools::current(), &herdr, slug, false).unwrap().is_empty());
        assert!(!docket::tests::worktree(&store, slug).exists());
        assert!(store.read_item(slug).unwrap().unwrap().docket.unwrap().dirs.is_empty());

        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        lock(true);
        assert_eq!(close_item(&store, &Tools::current(), &herdr, slug, true).unwrap().len(), 1);
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0), "forced");
        lock(false);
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
        let err = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap_err();
        assert!(matches!(err, OpenError::Workspace(DocketError::NoDocket(_))), "{err:?}");
        assert!(herdr.calls.lock().unwrap().is_empty());
        assert_eq!(store.read_item("manual-0123456789ab").unwrap().unwrap(), it);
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

    /// An item in docket `web`, open (its session running).
    fn docket_item() -> (tempfile::TempDir, Store, FakeHerdr, &'static str) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "web");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        let cwd = store.docket_item_dir("web", slug);
        std::fs::create_dir_all(&cwd).unwrap();
        store.update_item(slug, |r| r.map(|mut r| (r.docket = Some(docket::tests::binding(&store, "web", slug)), r).1)).unwrap();
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        (t, store, herdr, slug)
    }

    fn settings(store: &Store, slug: &str) -> serde_json::Value {
        serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.json")).unwrap()).unwrap()
    }

    #[test]
    fn the_session_plans_in_plan_mode_then_builds_in_the_mode_you_approved() {
        let (_t, store, herdr, slug) = docket_item();
        let v = settings(&store, slug);
        assert_eq!(v["permissions"]["defaultMode"], "plan");
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c.starts_with(&format!("start {}", agent_name(slug))) && c.contains("--agent build --permission-mode plan")), "the build agent, planning: {calls:?}");
        assert!(!v["permissions"]["deny"].as_array().unwrap().contains(&serde_json::json!("Bash")), "a terminal of its own");

        std::fs::write(crate::flow::doc_dir(&store, slug).join(crate::itemdoc::PLAN), "# Plan\n").unwrap();
        crate::flow::approve(&store, slug, crate::flow::Approval::AcceptEdits).unwrap();
        // Clearing context: a new conversation, in the approved mode, with the prompt first.
        restart_item(&store, &Tools::current(), &herdr, slug, "Fresh.".into()).unwrap();
        assert_eq!(settings(&store, slug)["permissions"]["defaultMode"], "acceptEdits");
        let calls = herdr.calls.lock().unwrap().clone();
        let last = calls.iter().rev().find(|c| c.starts_with("start ")).unwrap();
        assert!(last.ends_with("--agent build --permission-mode acceptEdits Fresh."), "{last}");
        assert!(!last.contains("--continue"), "{last}");
        assert_eq!(calls.iter().filter(|c| c.starts_with("start ")).count(), 2);
    }

    #[test]
    fn one_agent_plans_and_builds_in_one_session() {
        use crate::flow::Approval;
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        docket::tests::ready_docket(&store, "docket");
        crate::agent::ensure_defaults(&store).unwrap();
        crate::agent::copy(&store, "build", "careful").unwrap();
        workspace::set_agent(&store, "code", "careful").unwrap();
        let herdr = FakeHerdr::default();
        let started = || herdr.calls.lock().unwrap().iter().filter(|c| c.starts_with("start ")).cloned().collect::<Vec<_>>();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        assert!(started()[0].contains("--agent careful --permission-mode plan"), "{:?}", started());
        assert!(herdr.agent_labels.lock().unwrap()[&agent_name(slug)].contains(&("docket.task".into(), "careful".into())));
        std::fs::write(crate::flow::doc_dir(&store, slug).join(crate::itemdoc::PLAN), "# Plan\n").unwrap();
        assert!(!approve_plan(&store, &Tools::current(), &herdr, slug, Approval::ManualEdits).unwrap());
        assert_eq!(started().len(), 1, "the session that planned builds");
        assert!(approve_plan(&store, &Tools::current(), &herdr, slug, Approval::ManualEdits).is_err(), "once");
    }

    #[test]
    fn starting_over_forgets_the_docs_notes_threads_and_the_approval() {
        let (_t, store, herdr, slug) = docket_item();
        let tools = Tools::current();
        crate::flow::start(&store, slug).unwrap();
        let plan = crate::flow::doc_dir(&store, slug).join(crate::itemdoc::PLAN);
        std::fs::write(&plan, "# Plan\n").unwrap();
        crate::flow::approve(&store, slug, crate::flow::Approval::ManualEdits).unwrap();
        // Only the item doc in its history, for the count below.
        std::fs::remove_file(&plan).unwrap();
        crate::itemdoc::write(&tools, &store, slug, "# Built\n", crate::flow::Author::Claude, "").unwrap();
        let notes = crate::flow::doc_dir(&store, slug).join("notes");
        std::fs::create_dir_all(&notes).unwrap();
        std::fs::write(notes.join("existing-work.md"), "old").unwrap();
        std::fs::write(store.item_dir(slug).join("tasks.json"), "{}").unwrap();
        crate::flow::enqueue_prompt(&store, slug, "More.".into()).unwrap();

        assert!(start_over(&store, &tools, &herdr, slug, false).unwrap().is_empty());
        assert!(!herdr.agent_alive(&agent_name(slug)), "its session ended");
        assert!(crate::itemdoc::read(&store, slug).is_none(), "no doc");
        assert_eq!(crate::itemdoc::history(&tools, &store, slug).unwrap().len(), 2, "its history stays");
        assert!(notes.is_dir() && std::fs::read_dir(&notes).unwrap().next().is_none(), "notes emptied");
        assert!(!store.item_dir(slug).join("tasks.json").exists(), "worker tasks from before go");
        assert!(crate::flow::claim(&store, slug).is_none(), "nothing waiting");
        assert_eq!(crate::flow::read(&store, slug).mode, None, "plan mode again");
        assert!(crate::flow::start(&store, slug).unwrap(), "Start is back");
    }

}
