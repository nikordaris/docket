//! The Settings Claude session: writes and edits source and workspace plugins.
//!
//! The user asks for plugins through the orchestrator, which passes the request on with the
//! `ask_settings_session` MCP tool (`mcp.rs`), starting this session if needed. It runs in the
//! background; the Settings page shows it read-only, with a toggle to type into it (to answer a
//! permission dialog, say).
//!
//! It runs in `sessions/settings/` (only a `CLAUDE.md` there), with the two plugin folders as its
//! working directories. Its Claude settings live outside that folder, in `sessions/settings.json`, so
//! the session can't loosen its own rules. The deny rules are a backstop: what keeps an unreviewed
//! plugin from running is the enabled record's hash check.
//!
//! Its settings keep it away from items, dockets (and their sources) and the enable records. A plugin
//! it writes or changes doesn't run until the user reviews and enables it. When an update changes
//! the session's instructions or settings, Docket restarts it the next time it's opened.
use crate::session::Herdr;
use crate::store::{Store, write_atomic};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const AGENT: &str = "dk-settings";
const LABEL: &str = "settings";

pub fn sessions_dir(store: &Store) -> PathBuf {
    store.sessions_dir()
}
pub fn work_dir(store: &Store) -> PathBuf {
    sessions_dir(store).join("settings")
}
fn settings_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("settings.json")
}
fn hash_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("settings.hash")
}

/// Claude Code's form for an absolute path in a permission rule: `//abs/path`.
pub fn rule_path(p: &Path) -> String {
    format!("/{}", p.display())
}

/// The session's `CLAUDE.md` and Claude settings. Pure.
pub fn files(store: &Store) -> (String, serde_json::Value) {
    let src = store.source_plugins_dir();
    let ws = store.workspace_plugins_dir();
    let md = format!(
        "# Docket settings session\n\n\
         You help write and edit Docket plugins. Work only in these two folders:\n\n\
         - `{src}`: source plugins (what puts work items in the queue). Contract: `{src}/README.md`; example: `{src}/github/`.\n\
         - `{ws}`: workspace plugins (where items are worked on, e.g. git worktrees). Contract: `{ws}/README.md`; example: `{ws}/git/`.\n\n\
         Each plugin is a folder `<id>/` with `plugin.json` and one program. Test commands by hand from the plugin's folder, \
         with its settings in `DOCKET_CONFIG`, as the README describes.\n\n\
         Docket only runs a plugin after the user reviews and enables it, and any change to a plugin's files turns it off \
         until it is reviewed again. When you've made or changed a plugin, tell the user to review and enable it under \
         Settings in Docket. Don't try to enable it yourself.\n\n\
         Dockets, their sources, work items, clones and worktrees are not yours to read or change.\n",
        src = src.display(),
        ws = ws.display(),
    );
    let root = &store.root;
    let mut deny = Vec::new();
    // Dockets hold their sources (`sources.json`), so the dockets rule covers them.
    for dir in [root.join("items"), root.join("dockets"), store.bin_dir()] {
        let p = rule_path(&dir);
        // Claude Code's Edit rules cover Write too; a Write rule only draws a "never matches" warning.
        for tool in ["Read", "Edit"] {
            deny.push(format!("{tool}({p}/**)"));
        }
    }
    for f in [
        store.enabled_file(crate::store::PluginKind::Workspace),
        store.enabled_file(crate::store::PluginKind::Source),
        settings_path(store),
        hash_path(store),
    ] {
        let p = rule_path(&f);
        for tool in ["Read", "Edit"] {
            deny.push(format!("{tool}({p})"));
        }
    }
    let own = rule_path(&work_dir(store).join(".claude"));
    deny.push(format!("Edit({own}/**)"));
    // It writes plugins and has no outputs: no pushing, merging or publishing (see `agent.rs`).
    let outputs = crate::agent::no_outputs();
    deny.extend(outputs.deny);
    let v = json!({
        "permissions": {
            "defaultMode": "acceptEdits",
            "ask": outputs.ask,
            "deny": deny,
            "additionalDirectories": [src, ws],
        }
    });
    (md, v)
}

/// The `claude` arguments. Local only: no `--remote-control`, since this session can change what
/// Docket runs and shouldn't be driven from elsewhere.
fn claude_args(store: &Store) -> Vec<String> {
    vec!["--settings".into(), settings_path(store).display().to_string()]
}

