//! Opening an item: its workspace directory, settings, Herdr workspace and Claude agent.
//!
//! Opening an item has the docket's workspace plugins prepare what it needs (such as a worktree).
//! Claude then starts in the item's data folder, with those directories added to its settings.
//! Ending the session releases them, and the item stays in its docket.
//!
//! Sessions run on herdr-core through the [`Herdr`] trait; [`crate::hc::HcRuntime`] is the real
//! one, and says how agents map onto hc terminals. `DOCKET_HERDR_SESSION` picks the hc session
//! (`npm run dev` uses `docket-dev`, so dev never touches the installed app's agents). Agents are
//! named `dk-<hash>` for items, `dk-<hash>-<task id>` for the worker tasks an item's worker starts
//! ([`start_task`], recorded in `tasks.rs`), `dk-orchestrator` for the orchestrator, and
//! `dk-settings` for Settings.
//!
//! A worker task runs in its own Herdr workspace (`<slug>-<task id>`), not the item's, so
//! restarting the item's session leaves its tasks running; ending the item ends them.
//!
//! The name is Docket's handle on an agent, and hc allows only `a-z0-9-_.` in it, so what people
//! see in Herdr clients goes in labels instead: an item session carries `docket.item`,
//! `docket.title` and `docket.task` ([`item_labels`]). These are set when the agent starts and
//! again each time the item is opened, so a renamed item shows its new title on the next open.
use crate::hooks;
use crate::store::{Status, Store, DocketBinding};
use crate::tools::Tools;
use crate::docket::{self, DocketError};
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
    /// Docket's agents: name, and whether its program is running.
    fn list_agents(&self) -> Result<Vec<(String, bool)>, String>;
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
    /// Each registered agent's state: `idle`, `working`, `blocked` (on a dialog), `done` or
    /// `unknown`.
    fn agent_statuses(&self) -> Result<Vec<(String, String)>, String>;
    /// Type a prompt into an agent and submit it. Refused (`agent_blocked`) while it's on a dialog.
    fn prompt(&self, name: &str, text: &str) -> Result<(), String>;
}

/// hc session from `$DOCKET_HERDR_SESSION` (set by `npm run dev` so a dev build never touches
/// the installed app's agents); `None` means core's default session.
pub fn session_from_env() -> Option<String> {
    std::env::var("DOCKET_HERDR_SESSION").ok().filter(|s| !s.is_empty())
}

/// `dk-<first 12 hex of sha256(slug)>`. Hashes the whole slug, source included: the same work item
/// (e.g. one PR) can come from two sources, or back under a new source name, and each item needs its
/// own agent. A name shared with a stale agent made Open attach to that dead agent.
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
/// since the `dk-…` name says nothing: the item's slug and title, and the worker task, which today
/// is the agent the session runs.
pub fn item_labels(slug: &str, title: &str) -> Vec<(String, String)> {
    [("docket.item", slug), ("docket.title", title), ("docket.task", crate::worker::NAME)]
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .to_vec()
}

/// The Herdr agent running worker task `id` of the item: `dk-<12 hex>-<id>`.
pub fn task_agent(slug: &str, id: &str) -> String {
    format!("{}-{id}", agent_name(slug))
}

/// A worker task's Herdr workspace label. Not the item's own (`<slug>`), so restarting the item's
/// session, which clears that label, leaves its agents running.
fn task_label(slug: &str, id: &str) -> String {
    format!("{slug}-{id}")
}

/// The sessions an item can have under its worker, with their worker task as people see it: each
/// task in `tasks.json` (`plan (t1)`), and the two sessions items had before one session per item.
pub fn task_agents(store: &Store, slug: &str) -> Vec<(String, String)> {
    let tasks = crate::tasks::read(store, slug).tasks.into_iter().map(|t| (task_agent(slug, &t.id), format!("{} ({})", t.agent, t.id)));
    old_sessions(slug).iter().zip(["plan", "build"]).map(|((a, _), t)| (a.clone(), t.to_string())).chain(tasks).collect()
}

