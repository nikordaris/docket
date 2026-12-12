//! The Docket Claude session: the home context, for managing the docket itself (items, sources and
//! workspaces). It runs in the Docket folder.
//!
//! Its instructions go in `sessions/docket.md`, passed with `--append-system-prompt-file`, not in a
//! `CLAUDE.md`: a `CLAUDE.md` in the Docket folder would also load into every item session, since
//! their folders sit beneath it. (Not inline: Herdr types the command into a shell, so the
//! multi-line text can't be an argument.) Its Claude
//! settings live in `sessions/docket.json`, which it may not edit, so it can't loosen its own rules.
//!
//! It changes items, sources and workspaces through Docket's MCP tools (`mcp.rs`, configured in
//! `sessions/docket.mcp.json`), which check each change and take the app's locks. Their JSON files
//! are read-only to it.
use crate::hooks;
use crate::mcp;
use crate::session::Herdr;
use crate::settings_session::{Fixed, open_fixed, rule_path, sessions_dir};
use crate::store::Store;
use serde_json::json;
use std::path::PathBuf;
use std::sync::Mutex;

pub const AGENT: &str = "dk-docket";
const LABEL: &str = "docket";

fn settings_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("docket.json")
}
fn hash_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("docket.hash")
}
fn prompt_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("docket.md")
}
fn mcp_path(store: &Store) -> PathBuf {
    sessions_dir(store).join("docket.mcp.json")
}

/// The session's instructions and Claude settings. Pure.
pub fn files(store: &Store) -> (String, serde_json::Value) {
    let root = &store.root;
    let prompt = format!(
        "# Docket session\n\n\
         You run inside Docket, a work queue app, and help the user manage the docket itself: its work items, \
         sources and workspaces. Your working folder `{root}` holds all of Docket's state as files, and the app \
         reloads when they change.\n\n\
         ## Layout\n\n\
         - `items/<slug>/item.json`: one queue item. Fields: `slug`, `source`, `id`, `title`, `updatedAt`, \
         `tags` (from the source), `userTags` (the user's; they win over `tags`), `payload`, `state` \
         (`open`, `closed_at_source` or `done`), `session`, `workspace` (the workspace whose docket the item \
         is in: `name`, `cwd`, `dirs`). Next to it: `doc.md`, the item's document.\n\
         - `workspaces/<name>/workspace.json`: a workspace, with its own docket. Fields: `name`, `plugins` \
         (instances, each with `name`, `plugin`, `config`, `status`, `error`). Docket rewrites it while plugins \
         are set up.\n\
         - `workspaces/<name>/sources.json`: what fills that workspace's docket, `{{\"sources\": [...]}}`, each \
         with `name`, `plugin` (a folder in `source-plugins/`), `config` (string to string, keys from the \
         plugin's `plugin.json`), `paused`. A source's items go in its workspace's docket. Item data folders are \
         under `workspaces/<name>/items/<slug>/` (with `notes/*.md`).\n\
         - `source-plugins/` and `workspace-plugins/`: plugin code. Each has a `README.md` describing its contract.\n\n\
         ## Changing the docket\n\n\
         Read the files freely, but make every change to items, sources and workspaces with the `docket` MCP tools \
         (`list_items`, `tag_item`, `set_item_state`, `create_source`, `update_source`, `set_source_paused`, \
         `delete_source`, `create_workspace`, `add_workspace_plugin`, and the `list_*` tools). They check the change, \
         don't collide with sync or other sessions, and the app shows the result right away. The JSON files are \
         read-only to you. If a tool says Docket isn't running, tell the user; don't edit the files instead.\n\n\
         - Items: you can change user tags and mark items done or open; sync and sessions own the rest. \
         Edit `doc.md` as a file.\n\
         - Sources: each belongs to a workspace and fills its docket, so the source tools take `workspace` and \
         `name`; names are unique within a workspace. Two workspaces may have sources that list the same item; \
         each docket keeps its own copy. A source only syncs if its plugin is enabled; `list_plugins` shows each \
         plugin's config keys.\n\
         - Workspaces: `add_workspace_plugin` runs the plugin's setup (a clone, for example) in the background; \
         check `list_workspaces` for `ready` or `error`.\n\n\
         Plugin code, enabling plugins, Docket's session settings and the item folders' Claude settings are not \
         yours to change. For new or changed plugins, point the user to Settings in Docket.\n\n\
         To work on an item's code, the user opens the item in Docket, which starts a Claude session just for it.\n",
        root = root.display(),
    );
    let mut deny = Vec::new();
    let edit = |deny: &mut Vec<String>, p: String| deny.push(format!("Edit({p})"));
    for rel in ["source-plugins", "workspace-plugins", "bin", "sessions", "legacy", "run", ".claude"] {
        edit(&mut deny, format!("{}/**", rule_path(&root.join(rel))));
    }
    for f in ["enabled-plugins.json", "enabled-source-plugins.json", "enabled.json", "add-source-settings.json", "CLAUDE.md"] {
        edit(&mut deny, rule_path(&root.join(f)));
    }
    let items = rule_path(&root.join("items"));
    // item.json changes through the MCP tools; the rest belongs to sync and sessions.
    for f in ["item.json", "settings.json", "context.json", "mcp.json", ".claude/**"] {
        edit(&mut deny, format!("{items}/*/{f}"));
    }
    // Sources and workspaces change through the MCP tools. That covers workspace.json, sources.json,
    // plugin instance folders (clones, worktrees) and item data folders in workspaces.
    edit(&mut deny, format!("{}/**", rule_path(&store.workspaces_dir())));
    let mut ask: Vec<String> = hooks::ASK.iter().map(|s| s.to_string()).collect();
    ask.extend(mcp::ask_rules());
    let v = json!({
        "permissions": {
            "defaultMode": "acceptEdits",
            "allow": mcp::allow_rules(),
            "ask": ask,
            "deny": deny,
        }
    });
    (prompt, v)
}

