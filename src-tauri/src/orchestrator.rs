//! The orchestrator: the app-wide Claude session, the chat the Claude panel shows unless an item's
//! session is picked (the user chats with that about the item). It sees every docket
//! and the app's settings, and drives the app through Docket's MCP tools. It does no item work
//! itself: an item's work belongs to the item's session, and plugin writing to the Settings session
//! (`settings_session.rs`); it passes messages to them with MCP tools.
//!
//! It runs in `sessions/orchestrator/`, with the dockets folder added so it can read every docket.
//! Its instructions go in `sessions/orchestrator.md`, passed with `--append-system-prompt-file`; its
//! Claude settings in `sessions/orchestrator.json`, outside its folder, so it can't loosen its own
//! rules. Its MCP config, `sessions/orchestrator.mcp.json`, makes it caller `orchestrator` (see
//! `mcp.rs`).
//!
//! It's the only Docket session started with `--remote-control`, so the user can carry on the
//! chat from claude.ai or the Claude app. Item sessions and the Settings session stay local.
//!
//! What the user is looking at reaches it through `get_focus`: the app reports the active docket
//! and the selected item with the `set_focus` command, kept in memory on `Inner`.
//!
//! It never runs without its Docket tools: Claude doesn't restart an MCP server that exits, and
//! without them it falls back to reading files and running scripts. Opening restarts a live
//! session whose shim has gone (`mcp::connected`), and closes a fresh one whose shim doesn't start,
//! with an error. Claude starts no MCP servers while it shows its folder-trust dialog, so a
//! session that reports no status yet counts as still starting, not as broken.
//!
//! Dockets used to have a session each (`dk-docket-<name>`, labelled `docket:<name>`). Opening the
//! orchestrator ends any that are left and removes their files.
use crate::mcp;
use crate::session::Herdr;
use crate::settings_session::{Fixed, open_fixed, rule_path, sessions_dir};
use crate::store::Store;
use serde_json::json;
use std::path::PathBuf;
use std::sync::Mutex;

/// Its Herdr agent. Item agents are `dk-<hex>`, so this can't clash.
pub const AGENT: &str = "dk-orchestrator";
const LABEL: &str = "orchestrator";

fn work_dir(store: &Store) -> PathBuf {
    sessions_dir(store).join("orchestrator")
}
fn file(store: &Store, ext: &str) -> PathBuf {
    sessions_dir(store).join(format!("orchestrator.{ext}"))
}