/// Every agent name an item can have: its session, its worker tasks', and the two from before.
pub fn item_agents(store: &Store, slug: &str) -> Vec<String> {
    std::iter::once(agent_name(slug)).chain(task_agents(store, slug).into_iter().map(|(a, _)| a)).collect()
}

#[derive(Debug, thiserror::Error)]
pub enum StartError {
    /// `worker.md` doesn't let the worker start it, or can't be read.
    #[error("{0}")]
    NotAllowed(String),
    #[error("{0}")]
    Failed(String),
}

/// What a task session is told first: the worker's instructions, the criteria it answers for, and
/// how to report back.
fn task_prompt(t: &crate::tasks::Task, mode: crate::agent::Mode) -> String {
    let mut p = format!("You are worker task {} of this Docket item, started by the item's worker.\n\n{}\n", t.id, t.instructions.trim());
    if !t.criteria.is_empty() {
        p.push_str("\nYou are responsible for these criteria:\n");
        for c in &t.criteria {
            p.push_str(&format!("- {c}\n"));
        }
    }
    p.push_str(
        "\nReport with the docket `report_task` tool: a short summary of where you are when something changes, and state \
         `done` with what you did and the evidence for each criterion when you finish. The worker may send you more \
         instructions here.",
    );
    if mode == crate::agent::Mode::DontAsk {
        p.push_str(
            " Nothing here stops to ask the user: a call that would need their approval is refused. When one is, \
             do it another way (Read, Grep or Glob instead of the shell, one plain command instead of a chain), or \
             report what you couldn't do.",
        );
    }
    p
}

/// What the worker asks `start_agent` to start: a task of the approved worker plan, by its id, or
/// a task outside the plan.
#[derive(Debug)]
pub enum NewTask {
    Planned(String),
    AdHoc { agent: String, instructions: String, criteria: Vec<String> },
}

