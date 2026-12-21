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
//! # Asking the user
//!
//! The worker starts an agent with the MCP tool `start_agent`, which refuses an agent [`may_start`]
//! doesn't allow. For `approve`, the user says yes in the worker's chat: the item session's
//! settings run `docket hook may-start` ([`hook_main`]) before each `start_agent` call, and it
//! answers Claude's PreToolUse hook with `allow`, `ask` or `deny` ([`decision`]). A hook's `ask`
//! prompts even where a rule would allow the tool, and the session can't change its settings.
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

/// Claude's PreToolUse answer for item `slug`'s worker starting `agent`: `allow` (auto), `ask`
/// (approve), or `deny` (not listed, or a broken `worker.md`), with the reason.
pub fn decision(store: &Store, slug: &str, agent: &str) -> serde_json::Value {
    let docket = store.read_item(slug).ok().flatten().and_then(|i| i.docket).map(|b| b.name);
    let (d, why) = match may_start(store, docket.as_deref(), agent) {
        Ok(Start::Auto) => ("allow", format!("worker.md starts `{agent}` on its own")),
        Ok(Start::Approve) => ("ask", format!("worker.md says `{agent}` starts only once you approve")),
        Ok(Start::NotAllowed) => ("deny", format!("worker.md doesn't list `{agent}`, so the worker can't start it")),
        Err(e) => ("deny", format!("worker.md can't be read, so no agent starts: {e}")),
    };
    serde_json::json!({
        "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": d, "permissionDecisionReason": why }
    })
}

/// `docket hook may-start --root <Docket folder> --item <slug>`: reads Claude's PreToolUse event on
/// stdin and prints [`decision`] for its `agent`. Anything it can't read is a `deny`.
pub fn hook_main(args: &[String]) -> i32 {
    let arg = |k: &str| args.iter().position(|a| a == k).and_then(|i| args.get(i + 1)).cloned();
    let (Some("may-start"), Some(root), Some(slug)) = (args.first().map(String::as_str), arg("--root"), arg("--item")) else {
        eprintln!("usage: docket hook may-start --root <dir> --item <slug>");
        return 2;
    };
    let mut input = String::new();
    let _ = std::io::Read::read_to_string(&mut std::io::stdin(), &mut input);
    let event: serde_json::Value = serde_json::from_str(&input).unwrap_or_default();
    let agent = event["tool_input"]["agent"].as_str().unwrap_or_default();
    let out = if crate::app::check_slug(&slug).is_err() || agent.is_empty() {
        serde_json::json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "no agent named" } })
    } else {
        decision(&Store::new(&root), &slug, agent)
    };
    println!("{out}");
    0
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

    #[test]
    fn the_hook_asks_the_user_only_for_approve_agents() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-aaaaaaaaaaaa";
        let mut item = crate::docket::tests::sample_item(slug);
        item.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd: t.path().into(), dirs: vec![] });
        store.write_item(&item).unwrap();
        std::fs::create_dir_all(store.docket_dir("web")).unwrap();
        std::fs::write(path(&store, "web"), "---\nagents:\n  plan: auto\n  deploy: approve\n---\n").unwrap();
        let d = |a: &str| decision(&store, slug, a)["hookSpecificOutput"]["permissionDecision"].as_str().unwrap().to_string();
        assert_eq!((d("plan"), d("deploy"), d("build")), ("allow".into(), "ask".into(), "deny".into()));
        std::fs::write(path(&store, "web"), "---\nagents: [\n---\n").unwrap();
        assert_eq!(d("plan"), "deny", "a broken worker.md starts nothing");
    }
}
