//! A docket's Claude session: the context for managing one docket (its items, sources and
//! workspace plugins). It runs in the docket's folder. There is no app-wide session; each docket has
//! its own, and each item its own.
//!
//! Its instructions go in `sessions/dockets/<name>.md`, passed with `--append-system-prompt-file`,
//! not in a `CLAUDE.md`: a `CLAUDE.md` in the docket's folder would also load into its item sessions,
//! since their folders sit beneath it. Its Claude settings live in `sessions/dockets/<name>.json`,
//! which it may not edit, so it can't loosen its own rules.
//!
//! It changes its docket through Docket's MCP tools (`mcp.rs`, configured in
//! `sessions/dockets/<name>.mcp.json`) as caller `docket:<name>`, which only reaches this docket.
//! The tools check each change and take the app's locks. The JSON files are read-only to it.
//!
//! It triages new items and settles ones the source closed with `list_items`, `set_item_status` and
//! `tag_item`.
use crate::mcp;
use crate::session::Herdr;
use crate::settings_session::{Fixed, open_fixed, rule_path, sessions_dir};
use crate::store::Store;
use serde_json::json;
use std::path::PathBuf;
use std::sync::Mutex;

/// The Herdr agent of docket `name`'s session. Item agents are `dk-<hash>`, so these can't clash.
pub fn agent(name: &str) -> String {
    format!("dk-docket-{name}")
}

/// Its Herdr workspace label. Item labels are slugs, which have no `:`.
fn label(name: &str) -> String {
    format!("docket:{name}")
}

fn dir(store: &Store) -> PathBuf {
    sessions_dir(store).join("dockets")
}
fn settings_path(store: &Store, name: &str) -> PathBuf {
    dir(store).join(format!("{name}.json"))
}
fn hash_path(store: &Store, name: &str) -> PathBuf {
    dir(store).join(format!("{name}.hash"))
}
fn prompt_path(store: &Store, name: &str) -> PathBuf {
    dir(store).join(format!("{name}.md"))
}
fn mcp_path(store: &Store, name: &str) -> PathBuf {
    dir(store).join(format!("{name}.mcp.json"))
}