/// Start a worker task for the item, as its worker asked through `start_agent`. Only agents the
/// docket's `worker.md` lets it start (`worker::may_start`); for `approve` ones the user has
/// already said yes in the worker's chat (see `worker.rs`). A planned task starts only while the
/// worker plan is approved (`tasks::start_planned`). Outside the plan, only agents that change no
/// workspace start, for research: work that changes the workspace goes through the plan, so the
/// user has checked it first. The session runs the docket's agent in the item's workspace, with
/// its own settings and MCP config in `items/<slug>/tasks/<id>/`, and the item open (its workspace
/// prepared) as the worker left it.
pub fn start_task(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, new: NewTask, now: u64) -> Result<crate::tasks::Task, StartError> {
    use crate::worker::Start;
    let failed = |e: String| StartError::Failed(e);
    let item = store.read_item(slug).map_err(|e| failed(e.to_string()))?.ok_or_else(|| failed(format!("no item `{slug}`")))?;
    let docket = item.docket.as_ref().map(|b| b.name.as_str());
    let agent = match &new {
        NewTask::AdHoc { agent, .. } => agent.clone(),
        NewTask::Planned(id) => {
            let tasks = crate::tasks::read(store, slug);
            let t = tasks.tasks.iter().find(|t| &t.id == id).ok_or_else(|| failed(format!("no task `{id}`")))?;
            t.agent.clone()
        }
    };
    let agent = agent.as_str();
    match crate::worker::may_start(store, docket, agent) {
        Ok(Start::Auto | Start::Approve) => {}
        Ok(Start::NotAllowed) => {
            return Err(StartError::NotAllowed(format!("the docket's worker.md doesn't list `{agent}`, so it can't be started")))
        }
        Err(e) => return Err(StartError::NotAllowed(format!("no agent starts while worker.md is broken: {e}"))),
    }
    let a = crate::agent::load(store, docket, agent).map_err(failed)?;
    if matches!(new, NewTask::AdHoc { .. }) && a.writes_workspace() {
        return Err(StartError::NotAllowed(format!(
            "`{agent}` changes the workspace, so it starts only as a task of the worker plan once the user approves it: \
             propose the plan with propose_plan, then start the task by its id"
        )));
    }
    if let Some(msg) = hooks::sandbox_missing(tools) {
        return Err(failed(msg));
    }
    let (cwd, dirs) = match &item.docket {
        Some(b) => (b.cwd.clone(), b.dirs.clone()),
        None => (store.item_dir(slug), vec![]),
    };
    let planned = matches!(new, NewTask::Planned(_));
    let task = match new {
        NewTask::Planned(id) => crate::tasks::start_planned(store, slug, &id, now).map_err(StartError::NotAllowed)?,
        NewTask::AdHoc { instructions, criteria, .. } => crate::tasks::add(store, slug, agent, &instructions, criteria, now).map_err(failed)?,
    };
    let started = (|| -> Result<(), String> {
        let settings = hooks::write_settings_for(store, tools, slug, Some(&task.id), &a, &cwd, &dirs).map_err(|e| e.to_string())?;
        let mcp = store.item_dir(slug).join(crate::tasks::DIR).join(&task.id).join("mcp.json");
        crate::mcp::write_config(store, &mcp, &crate::mcp::Caller::Task(slug.into(), task.id.clone())).map_err(|e| e.to_string())?;
        herdr.ensure_server()?;
        let (name, label) = (task_agent(slug, &task.id), task_label(slug, &task.id));
        herdr.close_agent(&name)?;
        herdr.close_workspaces_labeled(&label)?;
        let env = vec![("DOCKET_ITEM".to_string(), store.item_dir(slug).display().to_string())];
        let pane = herdr.create_workspace(&cwd, &label, &env)?;
        let mut args = vec!["--mcp-config".into(), mcp.display().to_string(), "--settings".into(), settings.display().to_string()];
        args.extend(a.cli_args());
        args.push(task_prompt(&task, a.mode()));
        let labels = [("docket.item", slug), ("docket.title", item.title.as_str()), ("docket.task", task.id.as_str()), ("docket.agent", agent)]
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .to_vec();
        herdr.start_agent(&name, &pane, &args, &labels)
    })();
    match started {
        Ok(()) => Ok(task),
        Err(e) => {
            // A planned task goes back to waiting in the plan; one outside it goes.
            let _ = if planned {
                crate::tasks::update(store, slug, &task.id, |t| (t.state, t.started_at) = (crate::tasks::State::Planned, 0)).map(|_| ())
            } else {
                crate::tasks::remove(store, slug, &task.id)
            };
            Err(failed(e))
        }
    }
}

/// End worker task `id`'s session. It's recorded `stopped` unless it said it was done.
pub fn stop_task(store: &Store, herdr: &dyn Herdr, slug: &str, id: &str) -> Result<crate::tasks::Task, String> {
    use crate::tasks::State;
    if !crate::tasks::read(store, slug).tasks.iter().any(|t| t.id == id) {
        return Err(format!("no task `{id}`"));
    }
    herdr.ensure_server()?;
    herdr.close_agent(&task_agent(slug, id))?;
    herdr.close_workspaces_labeled(&task_label(slug, id))?;
    crate::tasks::update(store, slug, id, |t| {
        if t.state == State::Running {
            t.state = State::Stopped;
        }
    })
}

/// Open (or attach to) the item's Claude session, its worker (see `worker.rs`), in its docket. A
/// worker that has gone is started again; it picks up from the item doc and its tasks, which keep
/// running (see `flow.rs`). The
/// docket's workspace plugins prepare the item's directories now (e.g. a git worktree). An item
/// in no docket (from before sources belonged to dockets, with its source gone) runs in its own
/// folder.
pub fn open_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    open(store, tools, herdr, slug)
}

