//! Dockets: a queue of work items in a workspace, filled by one source plugin.
//!
//! A docket is `dockets/<name>/`, `name` being an id made from what the user calls it (`names.rs`), unique
//! in the whole app; what they call it only has to be unique in its workspace. Docket keeps `docket.json`
//! there (its workspace, plugin and settings) and each item's data folder, `items/<slug>/` (a copy of the
//! item kept in step with its source, plus notes), made when the item is synced. An item gets its worktree
//! only when it's opened ([`attach`]), never on sync.
//!
//! A docket stays in the workspace it was made in, and keeps its plugin. To change either, make another.
//!
//! Two dockets can list the same issue or PR (one fixes it, another tracks it). Each keeps its own copy of
//! the item, with its own session. Deleting a docket deletes its items and their notes, and is refused while
//! any of them has a session.
use crate::names;
use crate::plugin;
use crate::source::{self, SourceError};
use crate::store::{DocketRecord, ItemRecord, Store, WorkspaceRecord, write_atomic};
use crate::tools::Tools;
use crate::workspace;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, thiserror::Error)]
pub enum DocketError {
    #[error("plugin manifest: {0}")]
    Manifest(String),
    #[error("invalid name `{0}` (lowercase letters, digits and dashes, up to 32)")]
    BadName(String),
    #[error("`{0}` already exists")]
    Exists(String),
    #[error("no docket `{0}`")]
    NoDocket(String),
    #[error("{0}")]
    Busy(String),
    #[error("no workspace `{0}`")]
    NoWorkspace(String),
    #[error("workspace {0}: {1}")]
    Folder(String, String),
    #[error("plugin `{0}` is not enabled (new or changed since it was enabled); review it in Settings")]
    Disabled(String),
    #[error("{0}")]
    Config(String),
    #[error(transparent)]
    Run(#[from] SourceError),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

pub use crate::plugin::valid_id as valid_name;

/// Held while dockets change, and while a workspace goes, so none is made in one that's being removed.
pub(crate) fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Make a docket called `title` in `workspace`, filled by `plugin` with `config`, its id made from the
/// title. Checks that the workspace exists and has no docket called that, that the plugin is enabled, and
/// the settings.
pub fn create(store: &Store, workspace: &str, title: &str, plugin: &str, config: &BTreeMap<String, String>) -> Result<DocketRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let _g = lock();
    workspace::read(store, workspace)?;
    let config = check_config(store, plugin, config)?;
    if !store.is_enabled(plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    check_title(store, workspace, &title, None)?;
    let name = names::id_for(&title, "docket", |id| store.docket_dir(id).exists());
    let rec = DocketRecord {
        title: names::title_for(&title, &name),
        name,
        workspace: workspace.into(),
        plugin: plugin.into(),
        config,
        paused: false,
    };
    store.write_docket(&rec)?;
    Ok(rec)
}

/// Settings for `plugin`, checked and filled in.
fn check_config(store: &Store, plugin: &str, config: &BTreeMap<String, String>) -> Result<BTreeMap<String, String>, DocketError> {
    let m = source::load_manifest(&store.source_plugin_dir(plugin)).map_err(|e| DocketError::Manifest(e.to_string()))?;
    plugin::normalize_config(&m, config).map_err(DocketError::Config)
}

/// Read-modify-write one docket under a lock. A failed change writes nothing.
fn change(store: &Store, name: &str, f: impl FnOnce(&mut DocketRecord) -> Result<(), DocketError>) -> Result<DocketRecord, DocketError> {
    let _g = lock();
    let mut rec = store.read_docket(name)?.ok_or_else(|| DocketError::NoDocket(name.into()))?;
    f(&mut rec)?;
    store.write_docket(&rec)?;
    Ok(rec)
}

/// Call a docket something else, and change some of its settings: keys not named keep their values, and
/// the whole result is checked against the plugin. Its id and folder stay, so its items and sessions do too.
pub fn update(store: &Store, name: &str, title: Option<&str>, set: &BTreeMap<String, String>) -> Result<DocketRecord, DocketError> {
    let title = title.map(names::clean).transpose().map_err(DocketError::Config)?;
    change(store, name, |r| {
        if let Some(t) = title {
            check_title(store, &r.workspace, &t, Some(name))?;
            r.title = names::title_for(&t, name);
        }
        if !set.is_empty() {
            let mut config = r.config.clone();
            config.extend(set.clone());
            r.config = check_config(store, &r.plugin, &config)?;
        }
        Ok(())
    })
}

/// Pause or resume syncing a docket.
pub fn set_paused(store: &Store, name: &str, paused: bool) -> Result<DocketRecord, DocketError> {
    change(store, name, |r| {
        r.paused = paused;
        Ok(())
    })
}

/// The dockets in `workspace`.
pub fn in_workspace(store: &Store, workspace: &str) -> std::io::Result<Vec<DocketRecord>> {
    Ok(store.list_dockets()?.into_iter().filter(|d| d.workspace == workspace).collect())
}

/// No docket in `workspace` but `own` may be called `title`.
fn check_title(store: &Store, workspace: &str, title: &str, own: Option<&str>) -> Result<(), DocketError> {
    let clash = in_workspace(store, workspace)?.iter().any(|d| own != Some(d.name.as_str()) && names::same(d.label(), title));
    if clash { Err(DocketError::Exists(format!("docket {title}"))) } else { Ok(()) }
}

/// Delete a docket: the items in it, with their notes, and its folder. Directories its items still have in
/// a workspace are released first. Refused while any of its items has a Claude session; end those first.
pub fn delete(store: &Store, tools: &Tools, ws: &str) -> Result<(), DocketError> {
    let _g = lock();
    store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    let items: Vec<ItemRecord> =
        store.list_items()?.into_iter().filter(|i| i.docket.as_ref().is_some_and(|b| b.name == ws)).collect();
    let live: Vec<&str> = items.iter().filter(|i| i.session.is_some()).map(|i| i.title.as_str()).collect();
    if !live.is_empty() {
        return Err(DocketError::Busy(format!(
            "end the Claude sessions of these items first: {}",
            live.join(", ")
        )));
    }
    for i in items.iter().filter(|i| i.docket.as_ref().is_some_and(|b| !b.dirs.is_empty())) {
        let _ = workspace::release(tools, store, i);
    }
    fs::remove_dir_all(store.docket_dir(ws))?;
    for i in items {
        let _ = fs::remove_dir_all(store.item_dir(&i.slug));
    }
    Ok(())
}

/// Copy the item's record and document into its data folder in the docket. The first time, also
/// copy any notes from Docket's own item folder. Other files there (notes, downloads) are left alone.
pub fn mirror(store: &Store, ws: &str, item: &ItemRecord) -> std::io::Result<PathBuf> {
    let dir = store.docket_item_dir(ws, &item.slug);
    let first = !dir.exists();
    fs::create_dir_all(dir.join("notes"))?;
    write_atomic(&dir.join("item.json"), &serde_json::to_vec_pretty(item).expect("serializable"))?;
    let src = store.item_dir(&item.slug);
    if let Ok(doc) = fs::read(src.join(crate::store::SOURCE_COPY)) {
        write_atomic(&dir.join(crate::store::SOURCE_COPY), &doc)?;
    }
    if first {
        for e in fs::read_dir(src.join("notes")).into_iter().flatten().flatten() {
            let to = dir.join("notes").join(e.file_name());
            if e.path().is_file() && !to.exists() {
                fs::copy(e.path(), to)?;
            }
        }
    }
    Ok(dir)
}

/// What an item's workspace gave it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Prepared {
    /// The workspace's name.
    pub plugin: String,
    pub dirs: Vec<PathBuf>,
    #[serde(default)]
    pub context: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Attached {
    /// The item's data folder; Claude starts here.
    pub cwd: PathBuf,
    /// The workspace it's worked in.
    pub workspace: WorkspaceRecord,
    pub prepared: Vec<Prepared>,
}

impl Attached {
    pub fn dirs(&self) -> Vec<PathBuf> {
        self.prepared.iter().flat_map(|p| p.dirs.clone()).collect()
    }
}

/// Mirror the item into its docket and have its workspace prepare it.
pub fn attach(store: &Store, tools: &Tools, ws: &str, item: &ItemRecord) -> Result<Attached, DocketError> {
    let docket = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    let workspace = workspace::read(store, &docket.workspace)?;
    let cwd = mirror(store, ws, item)?.canonicalize()?;
    let prepared = vec![workspace::prepare(tools, store, &workspace, item)?];
    Ok(Attached { cwd, workspace, prepared })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::store::{DocketBinding, SourceState, Status};

    /// A git repo of the user's, `name`, beside Docket's folder (which a test puts in its temp folder).
    pub fn folder(store: &Store, name: &str) -> PathBuf {
        assert!(store.root.ends_with("docket"), "leaves the repo behind: {}", store.root.display());
        let dir = store.root.with_file_name(name);
        crate::worktree::tests::repo_at(&dir);
        dir.canonicalize().unwrap()
    }

    /// Docket `name` in workspace `code`, on record only: neither the plugin nor the workspace need exist.
    pub fn plain(store: &Store, name: &str) {
        let config = [("repo".to_string(), "o/n".to_string())].into();
        store
            .write_docket(&DocketRecord { name: name.into(), title: None, workspace: "code".into(), plugin: "fake".into(), config, paused: false })
            .unwrap();
    }

    /// Docket `name` in a workspace `code`, which is a git repo.
    pub fn ready_docket(store: &Store, name: &str) {
        store.init().unwrap();
        workspace::create(store, "code", &folder(store, "code")).unwrap();
        plain(store, name);
    }

    /// Where item `slug`'s worktree is in workspace `code` while it's open.
    pub fn worktree(store: &Store, slug: &str) -> PathBuf {
        store.root.canonicalize().unwrap().join("workspaces/code/worktrees").join(slug)
    }

    /// An item's place in docket `ws` once it's synced.
    pub fn binding(store: &Store, ws: &str, slug: &str) -> DocketBinding {
        DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![] }
    }

    pub fn sample_item(slug: &str) -> ItemRecord {
        ItemRecord {
            slug: slug.into(),
            source: "manual".into(),
            id: "x".into(),
            title: "Look at this".into(),
            updated_at: "2026-12-10".into(),
            tags: [("repo".to_string(), "o/n".to_string())].into(),
            user_tags: [("pr".to_string(), "7".to_string())].into(),
            payload: serde_json::Value::Null,
            status: Status::Triage,
            source_state: SourceState::Open,
            session: None,
            docket: None,
        }
    }

    const SLUG: &str = "manual-0123456789ab";

    #[test]
    fn a_docket_is_made_in_a_workspace_from_an_enabled_plugin() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        crate::sync::tests::fake_docket(&store, "first");
        for w in ["code", "site"] {
            workspace::create(&store, w, &folder(&store, w)).unwrap();
        }
        let none = BTreeMap::new();
        let make = |w: &str, title: &str| create(&store, w, title, "fake", &none);
        assert!(matches!(make("code", " "), Err(DocketError::Config(_))));
        assert!(matches!(make("nope", "x"), Err(DocketError::NoWorkspace(_))));
        assert!(matches!(create(&store, "code", "x", "gone", &none), Err(DocketError::Manifest(_))));
        let d = make("code", "Q1: Bugs/Fixes").unwrap();
        assert_eq!((d.name.as_str(), d.label(), d.workspace.as_str()), ("q1-bugs-fixes", "Q1: Bugs/Fixes", "code"));
        assert_eq!(store.read_docket("q1-bugs-fixes").unwrap(), Some(d));

        // Names are told apart within a workspace, ids in the whole app.
        assert!(matches!(make("code", "q1: bugs/fixes"), Err(DocketError::Exists(_))), "looks the same");
        assert_eq!(make("code", "Q1 bugs fixes").unwrap().name, "q1-bugs-fixes-2");
        let there = make("site", "Q1: Bugs/Fixes").unwrap();
        assert_eq!((there.name.as_str(), there.label()), ("q1-bugs-fixes-3", "Q1: Bugs/Fixes"));
        assert!(matches!(update(&store, "q1-bugs-fixes", Some("Q1 Bugs Fixes"), &none), Err(DocketError::Exists(_))));
        let d = update(&store, "q1-bugs-fixes", Some("Bugs"), &none).unwrap();
        assert_eq!((d.name.as_str(), store.docket_label("q1-bugs-fixes").as_str()), ("q1-bugs-fixes", "Bugs"));
        assert!(matches!(update(&store, "gone", Some("X"), &none), Err(DocketError::NoDocket(_))));

        assert!(set_paused(&store, "q1-bugs-fixes", true).unwrap().paused);
        assert!(!store.read_docket("q1-bugs-fixes-2").unwrap().unwrap().paused);
        store.disable("fake").unwrap();
        assert!(matches!(make("code", "x"), Err(DocketError::Disabled(_))));
        update(&store, "q1-bugs-fixes", Some("Still mine"), &none).unwrap();
    }

