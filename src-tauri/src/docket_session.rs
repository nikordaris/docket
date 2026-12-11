//! The Docket Claude session: the home context, for managing the docket itself (items, sources and
//! workspaces). It runs in the Docket folder.
//!
//! Its instructions go in `sessions/docket.md`, passed with `--append-system-prompt-file`, not in a
//! `CLAUDE.md`: a `CLAUDE.md` in the Docket folder would also load into every item session, since
//! their folders sit beneath it. (Not inline: Herdr types the command into a shell, so the
//! multi-line text can't be an argument.) Its Claude
//! settings live in `sessions/docket.json`, which it may not edit, so it can't loosen its own rules.
use crate::hooks;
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
         (`open`, `closed_at_source` or `done`), `session`, `workspace`. Next to it: `doc.md`, the item's document.\n\
         - `sources/<name>/source.json`: a source that fills the queue. Fields: `name`, `plugin` (a folder in \
         `source-plugins/`), `config` (string to string, keys from the plugin's `plugin.json`), `paused`.\n\
         - `workspaces/<name>/workspace.json`: a workspace items are worked in. Fields: `name`, `plugins` \
         (instances, each with `name`, `plugin`, `config`, `status`, `error`). Item data folders are under \
         `workspaces/<name>/items/<slug>/` (with `notes/*.md`).\n\
         - `source-plugins/` and `workspace-plugins/`: plugin code. Each has a `README.md` describing its contract.\n\n\
         ## What you may change\n\n\
         - Items: `userTags`, and `state` between `open` and `done`. Leave every other field alone; sync and \
         sessions own them. Edit `item.json` by reading it and writing it back whole, as valid JSON.\n\
         - Sources: make, edit, pause or delete `sources/<name>/source.json`. Names are lowercase letters, digits \
         and `-`. A source only syncs if its plugin is enabled, so check the plugin's `plugin.json` for config keys.\n\
         - Workspaces: make an empty one by writing `workspaces/<name>/workspace.json` as \
         `{{\"name\": \"<name>\", \"plugins\": []}}`. Adding or removing a plugin in a workspace (a clone, for \
         example) has to run the plugin, so ask the user to do that on the workspace's page in Docket.\n\n\
         Plugin code, enabling plugins, Docket's session settings and the item folders' Claude settings are not \
         yours to change. For new or changed plugins, point the user to Settings in Docket.\n\n\
         To work on an item's code, the user opens the item in Docket, which starts a Claude session just for it.\n",
        root = root.display(),
    );
    let mut deny = Vec::new();
    let edit = |deny: &mut Vec<String>, p: String| deny.push(format!("Edit({p})"));
    for rel in ["source-plugins", "workspace-plugins", "bin", "sessions", "legacy", ".claude"] {
        edit(&mut deny, format!("{}/**", rule_path(&root.join(rel))));
    }
    for f in ["enabled-plugins.json", "enabled-source-plugins.json", "enabled.json", "add-source-settings.json", "CLAUDE.md"] {
        edit(&mut deny, rule_path(&root.join(f)));
    }
    let items = rule_path(&root.join("items"));
    for f in ["settings.json", "context.json", ".claude/**"] {
        edit(&mut deny, format!("{items}/*/{f}"));
    }
    // Plugin instance folders (clones, worktrees) and item data folders in workspaces.
    edit(&mut deny, format!("{}/*/*/**", rule_path(&store.workspaces_dir())));
    let v = json!({
        "permissions": {
            "defaultMode": "acceptEdits",
            "ask": hooks::ASK,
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
        args: vec![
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
            format!("Edit(/{root}/workspaces/*/*/**)"),
        ] {
            assert!(deny.contains(&want), "missing {want}");
        }
        assert!(!deny.iter().any(|r| r.starts_with("Read(")), "it may read the whole docket: {deny:?}");
        assert!(prompt.contains("items/<slug>/item.json") && prompt.contains("sources/<name>/source.json"));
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