/// The orchestrator's instructions and Claude settings. Pure.
pub fn files(store: &Store) -> (String, serde_json::Value) {
    let root = &store.root;
    let dockets = store.dockets_dir();
    let prompt = format!(
        "# Docket orchestrator\n\n\
         You run inside Docket, a work queue app, and are the user's chat about the app and every docket. You see every docket and the \
         app's settings, and you drive the app for the user. You don't do an item's work yourself.\n\n\
         ## What the user is looking at\n\n\
         Call `get_focus` when the user says \"this\", \"here\" or \"this one\": it returns the docket shown and the \
         item selected, if any. Don't rely on an earlier answer; the user moves around.\n\n\
         ## Dockets\n\n\
         Each docket is a folder in `{dockets}/<name>/`:\n\n\
         - `docket.json`: the docket. Fields: `name`, `plugins` (its workspace plugin instances, each with `name`, \
         `plugin`, `config`, `status`, `error`).\n\
         - `sources.json`: what fills the docket, `{{\"sources\": [...]}}`, each with `name`, `plugin` (a folder in \
         `{root}/source-plugins/`), `config`, `paused`.\n\
         - `items/<slug>/`: each item's folder: `item.json` (a copy of the item: `slug`, `source`, `id`, `title`, \
         `updatedAt`, `tags` from the source, `userTags` (the user's; they win over `tags`), `payload`, `status` \
         (Docket's own: `triage`, `todo`, `in_progress`, `done`, or `declined`, an archive the user can revive \
         from), `sourceState` (`open` or `closed`: what the source says, which never changes `status`), \
         `session`, `docket`), `item.md` (the source's copy of the item) and `notes/*.md`.\n\
         - `items.json`: an index of the docket, newest first. Docket rewrites it on every change; read it, don't \
         edit it.\n\
         - `agents/<name>/`: the docket's agents, a folder each: `AGENTS.md`, a Claude Code subagent file (frontmatter: \
         `description`, `tools`, `disallowedTools`, `model`; body: its instructions), and `settings.json` in \
         Claude's settings format saying what else it may do (permission rules, network, secrets). Each item's own session runs `build`. The user edits these in the app; \
         you can't, but can suggest changes.\n\
         - `<instance>/`: each workspace plugin's own folder (a clone and its worktrees, for example).\n\n\
         ## Changing things\n\n\
         Read the files freely, but make every change with the `docket` MCP tools. Tools that act on a docket take \
         its name as `docket`. They check the change, don't collide with sync or item sessions, and the app shows \
         the result right away. The JSON files are read-only to you. If a tool says Docket isn't running, tell the \
         user; don't edit the files instead. If you have no `docket` tools at all, say Docket's tools aren't \
         connected and ask the user to restart Docket; don't work around them with shell commands, scripts or by \
         reading the files.\n\n\
         - Dockets: `list_dockets`, `create_docket`, `get_docket`.\n\
         - Items: `list_items`, `get_item`, `tag_item`, `set_item_status`. An item's status is the user's call. New \
         items arrive in `triage`; help the user triage them into `todo` or `declined`. When the source closes an \
         item (`sourceState: closed`), point it out and let the user decide.\n\
         - Sources: `list_sources`, `create_source`, `update_source`, `set_source_paused`, `delete_source`. A source \
         only syncs if its plugin is enabled; `list_plugins` shows each plugin's config keys.\n\
         - Workspace plugins: `add_workspace_plugin` runs the plugin's setup in the background; check `get_docket` \
         for `ready` or `error`.\n\
         - App settings: `get_app_settings`, `set_app_settings` (the programs Docket runs and extra PATH folders).\n\n\
         ## Work you hand on\n\n\
         - An item's work (research, plans, code, its item doc) belongs to the item's own Claude \
         session. The user starts it from the item in Docket, and selecting the item opens a chat with it in the \
         Claude panel. Pass a message to it with `message_item` only when the user asks you to, such as when \
         they're managing several items from here. For back-and-forth on one item, suggest they select it and \
         talk to its session, so that conversation stays with the item.\n\
         - Writing or changing a plugin belongs to the Settings session: pass the request with \
         `ask_settings_session`, then tell the user they can follow it on Docket's Settings page. Docket only runs \
         a plugin after the user reviews and enables it there.\n\n\
         Plugin code, enabling plugins and Claude settings are not yours to change.\n",
        dockets = dockets.display(),
        root = root.display(),
    );
    let mut deny = Vec::new();
    let edit = |deny: &mut Vec<String>, p: String| deny.push(format!("Edit({p})"));
    // `.internal/` holds hook scripts, session settings (its own too) and plugin enable records;
    // `run/` the MCP socket.
    for rel in ["source-plugins", "workspace-plugins", crate::store::INTERNAL, "run", "legacy", ".claude"] {
        edit(&mut deny, format!("{}/**", rule_path(&root.join(rel))));
    }
    edit(&mut deny, rule_path(&root.join("CLAUDE.md")));
    // Items and dockets change through the MCP tools, or belong to sync and item sessions.
    edit(&mut deny, format!("{}/**", rule_path(&root.join("items"))));
    edit(&mut deny, format!("{}/**", rule_path(&dockets)));
    // Like every session, it's held to declared outputs: it has none, so it can't push, merge or
    // publish (see `agent.rs`).
    let outputs = crate::agent::no_outputs();
    deny.extend(outputs.deny);
    let mut ask = outputs.ask;
    ask.extend(mcp::ask_rules());
    let v = json!({
        "permissions": {
            "defaultMode": "acceptEdits",
            "allow": mcp::allow_rules(),
            "ask": ask,
            "deny": deny,
            "additionalDirectories": [dockets],
        }
    });
    (prompt, v)
}