/// Close Docket agents (`dk-*`) whose Claude has exited and that no current item would use, e.g.
/// one left behind when its source was removed or renamed. Live agents are left alone. Returns the
/// names closed.
pub fn sweep_ended(store: &Store, herdr: &dyn Herdr) -> Result<Vec<String>, String> {
    herdr.ensure_server()?;
    let mut keep: std::collections::HashSet<String> =
        store.list_items().map_err(|e| e.to_string())?.iter().flat_map(|i| item_agents(store, &i.slug)).collect();
    keep.insert(crate::settings_session::AGENT.to_string());
    keep.insert(crate::orchestrator::AGENT.to_string());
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
    for a in item_agents(store, slug) {
        herdr.close_agent(&a).map_err(OpenError::Herdr)?;
    }
    let tasks = crate::tasks::read(store, slug).tasks;
    let task_labels = tasks.iter().map(|t| task_label(slug, &t.id));
    for label in std::iter::once(slug.to_string()).chain(old_sessions(slug).map(|(_, l)| l)).chain(task_labels) {
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
    }
    for t in tasks.iter().filter(|t| t.state == crate::tasks::State::Running) {
        let _ = crate::tasks::update(store, slug, &t.id, |t| t.state = crate::tasks::State::Stopped);
    }
    // Back to the start: Start shows again and sends the next worker its opening prompt.
    crate::flow::end(store, slug).map_err(OpenError::Agent)?;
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

/// Start the item over: end its session as [`close_item`] does, then forget what the worker and
/// its agents left, so the next Start plans from the item alone. Gone: the worker tasks
/// (`tasks.json` and their session files; ids start at `t1` again), the docs but the brief
/// (each removed as a version, so its history can bring it back; `itemdoc::clear`), the notes, the
/// comment threads and the outbox. The item, its source copy (`item.md`), the brief and its status
/// stay. Returns `close_item`'s release failures;
/// the state is cleared either way.
pub fn start_over(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let errors = close_item(store, herdr, slug, force)?;
    crate::tasks::clear(store, slug).map_err(OpenError::Agent)?;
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

fn open(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    let item_dir = store.item_dir(slug);
    let name = agent_name(slug);
    let label = slug.to_string();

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
    let labels = item_labels(slug, &item.title);
    if herdr.agent_alive(&name) {
        // The title may have changed since it started. The session works either way.
        let _ = herdr.label_agent(&name, &labels);
    } else {
        // The settings require the sandbox, so Claude would refuse to start without it. Say why here.
        if let Some(msg) = hooks::sandbox_missing(tools) {
            return Err(OpenError::Sandbox(msg));
        }
        // The item's session is its worker (see `worker.rs`): no terminal, it runs agents.
        let docket = binding.as_ref().map(|b| b.name.as_str());
        let agent = crate::worker::agent(store, docket).map_err(OpenError::Agent)?;
        let settings = hooks::write_settings(store, tools, slug, &agent, &cwd, &dirs)?;
        let mcp = hooks::write_mcp_config(store, slug)?;
        // Clear out whatever is left of an ended session, so the new agent can take the name.
        herdr.close_agent(&name).map_err(OpenError::Herdr)?;
        herdr.close_workspaces_labeled(&label).map_err(OpenError::Herdr)?;
        let env = vec![("DOCKET_ITEM".to_string(), item_dir.display().to_string())];
        let pane = herdr.create_workspace(&cwd, &label, &env).map_err(OpenError::Herdr)?;
        // Plugin directories come in through the settings' additionalDirectories (file access
        // only), not --add-dir, which would also load skills and agents found there.
        // --mcp-config takes several values, so a flag must follow it. No --remote-control: only
        // the orchestrator is reachable from elsewhere (see `orchestrator.rs`).
        let mut args = vec!["--mcp-config".into(), mcp.display().to_string(), "--settings".into(), settings.display().to_string()];
        args.extend(agent.cli_args());
        herdr.start_agent(&name, &pane, &args, &labels).map_err(OpenError::Herdr)?;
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

    #[test]
    fn a_task_that_never_asks_is_told_to_find_another_way() {
        let t = crate::tasks::Task { id: "t1".into(), title: String::new(), description: String::new(), ad_hoc: false, agent: "plan".into(), instructions: "Look.".into(), criteria: vec![], depends_on: vec![], state: crate::tasks::State::Running, summary: String::new(), started_at: 0 };
        assert!(!task_prompt(&t, crate::agent::Mode::Ask).contains("refused"));
        assert!(task_prompt(&t, crate::agent::Mode::DontAsk).contains("a call that would need their approval is refused"));
    }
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
        /// Each agent's labels, from `start_agent` and `label_agent`.
        pub(crate) agent_labels: Mutex<std::collections::HashMap<String, Vec<(String, String)>>>,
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
        fn start_agent(&self, name: &str, pane: &str, args: &[String], labels: &[(String, String)]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("start {name} {pane} {}", args.join(" ")));
            self.agent_labels.lock().unwrap().insert(name.into(), labels.to_vec());
            self.labels.lock().unwrap().insert(name.into(), self.last_label.lock().unwrap().clone());
            self.agents.lock().unwrap().push(name.into());
            Ok(())
        }
        fn label_agent(&self, name: &str, labels: &[(String, String)]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("label {name}"));
            self.agent_labels.lock().unwrap().insert(name.into(), labels.to_vec());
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
            [("docket.item", slug), ("docket.title", title), ("docket.task", crate::worker::NAME)]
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
        let mine = agent_name(slug);
        herdr.dead.lock().unwrap().extend([mine.clone(), "dk-orphan".into(), "other".into(), "dk-settings".into()]);
        herdr.agents.lock().unwrap().push("dk-live-orphan".into());
        assert_eq!(sweep_ended(&store, &herdr).unwrap(), vec!["dk-orphan".to_string()]);
        assert_eq!(*herdr.dead.lock().unwrap(), vec![mine, "other".to_string(), "dk-settings".to_string()]);
        assert_eq!(*herdr.agents.lock().unwrap(), vec!["dk-live-orphan".to_string()]);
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
        close_item(&store, &herdr, slug, false).unwrap();
        assert!(herdr.agents.lock().unwrap().is_empty() && herdr.dead.lock().unwrap().is_empty());
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c == &format!("close {slug}-build")), "{calls:?}");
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
        item(&store, "manual-0123456789ab", Some(&agent_name("manual-0123456789ab")));
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(s.agent, agent_name("manual-0123456789ab"));
        assert_eq!(s.cwd, store.item_dir("manual-0123456789ab"));
        let calls = herdr.calls.lock().unwrap().clone();
        assert_eq!(calls.len(), 3, "{calls:?}");
        assert!(calls[1].starts_with("create manual-0123456789ab "), "{calls:?}");
        assert!(calls[2].contains("--settings"));
        assert!(calls[2].ends_with(" --agent worker"), "runs as the item's worker: {}", calls[2]);
        assert!(calls[2].contains("\"disallowedTools\":[\"Bash\",\"Edit\",\"Write\",\"NotebookEdit\",\"Grep\",\"Glob\",\"Agent\",\"Task\"]"), "no terminal: {}", calls[2]);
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
        let s = open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        // Claude starts in the item's data folder in the docket; the plugin's worktree is an
        // additional directory in the settings, not --add-dir.
        let want = store.docket_item_dir("docket", slug).canonicalize().unwrap();
        assert_eq!(s.cwd, want);
        let wt = store.docket_dir("docket").join("code/wt/one").canonicalize().unwrap();
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), &b.cwd, &b.dirs), ("docket", &want, &vec![wt.clone()]));
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls[1].starts_with(&format!("create {slug} {}", want.display())), "{calls:?}");
        assert!(!calls[2].contains("--add-dir"), "{calls:?}");
        let settings: serde_json::Value =
            serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.json")).unwrap()).unwrap();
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
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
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
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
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
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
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

        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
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

    /// An item in docket `web`, open (its worker running), and the docket's `worker.md`.
    fn worker_item(worker_md: &str) -> (tempfile::TempDir, Store, FakeHerdr, &'static str) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        docket::create(&store, "web").unwrap();
        std::fs::write(crate::worker::path(&store, "web"), worker_md).unwrap();
        let cwd = store.docket_item_dir("web", slug);
        std::fs::create_dir_all(&cwd).unwrap();
        store.update_item(slug, |r| r.map(|mut r| (r.docket = Some(DocketBinding { name: "web".into(), cwd, dirs: vec![] }), r).1)).unwrap();
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        (t, store, herdr, slug)
    }

    fn start(store: &Store, herdr: &FakeHerdr, slug: &str, agent: &str) -> Result<crate::tasks::Task, StartError> {
        let new = NewTask::AdHoc { agent: agent.into(), instructions: "Research the cache.".into(), criteria: vec!["Carts survive expiry".into()] };
        start_task(store, &Tools::current(), herdr, slug, new, 5)
    }

    fn start_planned(store: &Store, herdr: &FakeHerdr, slug: &str, id: &str) -> Result<crate::tasks::Task, StartError> {
        start_task(store, &Tools::current(), herdr, slug, NewTask::Planned(id.into()), 5)
    }

    /// A plan of one `build` task, `t2`, after research task `t1`, approved.
    fn approved_build(store: &Store, slug: &str) {
        let plan = vec![crate::tasks::PlannedTask { title: String::new(), description: String::new(),
            id: "t2".into(),
            agent: "build".into(),
            instructions: "Build the cache.".into(),
            criteria: vec!["Carts survive expiry".into()],
            depends_on: vec!["t1".into()],
        }];
        let v = crate::tasks::set_plan(store, slug, plan, crate::flow::Author::Claude, &["plan".into(), "build".into()]).unwrap().plan.version;
        crate::tasks::approve(store, slug, v).unwrap();
    }

    #[test]
    fn the_worker_starts_only_agents_worker_md_allows() {
        let (_t, store, herdr, slug) = worker_item("---\nagents:\n  plan: auto\n  build: approve\n---\n");
        // auto, and approve (the user said yes in the worker's chat, by the hook): both start.
        let t1 = start(&store, &herdr, slug, "plan").unwrap();
        approved_build(&store, slug);
        let t2 = start_planned(&store, &herdr, slug, "t2").unwrap();
        assert_eq!((t1.id.as_str(), t2.id.as_str()), ("t1", "t2"));
        assert!(herdr.agent_alive(&task_agent(slug, "t1")) && herdr.agent_alive(&agent_name(slug)));
        let calls = herdr.calls.lock().unwrap().clone();
        let run = calls.iter().find(|c| c.starts_with(&format!("start {}", task_agent(slug, "t1")))).unwrap();
        assert!(run.contains("--agent plan You are worker task t1") && run.contains("Research the cache.") && run.contains("- Carts survive expiry"), "{run}");
        let task_dir = store.item_dir(slug).join("tasks/t1");
        assert!(run.contains(&format!("--mcp-config {}", task_dir.join("mcp.json").display())), "{run}");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(task_dir.join("mcp.json")).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], format!("task:{slug}:t1"));
        // Its settings are the plan agent's: no edits to the workspace, only the gh api hook.
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(task_dir.join("settings.json")).unwrap()).unwrap();
        assert_eq!(v["hooks"].as_object().unwrap().keys().collect::<Vec<_>>(), ["PreToolUse"], "no comments or item context: {v}");
        assert!(v["permissions"]["allow"].as_array().unwrap().contains(&serde_json::json!("Bash(gh api:*)")));
        let labels = herdr.agent_labels.lock().unwrap()[&task_agent(slug, "t1")].clone();
        assert!(labels.contains(&("docket.task".into(), "t1".into())) && labels.contains(&("docket.agent".into(), "plan".into())));
        assert_eq!(task_agents(&store, slug).last().unwrap(), &(task_agent(slug, "t2"), "build (t2)".to_string()));

        assert!(run.contains("Research the cache."));
        let build = calls.iter().find(|c| c.starts_with(&format!("start {}", task_agent(slug, "t2")))).unwrap();
        assert!(build.contains("--agent build") && build.contains("Build the cache."), "the plan's instructions: {build}");

        // Not listed, a broken worker.md, or an agent the docket doesn't have: nothing starts.
        assert!(matches!(start(&store, &herdr, slug, "deploy"), Err(StartError::NotAllowed(_))));
        std::fs::write(crate::worker::path(&store, "web"), "---\nagents:\n  deploy: auto\n---\n").unwrap();
        assert!(matches!(start(&store, &herdr, slug, "deploy"), Err(StartError::Failed(e)) if e.contains("no agent `deploy`")));
        std::fs::write(crate::worker::path(&store, "web"), "---\nagents: [\n---\n").unwrap();
        assert!(matches!(start(&store, &herdr, slug, "plan"), Err(StartError::NotAllowed(_))));
        assert_eq!(crate::tasks::read(&store, slug).tasks.len(), 2, "refused starts leave no task");
    }

    #[test]
    fn work_that_changes_the_workspace_waits_for_the_approved_plan() {
        let (_t, store, herdr, slug) = worker_item("---\nagents:\n  plan: auto\n  build: auto\n---\n");
        // Research starts outside the plan; building doesn't, even when worker.md says auto.
        start(&store, &herdr, slug, "plan").unwrap();
        assert!(matches!(start(&store, &herdr, slug, "build"), Err(StartError::NotAllowed(e)) if e.contains("propose_plan")));
        let plan = vec![crate::tasks::PlannedTask { title: String::new(), description: String::new(), id: "t2".into(), agent: "build".into(), instructions: "Build.".into(), criteria: vec![], depends_on: vec![] }];
        crate::tasks::set_plan(&store, slug, plan, crate::flow::Author::Claude, &["plan".into(), "build".into()]).unwrap();
        assert!(matches!(start_planned(&store, &herdr, slug, "t2"), Err(StartError::NotAllowed(e)) if e.contains("isn't approved")));
        assert!(!herdr.agent_alive(&task_agent(slug, "t2")));
        assert_eq!(crate::tasks::read(&store, slug).tasks[1].state, crate::tasks::State::Planned, "still waiting");
        crate::tasks::approve(&store, slug, 1).unwrap();
        assert_eq!(start_planned(&store, &herdr, slug, "t2").unwrap().state, crate::tasks::State::Running);
        assert!(herdr.agent_alive(&task_agent(slug, "t2")));
        assert!(matches!(start_planned(&store, &herdr, slug, "t9"), Err(StartError::Failed(e)) if e.contains("no task")));
    }

    #[test]
    fn tasks_stop_end_with_the_item_and_survive_a_sweep() {
        let (_t, store, herdr, slug) = worker_item("---\nagents:\n  plan: auto\n---\n");
        start(&store, &herdr, slug, "plan").unwrap();
        start(&store, &herdr, slug, "plan").unwrap();
        // Ended tasks' agents are kept by the sweep: they're the item's.
        herdr.dead.lock().unwrap().push(task_agent(slug, "t1"));
        herdr.agents.lock().unwrap().retain(|a| a != &task_agent(slug, "t1"));
        assert!(sweep_ended(&store, &herdr).unwrap().is_empty());

        let t = stop_task(&store, &herdr, slug, "t1").unwrap();
        assert_eq!(t.state, crate::tasks::State::Stopped);
        crate::tasks::update(&store, slug, "t1", |t| t.state = crate::tasks::State::Done).unwrap();
        assert_eq!(stop_task(&store, &herdr, slug, "t1").unwrap().state, crate::tasks::State::Done, "done stays done");
        assert!(stop_task(&store, &herdr, slug, "t9").is_err());

        crate::flow::start(&store, slug).unwrap();
        close_item(&store, &herdr, slug, false).unwrap();
        assert!(crate::flow::start(&store, slug).unwrap(), "ending brought Start back");
        assert!(!herdr.agent_alive(&task_agent(slug, "t2")));
        assert!(herdr.calls.lock().unwrap().iter().any(|c| c == &format!("close {slug}-t2")));
        assert_eq!(crate::tasks::read(&store, slug).tasks[1].state, crate::tasks::State::Stopped);
    }


    #[test]
    fn starting_over_forgets_the_tasks_doc_notes_and_threads() {
        let (_t, store, herdr, slug) = worker_item("---\nagents:\n  plan: auto\n---\n");
        let tools = Tools::current();
        crate::flow::start(&store, slug).unwrap();
        start(&store, &herdr, slug, "plan").unwrap();
        start(&store, &herdr, slug, "plan").unwrap();
        crate::itemdoc::write(&tools, &store, slug, "# Plan\n\nt2 is researching.\n", crate::flow::Author::Claude, "").unwrap();
        let notes = crate::flow::doc_dir(&store, slug).join("notes");
        std::fs::create_dir_all(&notes).unwrap();
        std::fs::write(notes.join("existing-work.md"), "old").unwrap();
        crate::flow::enqueue_prompt(&store, slug, "Task t1 is done.".into()).unwrap();

        assert!(start_over(&store, &tools, &herdr, slug, false).unwrap().is_empty());
        assert!(!herdr.agent_alive(&task_agent(slug, "t2")), "its agents ended");
        assert!(crate::tasks::read(&store, slug).tasks.is_empty());
        assert!(!store.item_dir(slug).join(crate::tasks::DIR).exists());
        assert!(crate::itemdoc::read(&store, slug).is_none(), "no doc");
        assert_eq!(crate::itemdoc::history(&tools, &store, slug).unwrap().len(), 2, "its history stays");
        assert!(notes.is_dir() && std::fs::read_dir(&notes).unwrap().next().is_none(), "notes emptied");
        assert!(crate::flow::claim(&store, slug).is_none(), "nothing waiting for a worker");
        assert!(store.read_item(slug).unwrap().is_some(), "the item stays");
        assert!(crate::flow::start(&store, slug).unwrap(), "Start is back");
        assert_eq!(start(&store, &herdr, slug, "plan").unwrap().id, "t1", "task ids start over");
    }

    #[test]
    fn a_worker_that_has_gone_is_rebuilt_and_its_tasks_keep_running() {
        let (_t, store, herdr, slug) = worker_item("---\nagents:\n  plan: auto\n---\n");
        start(&store, &herdr, slug, "plan").unwrap();
        let worker = agent_name(slug);
        // The worker's Claude exits (killed, or crashed); its task's session doesn't.
        herdr.agents.lock().unwrap().retain(|a| a != &worker);
        herdr.dead.lock().unwrap().push(worker.clone());
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        let calls = herdr.calls.lock().unwrap().clone();
        let starts = |name: &str| calls.iter().filter(|c| c.starts_with(&format!("start {name} "))).count();
        assert_eq!(starts(&worker), 2, "started again: {calls:?}");
        assert_eq!(starts(&task_agent(slug, "t1")), 1, "the task wasn't restarted");
        assert!(herdr.agent_alive(&task_agent(slug, "t1")), "{calls:?}");
        let closes = calls.iter().filter(|c| *c == &format!("close {slug}-t1")).count();
        assert_eq!(closes, 1, "only start_task cleared its workspace; reopening didn't");
        // What it picks up from: the item doc and the task, unchanged.
        assert_eq!(crate::tasks::read(&store, slug).tasks[0].state, crate::tasks::State::Running);
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.json")).unwrap()).unwrap();
        assert!(v["permissions"]["deny"].as_array().unwrap().contains(&serde_json::json!("Bash")), "no terminal");
    }

}