/// Docket `name`'s session instructions and Claude settings. Pure.
pub fn files(store: &Store, name: &str) -> (String, serde_json::Value) {
    let root = &store.root;
    let here = store.docket_dir(name);
    let prompt = format!(
        "# Docket `{name}`\n\n\
         You run inside Docket, a work queue app, and help the user manage one docket, `{name}`: its work items, \
         the sources that fill it, and the workspace plugins items are worked in. Your working folder `{here}` is \
         the docket's folder; the app reloads when its files change. Other dockets are not yours.\n\n\
         ## Layout\n\n\
         - `docket.json`: the docket. Fields: `name`, `plugins` (its workspace plugin instances, each with `name`, \
         `plugin`, `config`, `status`, `error`).\n\
         - `sources.json`: what fills the docket, `{{\"sources\": [...]}}`, each with `name`, `plugin` (a folder in \
         `{root}/source-plugins/`), `config`, `paused`.\n\
         - `items/<slug>/`: each item's folder: `item.json` (a copy of the item: `slug`, `source`, `id`, `title`, \
         `updatedAt`, `tags` from the source, `userTags` (the user's; they win over `tags`), `payload`, `status` \
         (Docket's own: `triage`, `todo`, `in_progress`, `done`, or `declined`, an archive the user can revive \
         from), `sourceState` (`open` or `closed`: what the source says, which never changes `status`), \
         `session`, `docket`), `item.md` (the source's copy of the item) and `notes/*.md`.\n\
         - `items.json`: an index of the docket, newest first, each line with `slug`, `title`, `status`, \
         `sourceState`, `source`, `id`, `updatedAt`, `session`, `dir` (the item's folder) and `tags`. Docket \
         rewrites it on every change; read it, don't edit it.\n\
         - `agents/<name>.md`: the docket's agents. Each has YAML frontmatter saying what it may do (`tools`, \
         `filesystem`, `network`, `secrets`, `outputs`) and a prompt saying what it's for. Each item's session runs \
         `build`; `plan` researches and plans without changing code. `worker.md`: which agents an item's worker may start \
         on its own (`auto`) or only once the user approves (`approve`). The user edits these in the app's file \
         tree; you can't, but can suggest changes.\n\
         - `<instance>/`: each workspace plugin's own folder (a clone and its worktrees, for example).\n\n\
         ## Changing the docket\n\n\
         Read the files freely, but make every change with the `docket` MCP tools (`list_items`, `get_item`, \
         `tag_item`, `set_item_status`, `list_sources`, `create_source`, `update_source`, `set_source_paused`, \
         `delete_source`, `get_docket`, `list_plugins`, `add_workspace_plugin`). They only reach this docket, \
         check the change, don't collide with sync or other sessions, and the app shows the result right away. \
         The JSON files are read-only to you. If a tool says Docket isn't running, tell the user; don't edit the \
         files instead.\n\n\
         - Items: you can change user tags and Docket's status (`set_item_status`); sync and sessions own the \
         rest. New items arrive in `triage`; help the user triage them into `todo` or `declined`. When the \
         source closes an item (`sourceState: closed`), point it out and let the user decide. Opening a session \
         puts an item in `in_progress` by itself.\n\
         - Sources: a source only syncs if its plugin is enabled; `list_plugins` shows each plugin's config keys. \
         Another docket may have a source listing the same item; each docket keeps its own copy.\n\
         - Workspace plugins: `add_workspace_plugin` runs the plugin's setup (a clone, for example) in the \
         background; check `get_docket` for `ready` or `error`.\n\n\
         Plugin code, enabling plugins and Claude settings are not yours to change. For new or changed plugins, \
         point the user to Settings in Docket.\n\n\
         To work on an item, the user opens it in Docket, which starts a Claude session just for it.\n",
        here = here.display(),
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
    let items = rule_path(&root.join("items"));
    // item.json changes through the MCP tools; the rest belongs to sync and sessions.
    for f in ["item.json", "settings.json", "context.json", "mcp.json", ".claude/**"] {
        edit(&mut deny, format!("{items}/*/{f}"));
    }
    // Dockets change through the MCP tools. That covers docket.json, sources.json, workspace plugin
    // folders (clones, worktrees) and item folders, in this docket and every other.
    edit(&mut deny, format!("{}/**", rule_path(&store.dockets_dir())));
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
        }
    });
    (prompt, v)
}

fn fixed(store: &Store, name: &str, prompt: String) -> Fixed {
    Fixed {
        agent: agent(name),
        label: label(name),
        cwd: store.docket_dir(name),
        claude_md: Some((prompt_path(store, name), prompt)),
        settings: settings_path(store, name),
        hash: hash_path(store, name),
        // Local only, like Settings: this session can change what Docket syncs.
        // --mcp-config takes several values, so a flag must follow it.
        args: vec![
            "--mcp-config".into(),
            mcp_path(store, name).display().to_string(),
            "--settings".into(),
            settings_path(store, name).display().to_string(),
            "--append-system-prompt-file".into(),
            prompt_path(store, name).display().to_string(),
        ],
    }
}

/// Start docket `name`'s session, or reuse the live one if it runs with what this build would write.
pub fn open(store: &Store, herdr: &dyn Herdr, name: &str) -> Result<String, String> {
    if !crate::docket::valid_name(name) || store.read_docket(name).map_err(|e| e.to_string())?.is_none() {
        return Err(format!("no docket `{name}`"));
    }
    let (prompt, v) = files(store, name);
    mcp::write_config(store, &mcp_path(store, name), &mcp::Caller::Docket(name.into())).map_err(|e| e.to_string())?;
    open_fixed(herdr, &fixed(store, name, prompt), &v)
}

