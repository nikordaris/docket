//! Worker tasks: the worker plan for an item, the agent sessions its worker started, and where each
//! one stands.
//!
//! `items/<slug>/tasks.json` is the record. With the item doc it is everything a worker needs to
//! pick up again after a restart (see `docs/design.md`, "the worker is stateless"):
//!
//! ```json
//! { "plan": { "version": 2, "approved": 2, "by": "you" },
//!   "tasks": [ { "id": "t1", "agent": "plan", "instructions": "…", "criteria": [],
//!                "state": "done", "summary": "…", "startedAt": 1766300000 },
//!              { "id": "t2", "agent": "build", "instructions": "…", "criteria": ["…"],
//!                "dependsOn": ["t1"], "state": "planned" } ] }
//! ```
//!
//! - `id` is `t1`, `t2`, … and isn't reused until Start over clears the tasks ([`clear`]). The task's
//!   Herdr agent is `session::task_agent(slug, id)`.
//! - `agent` is one of the docket's agents (`agent.rs`); `instructions` and `criteria` are what the
//!   worker gives it; `dependsOn` lists the tasks it waits for; `startedAt` is Unix seconds.
//! - `state` is `planned` (in the worker plan, not started), `running`, `done` (the agent said so)
//!   or `stopped` (the worker or the user ended it). `summary` is the agent's latest word.
//!
//! # The worker plan
//!
//! The plan is the `planned` tasks, as a graph by `dependsOn`. The worker proposes it with
//! `propose_plan` and the user edits it in the app; either way [`set_plan`] replaces every planned
//! task (started ones stay) and bumps `plan.version`, recording who wrote it in `plan.by`. The user's
//! submit approves one version ([`approve`]): `plan.approved`. A planned task starts only while the
//! plan as it is now is approved ([`start_planned`]), so a new proposal waits for the user again;
//! tasks already running carry on. Agents that change no workspace can also start outside the plan,
//! for research (`session::start_task`). Dependencies are shown and told to the worker, not
//! enforced at start.
//!
//! Only Docket writes the file: the worker through `propose_plan`, `start_agent` and `stop_agent`,
//! each agent through `report_task` (all MCP tools, `mcp.rs`), and the app for your edits and
//! approval. Sessions can't edit it (`hooks.rs`). Unknown fields are kept out by serde, so add new
//! ones with `#[serde(default)]`.
use crate::flow::Author;
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

pub const FILE: &str = "tasks.json";
/// `items/<slug>/tasks/<id>/`: each task session's Claude settings and MCP config.
pub const DIR: &str = "tasks";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Planned,
    Running,
    Done,
    Stopped,
}