    #[test]
    fn attach_mirrors_the_item_and_collects_plugin_dirs() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        ready_docket(&store, "docket");
        let mut item = sample_item(SLUG);
        item.docket = Some(binding(&store, "docket", SLUG));
        store.write_item(&item).unwrap();
        fs::write(store.item_dir(SLUG).join("item.md"), "# v1").unwrap();
        fs::create_dir_all(store.item_dir(SLUG).join("notes")).unwrap();
        fs::write(store.item_dir(SLUG).join("notes/old.md"), "kept").unwrap();

        let a = attach(&store, &Tools::current(), "docket", &item).unwrap();
        let data = store.docket_item_dir("docket", SLUG).canonicalize().unwrap();
        assert_eq!(a.cwd, data);
        assert_eq!(fs::read_to_string(data.join("item.md")).unwrap(), "# v1");
        assert_eq!(fs::read_to_string(data.join("notes/old.md")).unwrap(), "kept");
        let rec: ItemRecord = serde_json::from_slice(&fs::read(data.join("item.json")).unwrap()).unwrap();
        assert_eq!(rec.title, "Look at this");
        assert_eq!(a.dirs(), vec![worktree(&store, SLUG)]);
        assert!(a.prepared[0].context.as_deref().unwrap().starts_with("Git worktree of "));