/// End docket `name`'s session (when the docket is deleted) and remove its files.
pub fn close(store: &Store, herdr: &dyn Herdr, name: &str) -> Result<(), String> {
    herdr.ensure_server()?;
    herdr.close_workspaces_labeled(&label(name))?;
    for p in [settings_path(store, name), hash_path(store, name), prompt_path(store, name), mcp_path(store, name)] {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

static OPEN: Mutex<()> = Mutex::new(());

/// [`open`], one at a time.
pub fn open_locked(store: &Store, herdr: &dyn Herdr, name: &str) -> Result<String, String> {
    let _g = OPEN.lock().unwrap_or_else(|e| e.into_inner());
    open(store, herdr, name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::tests::FakeHerdr;

    fn setup() -> (tempfile::TempDir, Store, FakeHerdr) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        crate::docket::create(&store, "web").unwrap();
        (t, store, FakeHerdr::default())
    }

    #[test]
    fn rules_keep_it_off_plugins_and_session_settings() {
        let (_t, store, _) = setup();
        let (prompt, v) = files(&store, "web");
        let root = store.root.display().to_string();
        let deny: Vec<String> = serde_json::from_value(v["permissions"]["deny"].clone()).unwrap();
        for want in [
            format!("Edit(/{root}/source-plugins/**)"),
            format!("Edit(/{root}/workspace-plugins/**)"),
            format!("Edit(/{root}/.internal/**)"),
            format!("Edit(/{root}/items/*/settings.json)"),
            format!("Edit(/{root}/items/*/item.json)"),
            format!("Edit(/{root}/dockets/**)"),
        ] {
            assert!(deny.contains(&want), "missing {want}");
        }
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert!(v["permissions"]["ask"].as_array().unwrap().contains(&json!("mcp__docket__delete_source")));
        // It produces no outputs: no pushing, merging or publishing.
        for r in ["Bash(git push:*)", "Bash(gh pr merge:*)", "Bash(gh stack merge:*)", "Bash(npm publish:*)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(v["permissions"]["ask"].as_array().unwrap().contains(&json!("Bash(gh api:*)")));
        assert!(!deny.iter().any(|r| r.starts_with("Read(")), "it may read the whole docket: {deny:?}");
        assert!(prompt.contains("docket, `web`") && prompt.contains("sources.json") && prompt.contains("items/<slug>/"));
        assert!(prompt.contains("`tag_item`") && prompt.contains("read-only to you") && prompt.contains("Other dockets are not yours"));
        assert!(prompt.contains("items.json") && prompt.contains("`set_item_status`"), "{prompt}");
    }

    #[test]
    fn each_docket_has_its_own_session_in_its_folder() {
        let (_t, store, h) = setup();
        crate::docket::create(&store, "ops").unwrap();
        assert_eq!(open(&store, &h, "web").unwrap(), "dk-docket-web");
        assert_eq!(open(&store, &h, "ops").unwrap(), "dk-docket-ops");
        assert!(!store.docket_dir("web").join("CLAUDE.md").exists(), "a CLAUDE.md here would load into item sessions");
        assert!(settings_path(&store, "web").exists() && hash_path(&store, "web").exists());
        let calls = h.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c.starts_with(&format!("create docket:web {}", store.docket_dir("web").display()))), "{calls:?}");
        let start = calls.iter().find(|c| c.starts_with("start dk-docket-web")).unwrap();
        assert!(start.contains(&format!("--append-system-prompt-file {}", prompt_path(&store, "web").display())));
        assert!(!start.contains("--remote-control"));
        assert!(start.contains(&format!("--mcp-config {} --settings", mcp_path(&store, "web").display())), "{start}");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(mcp_path(&store, "web")).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "docket:web", "scoped to its docket");
        assert!(open(&store, &h, "nope").unwrap_err().contains("no docket"));
        assert!(open(&store, &h, "../x").is_err());
    }

    #[test]
    fn unchanged_session_reattaches() {
        let (_t, store, h) = setup();
        open(&store, &h, "web").unwrap();
        let n = h.calls.lock().unwrap().len();
        open(&store, &h, "web").unwrap();
        assert_eq!(h.calls.lock().unwrap().len(), n);
    }

    #[test]
    fn closing_ends_the_session_and_removes_its_files() {
        let (_t, store, h) = setup();
        open(&store, &h, "web").unwrap();
        close(&store, &h, "web").unwrap();
        assert!(h.calls.lock().unwrap().iter().any(|c| c == "close docket:web"));
        assert!(!settings_path(&store, "web").exists() && !mcp_path(&store, "web").exists());
    }
}