fn fixed(store: &Store, prompt: String) -> Fixed {
    Fixed {
        agent: AGENT,
        label: LABEL,
        cwd: store.root.clone(),
        claude_md: Some((prompt_path(store), prompt)),
        settings: settings_path(store),
        hash: hash_path(store),
        // Local only, like Settings: this session can change what Docket syncs.
        // --mcp-config takes several values, so a flag must follow it.
        args: vec![
            "--mcp-config".into(),
            mcp_path(store).display().to_string(),
            "--settings".into(),
            settings_path(store).display().to_string(),
            "--append-system-prompt-file".into(),
            prompt_path(store).display().to_string(),
        ],
    }
}

/// Start the session, or reuse the live one if it runs with what this build would write.
pub fn open(store: &Store, herdr: &dyn Herdr) -> Result<String, String> {
    let (prompt, v) = files(store);
    mcp::write_config(store, &mcp_path(store), &mcp::Caller::Docket).map_err(|e| e.to_string())?;
    open_fixed(herdr, &fixed(store, prompt), &v)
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
    fn rules_keep_it_off_plugins_and_session_settings() {
        let (_t, store, _) = setup();
        let (prompt, v) = files(&store);
        let root = store.root.display().to_string();
        let deny: Vec<String> = serde_json::from_value(v["permissions"]["deny"].clone()).unwrap();
        for want in [
            format!("Edit(/{root}/source-plugins/**)"),
            format!("Edit(/{root}/workspace-plugins/**)"),
            format!("Edit(/{root}/sessions/**)"),
            format!("Edit(/{root}/enabled-plugins.json)"),
            format!("Edit(/{root}/enabled-source-plugins.json)"),
            format!("Edit(/{root}/items/*/settings.json)"),
            format!("Edit(/{root}/items/*/item.json)"),
            format!("Edit(/{root}/workspaces/**)"),
        ] {
            assert!(deny.contains(&want), "missing {want}");
        }
        assert!(!deny.iter().any(|r| r.ends_with("doc.md")), "doc.md stays editable");
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert!(v["permissions"]["ask"].as_array().unwrap().contains(&json!("mcp__docket__delete_source")));
        assert!(!deny.iter().any(|r| r.starts_with("Read(")), "it may read the whole docket: {deny:?}");
        assert!(prompt.contains("items/<slug>/item.json") && prompt.contains("workspaces/<name>/sources.json"));
        assert!(prompt.contains("`tag_item`") && prompt.contains("read-only to you"));
    }

    #[test]
    fn runs_in_the_docket_folder_without_a_claude_md() {
        let (_t, store, h) = setup();
        assert_eq!(open(&store, &h).unwrap(), AGENT);
        assert!(!store.root.join("CLAUDE.md").exists(), "a CLAUDE.md here would load into item sessions");
        assert!(settings_path(&store).exists() && hash_path(&store).exists());
        let calls = h.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c.starts_with(&format!("create docket {}", store.root.display()))));
        let start = calls.iter().find(|c| c.starts_with("start ")).unwrap();
        assert!(start.contains("dk-docket"));
        assert!(start.contains(&format!("--append-system-prompt-file {}", prompt_path(&store).display())));
        assert!(!start.contains('\n'), "Herdr types the command into a shell: {start}");
        assert!(std::fs::read_to_string(prompt_path(&store)).unwrap().contains("item.json"));
        assert!(!start.contains("--remote-control"));
        assert!(start.contains(&format!("--mcp-config {} --settings", mcp_path(&store).display())), "{start}");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(mcp_path(&store)).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "docket");
    }

    #[test]
    fn unchanged_session_reattaches() {
        let (_t, store, h) = setup();
        open(&store, &h).unwrap();
        let n = h.calls.lock().unwrap().len();
        open(&store, &h).unwrap();
        assert_eq!(h.calls.lock().unwrap().len(), n);
    }
}