impl State {
    pub fn parse(s: &str) -> Result<State, String> {
        match s {
            "planned" => Ok(State::Planned),
            "running" => Ok(State::Running),
            "done" => Ok(State::Done),
            "stopped" => Ok(State::Stopped),
            _ => Err(format!("unknown state `{s}`: planned, running, done or stopped")),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub agent: String,
    pub instructions: String,
    #[serde(default)]
    pub criteria: Vec<String>,
    /// The tasks this one waits for.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub depends_on: Vec<String>,
    pub state: State,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub started_at: u64,
}

/// Which version of the worker plan is current, which one you approved (0: none), and who wrote it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Plan {
    #[serde(default)]
    pub version: u32,
    #[serde(default)]
    pub approved: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<Author>,
}

impl Plan {
    /// The plan as it is now is the one you approved.
    pub fn is_approved(&self) -> bool {
        self.version > 0 && self.approved == self.version
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tasks {
    #[serde(default)]
    pub plan: Plan,
    #[serde(default)]
    pub tasks: Vec<Task>,
}

/// One task of a proposed plan: an id the plan's `dependsOn` can name, the agent, and its work.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedTask {
    pub id: String,
    pub agent: String,
    pub instructions: String,
    #[serde(default)]
    pub criteria: Vec<String>,
    #[serde(default)]
    pub depends_on: Vec<String>,
}

static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Whether `id` looks like a task id (`t` and digits), so it's safe in paths and agent names.
pub fn valid_id(id: &str) -> bool {
    id.len() > 1 && id.len() <= 8 && id.starts_with('t') && id[1..].bytes().all(|b| b.is_ascii_digit())
}

/// The item's tasks; none when the file is missing or unreadable.
pub fn read(store: &Store, slug: &str) -> Tasks {
    std::fs::read(store.item_dir(slug).join(FILE)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write(store: &Store, slug: &str, t: &Tasks) -> Result<(), String> {
    write_atomic(&store.item_dir(slug).join(FILE), &serde_json::to_vec_pretty(t).unwrap()).map_err(|e| e.to_string())
}

/// Record a new running task and return it.
pub fn add(store: &Store, slug: &str, agent: &str, instructions: &str, criteria: Vec<String>, now: u64) -> Result<Task, String> {
    let _g = lock();
    let mut t = read(store, slug);
    let n = t.tasks.iter().filter_map(|t| t.id[1..].parse::<u32>().ok()).max().unwrap_or(0) + 1;
    let task = Task {
        id: format!("t{n}"),
        agent: agent.into(),
        instructions: instructions.into(),
        criteria,
        depends_on: vec![],
        state: State::Running,
        summary: String::new(),
        started_at: now,
    };
    t.tasks.push(task.clone());
    write(store, slug, &t)?;
    Ok(task)
}

/// Replace the worker plan (every `planned` task) with `plan`, written by `by`, checked against
/// `agents` (the docket's). A plan that differs from the current one is a new version, which waits
/// for your approval; the same plan again changes nothing. Returns the tasks as they are now.
pub fn set_plan(store: &Store, slug: &str, plan: Vec<PlannedTask>, by: Author, agents: &[String]) -> Result<Tasks, String> {
    let _g = lock();
    set_plan_locked(store, slug, plan, by, agents)
}

fn set_plan_locked(store: &Store, slug: &str, plan: Vec<PlannedTask>, by: Author, agents: &[String]) -> Result<Tasks, String> {
    let mut t = read(store, slug);
    let started: BTreeSet<&str> = t.tasks.iter().filter(|x| x.state != State::Planned).map(|x| x.id.as_str()).collect();
    let mut ids = BTreeSet::new();
    for p in &plan {
        if !valid_id(&p.id) {
            return Err(format!("task id `{}` isn't like t1, t2, …", p.id));
        }
        if started.contains(p.id.as_str()) {
            return Err(format!("`{}` is a task that already started; give planned tasks new ids", p.id));
        }
        if !ids.insert(p.id.as_str()) {
            return Err(format!("two tasks are `{}`", p.id));
        }
        if !agents.iter().any(|a| a == &p.agent) {
            return Err(format!("`{}`: the docket has no agent `{}` (list_agents says which it has)", p.id, p.agent));
        }
        if p.instructions.trim().is_empty() {
            return Err(format!("`{}` has no instructions", p.id));
        }
    }
    for p in &plan {
        for d in &p.depends_on {
            if d == &p.id || !(ids.contains(d.as_str()) || started.contains(d.as_str())) {
                return Err(format!("`{}` depends on `{d}`, which isn't another task", p.id));
            }
        }
    }
    if let Some(id) = cycle(&plan) {
        return Err(format!("the plan's dependencies go round in a circle through `{id}`"));
    }
    let new: Vec<Task> = plan
        .into_iter()
        .map(|p| Task {
            id: p.id,
            agent: p.agent,
            instructions: p.instructions,
            criteria: p.criteria.into_iter().map(|c| c.trim().to_string()).filter(|c| !c.is_empty()).collect(),
            depends_on: p.depends_on,
            state: State::Planned,
            summary: String::new(),
            started_at: 0,
        })
        .collect();
    let old: Vec<&Task> = t.tasks.iter().filter(|x| x.state == State::Planned).collect();
    if old.len() == new.len() && old.iter().zip(&new).all(|(a, b)| *a == b) {
        return Ok(t);
    }
    t.tasks.retain(|x| x.state != State::Planned);
    t.tasks.extend(new);
    t.plan.version += 1;
    t.plan.by = Some(by);
    write(store, slug, &t)?;
    Ok(t)
}

/// A task on a dependency cycle within `plan`, if there is one.
fn cycle(plan: &[PlannedTask]) -> Option<String> {
    let deps: BTreeMap<&str, &[String]> = plan.iter().map(|p| (p.id.as_str(), p.depends_on.as_slice())).collect();
    // 0: not seen, 1: on the path, 2: done.
    fn visit<'a>(id: &'a str, deps: &BTreeMap<&'a str, &'a [String]>, mark: &mut BTreeMap<&'a str, u8>) -> Option<String> {
        match mark.get(id) {
            Some(1) => return Some(id.to_string()),
            Some(2) => return None,
            _ => {}
        }
        mark.insert(id, 1);
        for d in deps.get(id).copied().unwrap_or_default() {
            if deps.contains_key(d.as_str()) {
                if let Some(c) = visit(d, deps, mark) {
                    return Some(c);
                }
            }
        }
        mark.insert(id, 2);
        None
    }
    let mut mark = BTreeMap::new();
    deps.keys().find_map(|id| visit(id, &deps, &mut mark))
}

/// Approve plan `version`, the one you looked at. Refused when the plan changed since, or there's none.
pub fn approve(store: &Store, slug: &str, version: u32) -> Result<Tasks, String> {
    let _g = lock();
    approve_locked(store, slug, version)
}

fn approve_locked(store: &Store, slug: &str, version: u32) -> Result<Tasks, String> {
    let mut t = read(store, slug);
    if t.plan.version == 0 {
        return Err("there's no worker plan to approve yet".into());
    }
    if version != t.plan.version {
        return Err(format!("the plan changed since you looked (now version {}); look again before approving", t.plan.version));
    }
    if t.plan.approved != version {
        t.plan.approved = version;
        write(store, slug, &t)?;
    }
    Ok(t)
}

/// You submit the plan you looked at (`version`), as `plan`, which may have your edits: they're
/// saved as a new version by you, and the plan as it is then is approved. Returns the tasks and
/// whether you changed the plan.
pub fn submit(store: &Store, slug: &str, plan: Vec<PlannedTask>, version: u32, agents: &[String]) -> Result<(Tasks, bool), String> {
    let _g = lock();
    let now = read(store, slug).plan.version;
    if now == 0 && plan.is_empty() {
        return Err("there's no worker plan to approve yet".into());
    }
    if now != version {
        return Err(format!("the worker changed the plan since you looked (now version {now}); look again before submitting"));
    }
    let t = set_plan_locked(store, slug, plan, Author::You, agents)?;
    let edited = t.plan.version != version;
    Ok((approve_locked(store, slug, t.plan.version)?, edited))
}

/// The planned tasks of `t`, as the plan holds them.
pub fn planned(t: &Tasks) -> Vec<PlannedTask> {
    t.tasks
        .iter()
        .filter(|x| x.state == State::Planned)
        .map(|x| PlannedTask {
            id: x.id.clone(),
            agent: x.agent.clone(),
            instructions: x.instructions.clone(),
            criteria: x.criteria.clone(),
            depends_on: x.depends_on.clone(),
        })
        .collect()
}

/// Record plan version `t.plan.version` in the item's history (`itemdoc::PLAN`), once it changed.
pub fn record(tools: &crate::tools::Tools, store: &Store, slug: &str, t: &Tasks) -> Result<(), String> {
    let by = t.plan.by.unwrap_or(Author::Claude);
    let who = match by {
        Author::You => "your edits",
        Author::Claude => "proposed by the worker",
    };
    let text = serde_json::to_string_pretty(&planned(t)).unwrap() + "\n";
    crate::itemdoc::record_plan(tools, store, slug, &text, by, &format!("Version {}: {who}", t.plan.version)).map(|_| ())
}

/// An earlier plan version from its history (`plan.json`), as your edit to propose again: tasks
/// that have started since are left out, and so is waiting for them.
pub fn from_record(text: &str, t: &Tasks) -> Result<Vec<PlannedTask>, String> {
    let plan: Vec<PlannedTask> = serde_json::from_str(text).map_err(|e| format!("that plan version can't be read: {e}"))?;
    let started: BTreeSet<&str> = t.tasks.iter().filter(|x| x.state != State::Planned).map(|x| x.id.as_str()).collect();
    Ok(plan.into_iter().filter(|p| !started.contains(p.id.as_str())).collect())
}

/// What the worker is told when you approve the plan.
pub fn approved_prompt(t: &Tasks, edited: bool) -> String {
    let mut p = format!("The user approved worker plan version {}", t.plan.version);
    p.push_str(if edited { ", with their edits: follow the plan as it is now, not as you proposed it.\n" } else { ".\n" });
    p.push_str("Start each planned task with start_agent and its `task` id once the tasks it waits for are done, and keep the item doc up to date.\n");
    for x in t.tasks.iter().filter(|x| x.state == State::Planned) {
        p.push_str(&format!("\n- {} ({})", x.id, x.agent));
        if !x.depends_on.is_empty() {
            p.push_str(&format!(", waits for {}", x.depends_on.join(", ")));
        }
        p.push_str(&format!(": {}", x.instructions.trim()));
        if !x.criteria.is_empty() {
            p.push_str(&format!("\n  Criteria: {}", x.criteria.join("; ")));
        }
    }
    p
}

/// Mark planned task `id` running, at `now`: only while the plan as it is now is approved.
pub fn start_planned(store: &Store, slug: &str, id: &str, now: u64) -> Result<Task, String> {
    let _g = lock();
    let mut t = read(store, slug);
    let approved = t.plan.is_approved();
    let task = t.tasks.iter_mut().find(|x| x.id == id).ok_or_else(|| format!("no task `{id}`"))?;
    if task.state != State::Planned {
        return Err(format!("task `{id}` isn't waiting to start: it's {}", format!("{:?}", task.state).to_lowercase()));
    }
    if !approved {
        return Err("the worker plan isn't approved: the user approves it by submitting it in Docket. Tell them it's ready, \
                    and wait"
            .into());
    }
    task.state = State::Running;
    task.started_at = now;
    let out = task.clone();
    write(store, slug, &t)?;
    Ok(out)
}

/// Change task `id` with `f` and return it as it is now.
pub fn update(store: &Store, slug: &str, id: &str, f: impl FnOnce(&mut Task)) -> Result<Task, String> {
    let _g = lock();
    let mut t = read(store, slug);
    let task = t.tasks.iter_mut().find(|t| t.id == id).ok_or_else(|| format!("no task `{id}`"))?;
    f(task);
    let out = task.clone();
    write(store, slug, &t)?;
    Ok(out)
}

/// Forget every task, with each one's session files: the item starts over (`session::start_over`).
/// Their sessions must be closed first.
pub fn clear(store: &Store, slug: &str) -> Result<(), String> {
    let _g = lock();
    let dir = store.item_dir(slug);
    remove_if_present(&dir.join(FILE))?;
    match std::fs::remove_dir_all(dir.join(DIR)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

fn remove_if_present(p: &std::path::Path) -> Result<(), String> {
    match std::fs::remove_file(p) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Remove task `id` (a start that failed).
pub fn remove(store: &Store, slug: &str, id: &str) -> Result<(), String> {
    let _g = lock();
    let mut t = read(store, slug);
    t.tasks.retain(|t| t.id != id);
    write(store, slug, &t)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tasks_are_numbered_in_order_and_kept_on_disk() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-aaaaaaaaaaaa";
        std::fs::create_dir_all(store.item_dir(slug)).unwrap();
        assert_eq!(read(&store, slug), Tasks::default());
        let a = add(&store, slug, "plan", "Plan it.", vec!["works".into()], 7).unwrap();
        let b = add(&store, slug, "build", "Build it.", vec![], 8).unwrap();
        assert_eq!((a.id.as_str(), b.id.as_str(), a.state), ("t1", "t2", State::Running));
        update(&store, slug, "t1", |t| (t.state, t.summary) = (State::Done, "Planned.".into())).unwrap();
        remove(&store, slug, "t2").unwrap();
        assert_eq!(add(&store, slug, "build", "Again.", vec![], 9).unwrap().id, "t2");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(store.item_dir(slug).join(FILE)).unwrap()).unwrap();
        assert_eq!(v["tasks"][0], serde_json::json!({
            "id": "t1", "agent": "plan", "instructions": "Plan it.", "criteria": ["works"],
            "state": "done", "summary": "Planned.", "startedAt": 7,
        }));
        assert_eq!(v["plan"], serde_json::json!({ "version": 0, "approved": 0 }));
        assert!(update(&store, slug, "t9", |_| {}).unwrap_err().contains("no task"));
        assert!(valid_id("t12") && !valid_id("t") && !valid_id("x1") && !valid_id("t1/.."));
        assert_eq!(State::parse("done").unwrap(), State::Done);
        assert!(State::parse("paused").is_err());
        std::fs::create_dir_all(store.item_dir(slug).join(DIR).join("t1")).unwrap();
        clear(&store, slug).unwrap();
        assert!(!store.item_dir(slug).join(DIR).exists());
        assert_eq!(add(&store, slug, "plan", "Afresh.", vec![], 10).unwrap().id, "t1", "ids start over");
        clear(&store, slug).unwrap();
        clear(&store, slug).unwrap();
    }

    fn p(id: &str, agent: &str, deps: &[&str]) -> PlannedTask {
        PlannedTask { id: id.into(), agent: agent.into(), instructions: format!("Do {id}."), criteria: vec![], depends_on: deps.iter().map(|d| d.to_string()).collect() }
    }

    fn setup() -> (tempfile::TempDir, Store, &'static str, Vec<String>) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-aaaaaaaaaaaa";
        std::fs::create_dir_all(store.item_dir(slug)).unwrap();
        (t, store, slug, vec!["plan".into(), "build".into()])
    }

    #[test]
    fn a_plan_replaces_the_planned_tasks_and_keeps_started_ones() {
        let (_t, store, slug, agents) = setup();
        let research = add(&store, slug, "plan", "Look around.", vec![], 1).unwrap();
        let t = set_plan(&store, slug, vec![p("t2", "build", &["t1"]), p("t3", "build", &["t2"])], Author::Claude, &agents).unwrap();
        assert_eq!((t.plan.version, t.plan.approved, t.plan.by), (1, 0, Some(Author::Claude)));
        assert_eq!(t.tasks.iter().map(|x| (x.id.as_str(), x.state)).collect::<Vec<_>>(), [("t1", State::Running), ("t2", State::Planned), ("t3", State::Planned)]);
        assert_eq!(t.tasks[1].depends_on, ["t1"], "a planned task can wait for a started one");
        // The same plan again is no new version; a different one is, and drops what it left out.
        assert_eq!(set_plan(&store, slug, vec![p("t2", "build", &["t1"]), p("t3", "build", &["t2"])], Author::Claude, &agents).unwrap().plan.version, 1);
        let t = set_plan(&store, slug, vec![p("t2", "build", &[])], Author::You, &agents).unwrap();
        assert_eq!((t.plan.version, t.plan.by, t.tasks.len()), (2, Some(Author::You), 2));
        assert_eq!(t.tasks[0], research);
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(store.item_dir(slug).join(FILE)).unwrap()).unwrap();
        assert_eq!(v["plan"], serde_json::json!({ "version": 2, "approved": 0, "by": "you" }));
        assert_eq!(v["tasks"][1]["state"], "planned");
        assert!(v["tasks"][1].get("dependsOn").is_none(), "no empty dependsOn on disk");
        // Ad hoc tasks number after planned ones.
        assert_eq!(add(&store, slug, "plan", "More.", vec![], 2).unwrap().id, "t3");
    }

    #[test]
    fn a_plan_must_hang_together() {
        let (_t, store, slug, agents) = setup();
        add(&store, slug, "plan", "Look around.", vec![], 1).unwrap();
        let bad = |plan: Vec<PlannedTask>| set_plan(&store, slug, plan, Author::Claude, &agents).unwrap_err();
        assert!(bad(vec![p("t1", "build", &[])]).contains("already started"));
        assert!(bad(vec![p("x", "build", &[])]).contains("isn't like"));
        assert!(bad(vec![p("t2", "build", &[]), p("t2", "build", &[])]).contains("two tasks"));
        assert!(bad(vec![p("t2", "deploy", &[])]).contains("no agent `deploy`"));
        assert!(bad(vec![p("t2", "build", &["t9"])]).contains("depends on `t9`"));
        assert!(bad(vec![p("t2", "build", &["t2"])]).contains("depends on `t2`"));
        assert!(bad(vec![p("t2", "build", &["t4"]), p("t3", "build", &["t2"]), p("t4", "build", &["t3"])]).contains("circle"));
        assert!(bad(vec![PlannedTask { instructions: " ".into(), ..p("t2", "build", &[]) }]).contains("no instructions"));
        assert_eq!(read(&store, slug).plan.version, 0, "nothing written");
    }

    #[test]
    fn planned_tasks_start_only_while_the_plan_as_it_is_is_approved() {
        let (_t, store, slug, agents) = setup();
        assert!(approve(&store, slug, 0).unwrap_err().contains("no worker plan"));
        set_plan(&store, slug, vec![p("t1", "build", &[]), p("t2", "build", &["t1"])], Author::Claude, &agents).unwrap();
        assert!(start_planned(&store, slug, "t1", 5).unwrap_err().contains("isn't approved"));
        assert!(approve(&store, slug, 2).unwrap_err().contains("changed since you looked"));
        assert!(approve(&store, slug, 1).unwrap().plan.is_approved());
        let t1 = start_planned(&store, slug, "t1", 5).unwrap();
        assert_eq!((t1.state, t1.started_at), (State::Running, 5));
        assert!(start_planned(&store, slug, "t1", 6).unwrap_err().contains("it's running"));
        assert!(start_planned(&store, slug, "t9", 6).unwrap_err().contains("no task"));
        // The worker proposes again: the new version waits for you; t1 carries on.
        let t = set_plan(&store, slug, vec![p("t2", "build", &["t1"]), p("t3", "build", &[])], Author::Claude, &agents).unwrap();
        assert!(!t.plan.is_approved());
        assert_eq!(t.tasks[0].state, State::Running);
        assert!(start_planned(&store, slug, "t2", 7).unwrap_err().contains("isn't approved"));
        approve(&store, slug, 2).unwrap();
        start_planned(&store, slug, "t2", 7).unwrap();
        assert_eq!(State::parse("planned").unwrap(), State::Planned);
    }

    #[test]
    fn your_submit_saves_your_edits_and_approves_the_plan_as_it_is() {
        let (_t, store, slug, agents) = setup();
        assert!(submit(&store, slug, vec![], 0, &agents).unwrap_err().contains("no worker plan"));
        set_plan(&store, slug, vec![p("t1", "plan", &[]), p("t2", "build", &["t1"])], Author::Claude, &agents).unwrap();
        // Unchanged: approved as the worker wrote it.
        let (t, edited) = submit(&store, slug, vec![p("t1", "plan", &[]), p("t2", "build", &["t1"])], 1, &agents).unwrap();
        assert!(!edited && t.plan.is_approved());
        assert_eq!((t.plan.version, t.plan.by), (1, Some(Author::Claude)));
        let msg = approved_prompt(&t, edited);
        assert!(msg.starts_with("The user approved worker plan version 1.\n"), "{msg}");
        assert!(msg.contains("- t2 (build), waits for t1: Do t2."), "{msg}");
        // The worker proposes again; you edit that and submit: your version is the one approved.
        set_plan(&store, slug, vec![p("t1", "plan", &[]), p("t2", "build", &[])], Author::Claude, &agents).unwrap();
        assert!(submit(&store, slug, vec![p("t1", "plan", &[])], 1, &agents).unwrap_err().contains("changed the plan since you looked"));
        let mine = vec![p("t1", "plan", &[]), PlannedTask { criteria: vec!["Fast".into(), " ".into()], ..p("t2", "build", &["t1"]) }];
        let (t, edited) = submit(&store, slug, mine, 2, &agents).unwrap();
        assert!(edited && t.plan.is_approved());
        assert_eq!((t.plan.version, t.plan.by), (3, Some(Author::You)));
        assert_eq!(t.tasks[1].criteria, ["Fast"], "blank criteria dropped");
        assert!(approved_prompt(&t, edited).contains("with their edits"));
        assert!(submit(&store, slug, vec![p("t1", "nope", &[])], 3, &agents).unwrap_err().contains("no agent"));
        assert!(read(&store, slug).plan.is_approved(), "a refused submit changes nothing");
    }
}
