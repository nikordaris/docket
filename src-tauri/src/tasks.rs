//! Worker tasks: the agent sessions an item's worker started, and where each one stands.
//!
//! `items/<slug>/tasks.json` is the record. With the item doc it is everything a worker needs to
//! pick up again after a restart (see `docs/design.md`, "the worker is stateless"):
//!
//! ```json
//! { "tasks": [ { "id": "t1", "agent": "build", "instructions": "…", "criteria": ["…"],
//!               "state": "running", "summary": "…", "startedAt": 1766300000 } ] }
//! ```
//!
//! - `id` is `t1`, `t2`, … in the order started, not reused until Start over clears the tasks
//!   ([`clear`]). The task's Herdr agent is
//!   `session::task_agent(slug, id)`.
//! - `agent` is one of the docket's agents (`agent.rs`); `instructions` and `criteria` are what the
//!   worker gave it; `startedAt` is Unix seconds.
//! - `state` is `running`, `done` (the agent said so) or `stopped` (the worker or the user ended
//!   it). `summary` is the agent's latest word on what it's doing or did.
//!
//! Only Docket writes the file: the worker through `start_agent` and `stop_agent`, each agent
//! through `report_task`, all MCP tools (`mcp.rs`). Sessions can't edit it (`hooks.rs`). Unknown
//! fields are kept out by serde, so add new ones with `#[serde(default)]`.
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

pub const FILE: &str = "tasks.json";
/// `items/<slug>/tasks/<id>/`: each task session's Claude settings and MCP config.
pub const DIR: &str = "tasks";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Running,
    Done,
    Stopped,
}

impl State {
    pub fn parse(s: &str) -> Result<State, String> {
        match s {
            "running" => Ok(State::Running),
            "done" => Ok(State::Done),
            "stopped" => Ok(State::Stopped),
            _ => Err(format!("unknown state `{s}`: running, done or stopped")),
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
    pub state: State,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub started_at: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tasks {
    #[serde(default)]
    pub tasks: Vec<Task>,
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
        state: State::Running,
        summary: String::new(),
        started_at: now,
    };
    t.tasks.push(task.clone());
    write(store, slug, &t)?;
    Ok(task)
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
}