        // Later mirrors refresh the document but leave notes alone.
        fs::write(store.item_dir(SLUG).join("item.md"), "# v2").unwrap();
        fs::write(data.join("notes/mine.md"), "mine").unwrap();
        fs::write(store.item_dir(SLUG).join("notes/late.md"), "x").unwrap();
        mirror(&store, "docket", &item).unwrap();
        assert_eq!(fs::read_to_string(data.join("item.md")).unwrap(), "# v2");
        assert_eq!(fs::read_to_string(data.join("notes/mine.md")).unwrap(), "mine");
        assert!(!data.join("notes/late.md").exists());
    }

    #[test]
    fn deleting_a_docket_takes_its_items_but_not_live_sessions() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        ready_docket(&store, "docket");
        plain(&store, "other");
        let bind = |slug: &str, ws: &str, session: Option<&str>| {
            let mut i = sample_item(slug);
            i.session = session.map(str::to_string);
            i.docket = Some(binding(&store, ws, slug));
            store.write_item(&i).unwrap();
        };
        bind("a-000000000001", "docket", Some("dk-000000000001"));
        bind("a-000000000002", "docket", None);
        bind("a-000000000003", "other", None);
        let err = delete(&store, &Tools::current(), "docket").unwrap_err();
        assert!(matches!(err, DocketError::Busy(_)) && err.to_string().contains("Look at this"), "{err}");
        assert!(store.docket_dir("docket").exists());
        bind("a-000000000001", "docket", None);
        delete(&store, &Tools::current(), "docket").unwrap();
        assert!(!store.docket_dir("docket").exists());
        let left: Vec<String> = store.list_items().unwrap().into_iter().map(|i| i.slug).collect();
        assert_eq!(left, vec!["a-000000000003"]);
        assert!(matches!(delete(&store, &Tools::current(), "docket"), Err(DocketError::NoDocket(_))));
    }
}