fn fixed(store: &Store, prompt: String) -> Fixed {
    Fixed {
        agent: AGENT.into(),
        label: LABEL.into(),
        cwd: work_dir(store),
        claude_md: Some((file(store, "md"), prompt)),
        settings: file(store, "json"),
        hash: file(store, "hash"),
        // The one session reachable from elsewhere (claude.ai, the Claude app): the user's chat
        // goes where they do. Item sessions and the Settings session stay local.
        // --mcp-config takes several values, so a flag must follow it.
        args: vec![
            "--mcp-config".into(),
            file(store, "mcp.json").display().to_string(),
            "--settings".into(),
            file(store, "json").display().to_string(),
            "--append-system-prompt-file".into(),
            file(store, "md").display().to_string(),
            "--remote-control".into(),
            "Docket".into(),
        ],
    }
}

/// End the per-docket sessions from before the orchestrator, and remove their files.
fn close_docket_sessions(store: &Store, herdr: &dyn Herdr) -> Result<(), String> {
    let old = sessions_dir(store).join("dockets");
    if !old.exists() {
        return Ok(());
    }
    for d in store.list_dockets().map_err(|e| e.to_string())? {
        herdr.close_workspaces_labeled(&format!("docket:{}", d.name))?;
    }
    std::fs::remove_dir_all(&old).map_err(|e| e.to_string())
}

/// How far a session without its Docket tools has got.
#[derive(PartialEq)]
enum Stage {
    /// No status yet: starting, or on the trust dialog if core didn't recognize it.
    Starting,
    /// On Claude's trust dialog, which comes before MCP servers start. Core reports it as blocked
    /// with this message.
    Trust,
    Running,
}

fn stage(herdr: &dyn Herdr) -> Stage {
    let all = herdr.agent_statuses().unwrap_or_default();
    match all.into_iter().find(|(a, _)| a == AGENT) {
        Some((_, s)) if s.state == "blocked" && s.msg.as_deref() == Some("trust this folder") => Stage::Trust,
        Some((_, s)) if s.state != "unknown" => Stage::Running,
        _ => Stage::Starting,
    }
}

#[cfg(not(test))]
mod wait {
    use std::time::Duration;
    /// How long a fresh session may go without a status before it counts as on the trust dialog.
    pub const STARTING: Duration = Duration::from_secs(5);
    /// How long Claude may run, once it reports a status, before its tools count as failed.
    pub const CONNECTING: Duration = Duration::from_secs(10);
    pub const POLL: Duration = Duration::from_millis(200);
}
#[cfg(test)]
mod wait {
    use std::time::Duration;
    pub const STARTING: Duration = Duration::from_millis(300);
    pub const CONNECTING: Duration = Duration::from_millis(300);
    pub const POLL: Duration = Duration::from_millis(20);
}

/// Wait for the session to connect its Docket tools. One on Claude's trust dialog, or still without
/// a status after [`wait::STARTING`], is returned for the user to answer, and connects after that.
/// One that runs without them is closed.
fn wait_connected(store: &Store, herdr: &dyn Herdr) -> Result<(), String> {
    let start = std::time::Instant::now();
    let mut up: Option<std::time::Instant> = None;
    loop {
        if mcp::connected(store, &mcp::Caller::Orchestrator) {
            return Ok(());
        }
        let stage = stage(herdr);
        if stage == Stage::Trust {
            return Ok(());
        } else if stage == Stage::Starting {
            if up.is_none() && start.elapsed() > wait::STARTING {
                return Ok(());
            }
        } else if up.get_or_insert_with(std::time::Instant::now).elapsed() > wait::CONNECTING {
            herdr.close_agent(AGENT)?;
            return Err(format!(
                "Claude started without Docket's tools, so Docket closed the orchestrator. The MCP server in \
                 {} didn't connect. Choose Try again to restart it.",
                file(store, "mcp.json").display()
            ));
        }
        std::thread::sleep(wait::POLL);
    }
}