/// What the session runs with; a change restarts it.
fn hash_of(md: &str, v: &serde_json::Value, args: &[String]) -> String {
    let mut h = Sha256::new();
    h.update(md.as_bytes());
    h.update(serde_json::to_vec_pretty(v).expect("serializable"));
    h.update(args.join("\0").as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// A long-lived Claude session Docket owns (not tied to an item): where it runs and where its
/// files go. Shared by the Settings session and the orchestrator.
pub struct Fixed {
    pub agent: String,
    pub label: String,
    pub cwd: PathBuf,
    /// Instructions written before starting: a `CLAUDE.md`, or a prompt file named in `args`.
    pub claude_md: Option<(PathBuf, String)>,
    pub settings: PathBuf,
    pub hash: PathBuf,
    pub args: Vec<String>,
}

/// Start `f`'s session, or reuse the live one if it runs with what this build would write.
pub fn open_fixed(herdr: &dyn Herdr, f: &Fixed, v: &serde_json::Value) -> Result<String, String> {
    let md = f.claude_md.as_ref().map(|(_, m)| m.as_str()).unwrap_or("");
    let hash = hash_of(md, v, &f.args);
    herdr.ensure_server()?;
    let current = std::fs::read_to_string(&f.hash).unwrap_or_default();
    if herdr.agent_alive(&f.agent) && current.trim() == hash {
        return Ok(f.agent.clone());
    }
    let io = |e: std::io::Error| e.to_string();
    if let Some((path, md)) = &f.claude_md {
        write_atomic(path, md.as_bytes()).map_err(io)?;
    }
    write_atomic(&f.settings, &serde_json::to_vec_pretty(v).expect("serializable")).map_err(io)?;
    herdr.close_agent(&f.agent)?;
    herdr.close_workspaces_labeled(&f.label)?;
    let pane = herdr.create_workspace(&f.cwd, &f.label, &[("DOCKET_SESSION".into(), f.label.clone())])?;
    herdr.start_agent(&f.agent, &pane, &f.args, &[])?;
    // Record the hash only once the session runs with it, so a failed start is retried.
    write_atomic(&f.hash, hash.as_bytes()).map_err(io)?;
    Ok(f.agent.clone())
}

/// Start the session, or reuse the live one if it runs with what this build would write.
pub fn open(store: &Store, herdr: &dyn Herdr) -> Result<String, String> {
    crate::app::install_bundled(store).map_err(|e| e.to_string())?;
    let (md, v) = files(store);
    let f = Fixed {
        agent: AGENT.into(),
        label: LABEL.into(),
        cwd: work_dir(store),
        claude_md: Some((work_dir(store).join("CLAUDE.md"), md)),
        settings: settings_path(store),
        hash: hash_path(store),
        args: claude_args(store),
    };
    open_fixed(herdr, &f, &v)
}

static OPEN: Mutex<()> = Mutex::new(());

/// [`open`], one at a time, so a double mount or quick tab flipping starts one session.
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

    fn starts(h: &FakeHerdr) -> usize {
        h.calls.lock().unwrap().iter().filter(|c| c.starts_with("start ")).count()
    }

    #[test]
    fn settings_scope_the_session_to_plugin_folders() {
        let (_t, store, _) = setup();
        let (md, v) = files(&store);
        let root = store.root.display().to_string();
        let p = &v["permissions"];
        assert_eq!(p["defaultMode"], "acceptEdits");
        assert_eq!(p["ask"], json!(["Bash(gh api:*)"]));
        let denied: Vec<String> = serde_json::from_value(p["deny"].clone()).unwrap();
        for r in ["Bash(git push:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)"] {
            assert!(denied.contains(&r.to_string()), "{r}");
        }
        assert_eq!(
            p["additionalDirectories"],
            json!([store.source_plugins_dir(), store.workspace_plugins_dir()])
        );
        let deny: Vec<String> = serde_json::from_value(p["deny"].clone()).unwrap();
        for want in [
            format!("Read(/{root}/items/**)"),
            format!("Edit(/{root}/dockets/**)"),
            format!("Edit(/{root}/.internal/enabled-plugins.json)"),
            format!("Edit(/{root}/.internal/enabled-source-plugins.json)"),
            format!("Read(/{root}/.internal/bin/**)"),
            format!("Edit(/{root}/.internal/sessions/settings.json)"),
            format!("Edit(/{root}/.internal/sessions/settings/.claude/**)"),
        ] {
            assert!(deny.contains(&want), "missing {want}");
        }
        assert!(!deny.iter().any(|r| r.starts_with("Write(")), "Write rules never match: {deny:?}");
        assert!(md.contains("source-plugins/README.md") && md.contains("workspace-plugins/README.md"));
        assert!(md.contains("review"));
    }

    #[test]
    fn first_open_writes_files_and_starts_agent() {
        let (_t, store, h) = setup();
        assert_eq!(open(&store, &h).unwrap(), AGENT);
        assert!(work_dir(&store).join("CLAUDE.md").exists());
        assert!(settings_path(&store).exists() && hash_path(&store).exists());
        let calls = h.calls.lock().unwrap().clone();
        assert!(calls.contains(&"close settings".to_string()));
        assert!(calls.iter().any(|c| c.starts_with(&format!("create settings {}", work_dir(&store).display()))));
        let start = calls.iter().find(|c| c.starts_with("start ")).unwrap();
        assert!(start.contains("dk-settings"));
        assert!(start.contains(&format!("--settings {}", settings_path(&store).display())));
        assert!(!start.contains("--remote-control"), "settings session must be local only: {start}");
    }

    #[test]
    fn unchanged_settings_reattach() {
        let (_t, store, h) = setup();
        open(&store, &h).unwrap();
        let n = h.calls.lock().unwrap().len();
        open(&store, &h).unwrap();
        assert_eq!(h.calls.lock().unwrap().len(), n);
    }

    #[test]
    fn changed_settings_restart_the_session() {
        let (_t, store, h) = setup();
        open(&store, &h).unwrap();
        std::fs::write(hash_path(&store), "stale").unwrap();
        open(&store, &h).unwrap();
        assert_eq!(starts(&h), 2);
        assert_eq!(h.calls.lock().unwrap().iter().filter(|c| *c == "close settings").count(), 2);
    }

    #[test]
    fn dead_agent_is_started_again() {
        let (_t, store, h) = setup();
        open(&store, &h).unwrap();
        h.agents.lock().unwrap().clear();
        open(&store, &h).unwrap();
        assert_eq!(starts(&h), 2);
    }

    #[test]
    fn concurrent_opens_start_once() {
        let (_t, store, h) = setup();
        std::thread::scope(|s| {
            for _ in 0..4 {
                s.spawn(|| open_locked(&store, &h).unwrap());
            }
        });
        assert_eq!(starts(&h), 1);
    }

    #[test]
    fn add_source_agent_is_left_alone() {
        let (_t, store, h) = setup();
        h.agents.lock().unwrap().push("dk-add-source".into());
        open(&store, &h).unwrap();
        assert!(!h.calls.lock().unwrap().iter().any(|c| c == "close add-source"));
    }
}
