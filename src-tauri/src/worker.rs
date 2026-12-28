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
//! frontmatter is the user's instructions for the worker: [`agent`] adds them to Docket's. Docket writes the default
//! (`src-tauri/defaults/worker.md`) into each docket and leaves an existing file alone. Item
//! sessions can't edit it (`hooks.rs`).
//!
//! # The worker session
//!
//! The item's own Claude session is its worker ([`agent`]): Docket's instructions ([`PROMPT`]) and
//! `worker.md`'s body, run like any agent but defined here, not in `agents/`. It has no terminal and
//! changes no files: `Bash`, `Edit`, `Write` and `NotebookEdit` are off, so its workspace is
//! read-only too (see `hooks.rs`). It doesn't search code either (`Grep`, `Glob`): it reads the
//! item, its doc and notes, searches the web, and runs agents for the rest, all through Docket's
//! MCP tools; Claude's own subagents (`Agent`) are off too, so every agent it runs is one
//! `worker.md` allows. It is stateless: it can be closed and started again from the item
//! doc and `tasks.json`, which its session-start context lists (`session_start.py`); the tasks'
//! sessions keep running meanwhile.
//!
//! # Asking the user
//!
//! The worker starts an agent with the MCP tool `start_agent`, which refuses an agent [`may_start`]
//! doesn't allow. For `approve`, the user says yes in the worker's chat: the item session's
//! settings run `docket hook may-start` ([`hook_main`]) before each `start_agent` call, and it
//! answers Claude's PreToolUse hook with `allow`, `ask` or `deny` ([`decision`]), for the agent
//! the call names or its plan task's. A hook's `ask` prompts even where a rule would allow the
//! tool, and the session can't change its settings.
//!
//! This is on top of the worker plan (`tasks.rs`): an agent that changes the workspace starts only
//! as a task of the plan you approved, and `approve` still asks when that task starts. Approving
//! the plan says the worker understood; starting each risky agent is still its own yes.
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
/// The worker's name, as an agent: what `--agent` and Herdr's `docket.task` label say.
pub const NAME: &str = "worker";
/// What every worker is told, before `worker.md`'s body. The item's details and how to work are
/// in its session-start context.
pub const PROMPT: &str = "You are a Docket item's worker. You plan the item's work and run agents to do it, through the \
docket MCP tools; the user talks the item over with you here. You have no terminal and change no files yourself.";
/// Tools the worker never has: a terminal, editing files, searching code, or Claude's own subagents.
/// Code research is an agent's: a worker with `Grep` or `Glob` searches wherever it guesses the
/// code is, and outside its own folders that stops it on a permission dialog. Its agents start
/// through `start_agent`, which checks `worker.md`; Claude's `Agent` (once `Task`) tool would skip
/// that and give them back these tools.
pub const NO_TOOLS: &[&str] = &["Bash", "Edit", "Write", "NotebookEdit", "Grep", "Glob", "Agent", "Task"];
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

/// The worker of an item in `docket`, as an agent: Docket's instructions plus `worker.md`'s body.
pub fn agent(store: &Store, docket: Option<&str>) -> Result<crate::agent::Agent, String> {
    let text = match docket {
        Some(d) => match std::fs::read_to_string(path(store, d)) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => DEFAULT.into(),
            Err(e) => return Err(format!("{}: {e}", path(store, d).display())),
        },
        None => DEFAULT.into(),
    };
    parse(&text)?;
    let own = crate::flow::strip_comments(split_frontmatter(&text).1).trim().to_string();
    let prompt = if own.is_empty() { PROMPT.to_string() } else { format!("{PROMPT}\n\n{own}") };
    Ok(crate::agent::Agent {
        name: NAME.into(),
        description: "Plans the item's work and runs agents to do it.".into(),
        tools: None,
        disallowed_tools: NO_TOOLS.iter().map(|t| t.to_string()).collect(),
        model: None,
        prompt,
        settings: serde_json::json!({
            "permissions": { "allow": ["WebSearch"], "ask": ["WebFetch"], "deny": NO_TOOLS },
        }),
    })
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
    let store = Store::new(&root);
    let agent = if crate::app::check_slug(&slug).is_err() { String::new() } else { agent_of(&store, &slug, &event["tool_input"]) };
    let out = if agent.is_empty() {
        serde_json::json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "no agent named" } })
    } else {
        decision(&store, &slug, &agent)
    };
    println!("{out}");
    0
}

/// The agent a `start_agent` call would start: the one it names, or its plan task's (`tasks.rs`).
fn agent_of(store: &Store, slug: &str, input: &serde_json::Value) -> String {
    match (input["task"].as_str(), input["agent"].as_str()) {
        (Some(id), _) => crate::tasks::read(store, slug).tasks.into_iter().find(|t| t.id == id).map(|t| t.agent).unwrap_or_default(),
        (None, Some(a)) => a.to_string(),
        (None, None) => String::new(),
    }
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
    fn the_worker_has_no_terminal_and_takes_worker_mds_instructions() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let w = agent(&store, None).unwrap();
        assert_eq!((w.name.as_str(), w.instructions()), (NAME, PROMPT.to_string()));
        assert!(!w.writes_workspace());
        assert!(w.disallowed_tools.contains(&"Bash".into()) && w.rules().deny.contains(&"Bash".into()));
        // It doesn't search code: outside its own folders that stops on a dialog, and it's an agent's job.
        for t in ["Grep", "Glob", "Agent"] {
            assert!(w.disallowed_tools.contains(&t.into()) && w.rules().deny.contains(&t.into()), "{t}");
        }
        assert!(w.cli_args().ends_with(&["--agent".into(), NAME.into()]));

        std::fs::create_dir_all(store.docket_dir("web")).unwrap();
        std::fs::write(path(&store, "web"), "---\nagents: { plan: auto }\n---\n<!-- n -->\nPrefer small PRs.\n").unwrap();
        assert_eq!(agent(&store, Some("web")).unwrap().instructions(), format!("{PROMPT}\n\nPrefer small PRs."));
        std::fs::write(path(&store, "web"), "---\nagents: [\n---\n").unwrap();
        assert!(agent(&store, Some("web")).is_err(), "a broken worker.md doesn't start a worker");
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

        // A plan task is asked about as its agent.
        std::fs::create_dir_all(store.item_dir(slug)).unwrap();
        let plan = vec![crate::tasks::PlannedTask { title: String::new(), description: String::new(), id: "t1".into(), agent: "deploy".into(), instructions: "Ship.".into(), criteria: vec![], depends_on: vec![] }];
        crate::tasks::set_plan(&store, slug, plan, crate::flow::Author::Claude, &["deploy".into()]).unwrap();
        assert_eq!(agent_of(&store, slug, &serde_json::json!({ "task": "t1" })), "deploy");
        assert_eq!(agent_of(&store, slug, &serde_json::json!({ "task": "t9" })), "", "no such task: nothing to allow");
        assert_eq!(agent_of(&store, slug, &serde_json::json!({ "agent": "plan" })), "plan");
    }
}