/// Start the orchestrator, or reuse the live one if it runs with what this build would write and
/// has its Docket tools. It's never left running without them: Claude doesn't restart an MCP
/// server that exits, and without its tools it falls back to reading files and running scripts.
pub fn open(store: &Store, herdr: &dyn Herdr) -> Result<String, String> {
    herdr.ensure_server()?;
    close_docket_sessions(store, herdr)?;
    std::fs::create_dir_all(work_dir(store)).map_err(|e| e.to_string())?;
    let (prompt, v) = files(store);
    mcp::write_config(store, &file(store, "mcp.json"), &mcp::Caller::Orchestrator).map_err(|e| e.to_string())?;
    // One that is still starting or on the trust dialog has no tools yet: keep it.
    if herdr.agent_alive(AGENT) && !mcp::connected(store, &mcp::Caller::Orchestrator) && stage(herdr) == Stage::Running {
        herdr.close_agent(AGENT)?;
    }
    let agent = open_fixed(herdr, &fixed(store, prompt), &v)?;
    wait_connected(store, herdr)?;
    Ok(agent)
}

static OPEN: Mutex<()> = Mutex::new(());

/// [`open`], one at a time.
pub fn open_locked(store: &Store, herdr: &dyn Herdr) -> Result<String, String> {
    let _g = OPEN.lock().unwrap_or_else(|e| e.into_inner());
    open(store, herdr)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::tests::FakeHerdr;

    fn setup() -> (tempfile::TempDir, Store, FakeHerdr) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        (t, store, FakeHerdr::default())
    }

    #[test]
    fn rules_keep_it_off_plugins_items_and_dockets() {
        let (_t, store, _) = setup();
        let (prompt, v) = files(&store);
        let root = store.root.display().to_string();
        let deny: Vec<String> = serde_json::from_value(v["permissions"]["deny"].clone()).unwrap();
        for want in [
            format!("Edit(/{root}/source-plugins/**)"),
            format!("Edit(/{root}/workspace-plugins/**)"),
            format!("Edit(/{root}/.internal/**)"),
            format!("Edit(/{root}/items/**)"),
            format!("Edit(/{root}/dockets/**)"),
        ] {
            assert!(deny.contains(&want), "missing {want}");
        }
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert_eq!(v["permissions"]["additionalDirectories"], json!([store.dockets_dir()]));
        let ask = v["permissions"]["ask"].as_array().unwrap();
        assert!(ask.contains(&json!("mcp__docket__delete_source")) && ask.contains(&json!("mcp__docket__set_app_settings")));
        for r in ["Bash(git push:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(!deny.iter().any(|r| r.starts_with("Read(")), "it may read every docket: {deny:?}");
        for want in ["`get_focus`", "`create_docket`", "`message_item`", "`ask_settings_session`", "take its name as `docket`", "talk to its session"] {
            assert!(prompt.contains(want), "missing {want}: {prompt}");
        }
    }

    /// Its shim, running: what Claude starts from the MCP config.
    fn shim(store: &Store) -> mcp::Running {
        mcp::mark_running(&mcp::socket_path(store), &mcp::Caller::Orchestrator).unwrap()
    }

    fn starts(h: &FakeHerdr) -> usize {
        h.calls.lock().unwrap().iter().filter(|c| c.starts_with("start dk-orchestrator")).count()
    }

    #[test]
    fn one_session_for_the_app() {
        let (_t, store, h) = setup();
        let _shim = shim(&store);
        assert_eq!(open(&store, &h).unwrap(), AGENT);
        assert!(work_dir(&store).is_dir() && !work_dir(&store).join("CLAUDE.md").exists());
        let calls = h.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c.starts_with(&format!("create orchestrator {}", work_dir(&store).display()))), "{calls:?}");
        let start = calls.iter().find(|c| c.starts_with("start dk-orchestrator")).unwrap();
        assert!(start.contains(&format!("--append-system-prompt-file {}", file(&store, "md").display())));
        assert!(start.contains(&format!("--mcp-config {} --settings", file(&store, "mcp.json").display())), "{start}");
        assert!(start.ends_with("--remote-control Docket"), "reachable from elsewhere: {start}");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(file(&store, "mcp.json")).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "orchestrator");

        // Unchanged, it reattaches.
        let n = h.calls.lock().unwrap().len();
        open(&store, &h).unwrap();
        assert_eq!(h.calls.lock().unwrap().len(), n);
    }

    #[test]
    fn opening_ends_the_old_docket_sessions() {
        let (_t, store, h) = setup();
        crate::docket::create(&store, "web").unwrap();
        let old = sessions_dir(&store).join("dockets");
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("web.json"), "{}").unwrap();
        let _shim = shim(&store);
        open(&store, &h).unwrap();
        assert!(h.calls.lock().unwrap().iter().any(|c| c == "close docket:web"));
        assert!(!old.exists());
    }

    #[test]
    fn a_session_up_without_its_tools_is_closed() {
        let (_t, store, h) = setup();
        let e = open(&store, &h).unwrap_err();
        assert!(e.contains("without Docket's tools"), "{e}");
        assert!(!h.agent_alive(AGENT), "never left running without them");
    }

    #[test]
    fn a_session_reported_as_blocked_on_the_trust_dialog_is_kept() {
        let (_t, store, h) = setup();
        let on = |msg: &str| {
            h.statuses.lock().unwrap().insert(AGENT.into(), "blocked".into());
            h.reasons.lock().unwrap().insert(AGENT.into(), ("permission".into(), msg.into()));
        };
        on("trust this folder");
        assert_eq!(open(&store, &h).unwrap(), AGENT);
        open(&store, &h).unwrap();
        assert_eq!(starts(&h), 1, "reattached, not restarted");
        // Any other dialog comes after MCP servers start, so its tools are missing for real.
        on("run a command");
        assert!(open(&store, &h).is_err());
        assert!(!h.agent_alive(AGENT));
    }

    #[test]
    fn a_session_on_the_trust_dialog_is_kept() {
        let (_t, store, h) = setup();
        // No status yet: Claude shows its trust dialog before it starts MCP servers.
        h.statuses.lock().unwrap().insert(AGENT.into(), "unknown".into());
        assert_eq!(open(&store, &h).unwrap(), AGENT);
        open(&store, &h).unwrap();
        assert_eq!(starts(&h), 1, "reattached, not restarted");
    }

    #[test]
    fn a_session_whose_tools_went_is_started_again() {
        let (_t, store, h) = setup();
        let first = shim(&store);
        open(&store, &h).unwrap();
        // The shim exits (killed, say) while Claude keeps running.
        drop(first);
        h.statuses.lock().unwrap().insert(AGENT.into(), "blocked".into());
        let h = std::sync::Arc::new(h);
        let (h2, store2) = (h.clone(), Store::new(&store.root));
        // The new Claude starts its shim.
        let restarted = std::thread::spawn(move || loop {
            if starts(&h2) == 2 {
                return shim(&store2);
            }
            std::thread::sleep(std::time::Duration::from_millis(5));
        });
        open(&store, &*h).unwrap();
        let _shim = restarted.join().unwrap();
        assert!(h.calls.lock().unwrap().iter().any(|c| c == "close-agent dk-orchestrator"));
        assert_eq!(starts(&h), 2);
    }
}
