//! A docket's worker config, `dockets/<d>/worker.md`: which of the docket's agents (see
//! `agent.rs`) an item's worker may start, and how.
//!
//! Each item has one worker. It plans the item and runs each worker task as a session of one of
//! the docket's agents, and asks Docket first: [`may_start`] is that check. Starting is the authorization moment, so an
//! agent that touches production or external systems should be `approve`.
//!
//! ```yaml
//! ---
//! agents:
//!   plan: auto      # starts on its own
//!   deploy: approve # waits for the user
//! ---
//! ```
//!
//! An agent not listed can't be started. An unknown key or policy is an error. The body after the
//! frontmatter is the worker's own, kept for its prompt. Docket writes the default
//! (`src-tauri/defaults/worker.md`) into each docket and leaves an existing file alone. Item
//! sessions can't edit it (`hooks.rs`).
//!
//! # Decisions
//!
//! - The policy is per agent, not one switch for the docket or the flow: how much a human is in
//!   the loop is a dial on each agent. More policies, such as starting on its own with a sampled
//!   human audit, are new [`Start`] variants, not a new format.
use crate::agent::split_frontmatter;
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

pub const FILE: &str = "worker.md";
pub const DEFAULT: &str = include_str!("../defaults/worker.md");

/// Whether the worker may start an agent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Start {
    /// On its own.
    Auto,
    /// Only once the user confirms.
    Approve,
    /// Not at all.
    NotAllowed,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Worker {
    #[serde(default)]
    pub agents: BTreeMap<String, Start>,
}

impl Worker {
    pub fn start(&self, agent: &str) -> Start {
        self.agents.get(agent).copied().unwrap_or(Start::NotAllowed)
    }
}

pub fn parse(text: &str) -> Result<Worker, String> {
    match split_frontmatter(text).0 {
        Some(f) if !f.trim().is_empty() => serde_yaml_ng::from_str(f).map_err(|e| format!("worker: {e}")),
        _ => Ok(Worker::default()),
    }
}

pub fn path(store: &Store, docket: &str) -> PathBuf {
    store.docket_dir(docket).join(FILE)
}

/// `docket`'s worker config; the default when the file is missing or the item has no docket.
pub fn load(store: &Store, docket: Option<&str>) -> Result<Worker, String> {
    let Some(d) = docket else { return parse(DEFAULT) };
    let p = path(store, d);
    match std::fs::read_to_string(&p) {
        Ok(t) => parse(&t).map_err(|e| format!("{}: {e}", p.display())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => parse(DEFAULT),
        Err(e) => Err(format!("{}: {e}", p.display())),
    }
}

/// Whether an item's worker in `docket` may start `agent`. A broken `worker.md` is an error, never
/// a yes.
pub fn may_start(store: &Store, docket: Option<&str>, agent: &str) -> Result<Start, String> {
    load(store, docket).map(|w| w.start(agent))
}

/// Write the default `worker.md` into `docket`, unless it has one.
pub fn ensure_default(store: &Store, docket: &str) -> io::Result<()> {
    let p = path(store, docket);
    if !p.exists() {
        write_atomic(&p, DEFAULT.as_bytes())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_starts_plan_and_build_on_its_own() {
        let w = parse(DEFAULT).unwrap();
        assert_eq!((w.start("plan"), w.start("build")), (Start::Auto, Start::Auto));
        assert_eq!(w.start("deploy"), Start::NotAllowed);
    }

    #[test]
    fn each_docket_says_which_agents_need_approval() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        std::fs::create_dir_all(store.docket_dir("web")).unwrap();
        assert_eq!(may_start(&store, Some("web"), "build").unwrap(), Start::Auto, "no file: the default");
        assert_eq!(may_start(&store, None, "plan").unwrap(), Start::Auto);

        std::fs::write(path(&store, "web"), "---\nagents:\n  build: approve\n  deploy: approve\n---\nWorker notes.\n").unwrap();
        ensure_default(&store, "web").unwrap();
        assert!(std::fs::read_to_string(path(&store, "web")).unwrap().contains("deploy"), "kept the user's file");
        assert_eq!(may_start(&store, Some("web"), "deploy").unwrap(), Start::Approve);
        assert_eq!(may_start(&store, Some("web"), "build").unwrap(), Start::Approve);
        assert_eq!(may_start(&store, Some("web"), "plan").unwrap(), Start::NotAllowed, "not listed");

        std::fs::write(path(&store, "web"), "---\nagents: { build: always }\n---\n").unwrap();
        assert!(may_start(&store, Some("web"), "build").is_err(), "a typo is an error, not a yes");
        std::fs::write(path(&store, "web"), "---\nagent: { build: auto }\n---\n").unwrap();
        assert!(may_start(&store, Some("web"), "build").unwrap_err().contains("agent"));
    }
}
