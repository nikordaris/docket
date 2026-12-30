//! Dockets: a queue of work items filled by its sources.
//!
//! A docket is `dockets/<name>/`, `name` being an id made from what the user calls it (`names.rs`). Docket keeps `docket.json` there, `sources.json` (the sources that
//! fill it) and each item's data folder, `items/<slug>/` (a copy of the item kept in step with its
//! source, plus notes), made when the item is synced. Each source names the workspace its items are
//! worked in (`workspace.rs`), which sources in other dockets can share. An item gets its worktree
//! only when it's opened ([`attach`]), never on sync.
//!
//! Two dockets can have sources that list the same issue or PR (one fixes it, another tracks it).
//! Each keeps its own copy of the item, with its own session. Deleting a docket deletes its items,
//! sources, folder and sessions, and is refused while any of its items has a session. Workspaces stay.
use crate::names;
use crate::plugin;
use crate::source::{self, SourceError};
use crate::store::{ItemRecord, SourceRecord, Status, Store, DocketRecord, WorkspaceRecord, write_atomic};
use crate::tools::Tools;
use crate::workspace;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

static DOCKETS_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
static SOURCES_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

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
    #[error("docket `{0}` has no source `{1}`")]
    NoSource(String, String),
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

/// Make an empty docket called `title`, its id made from the title.
pub fn create(store: &Store, title: &str) -> Result<DocketRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let _g = DOCKETS_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    check_title(store, &title, None)?;
    let name = names::id_for(&title, "docket", |id| store.docket_dir(id).exists());
    let rec = DocketRecord { title: names::title_for(&title, &name), name };
    store.write_docket(&rec)?;
    Ok(rec)
}

/// Call a docket something else. Its id and folder stay, so its items and sessions do too.
pub fn rename(store: &Store, name: &str, title: &str) -> Result<DocketRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let _g = DOCKETS_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut rec = store.read_docket(name)?.ok_or_else(|| DocketError::NoDocket(name.into()))?;
    check_title(store, &title, Some(name))?;
    rec.title = names::title_for(&title, name);
    store.write_docket(&rec)?;
    Ok(rec)
}

/// No docket but `own` may be called `title`.
fn check_title(store: &Store, title: &str, own: Option<&str>) -> Result<(), DocketError> {
    let clash = store.list_dockets()?.iter().any(|d| own != Some(d.name.as_str()) && names::same(d.label(), title));
    if clash { Err(DocketError::Exists(format!("docket {title}"))) } else { Ok(()) }
}

/// Read-modify-write a docket's `sources.json` under a lock. The docket must exist. The file
/// is only written if `f` changed it, so a failed change writes nothing.
fn update_sources<T>(store: &Store, ws: &str, f: impl FnOnce(&mut Vec<SourceRecord>) -> T) -> Result<T, DocketError> {
    let _g = SOURCES_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    let mut file = store.read_sources(ws)?;
    let before = file.clone();
    let out = f(&mut file.sources);
    if file != before {
        store.write_sources(ws, &file)?;
    }
    Ok(out)
}

/// Add a source called `title` to a docket, its items worked in `workspace`. Its id is made from the
/// title (`names.rs`). Checks that no source there is called that, that the plugin is enabled, the
/// settings, and that the workspace exists.
pub fn add_source(
    store: &Store,
    ws: &str,
    title: &str,
    plugin: &str,
    config: BTreeMap<String, String>,
    workspace: Option<&str>,
) -> Result<SourceRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let m = source::load_manifest(&store.source_plugin_dir(plugin)).map_err(|e| DocketError::Manifest(e.to_string()))?;
    if !store.is_enabled(plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    workspace.map(|w| workspace::read(store, w)).transpose()?;
    update_sources(store, ws, |list| {
        if list.iter().any(|s| names::same(s.label(), &title)) {
            return Err(DocketError::Exists(format!("source {title} in docket {}", store.docket_label(ws))));
        }
        let name = names::id_for(&title, "source", |id| list.iter().any(|s| s.name == id));
        let title = names::title_for(&title, &name);
        let rec = SourceRecord { name, title, plugin: plugin.into(), config, paused: false, workspace: workspace.map(Into::into) };
        list.push(rec.clone());
        Ok(rec)
    })?
}

/// Call a source something else. Its id stays, so its items do too.
pub fn rename_source(store: &Store, ws: &str, name: &str, title: &str) -> Result<SourceRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    update_sources(store, ws, |list| {
        if list.iter().any(|s| s.name != name && names::same(s.label(), &title)) {
            return Err(DocketError::Exists(format!("source {title} in docket {}", store.docket_label(ws))));
        }
        let s = list.iter_mut().find(|s| s.name == name).ok_or_else(|| DocketError::NoSource(ws.into(), name.into()))?;
        s.title = names::title_for(&title, name);
        Ok(s.clone())
    })?
}

/// Pause or resume a docket's source.
pub fn set_source_paused(store: &Store, ws: &str, name: &str, paused: bool) -> Result<SourceRecord, DocketError> {
    let found = update_sources(store, ws, |list| {
        list.iter_mut().find(|s| s.name == name).map(|s| {
            s.paused = paused;
            s.clone()
        })
    })?;
    found.ok_or_else(|| DocketError::NoSource(ws.into(), name.into()))
}

/// Say which workspace a source's items are worked in (`None`: none). An item that's open stays in
/// the one it was opened in until its session ends.
pub fn set_source_workspace(store: &Store, ws: &str, name: &str, workspace: Option<&str>) -> Result<SourceRecord, DocketError> {
    workspace.map(|w| workspace::read(store, w)).transpose()?;
    let found = update_sources(store, ws, |list| {
        list.iter_mut().find(|s| s.name == name).map(|s| {
            s.workspace = workspace.map(Into::into);
            s.clone()
        })
    })?;
    found.ok_or_else(|| DocketError::NoSource(ws.into(), name.into()))
}

/// Change some of a source's settings; keys not named keep their values. The whole result is
/// checked against the plugin, and a bad change writes nothing.
pub fn update_source_config(
    store: &Store,
    ws: &str,
    name: &str,
    set: &BTreeMap<String, String>,
) -> Result<SourceRecord, DocketError> {
    let res = update_sources(store, ws, |list| {
        let s = list.iter_mut().find(|s| s.name == name).ok_or_else(|| DocketError::NoSource(ws.into(), name.into()))?;
        let mut config = s.config.clone();
        config.extend(set.clone());
        let m = source::load_manifest(&store.source_plugin_dir(&s.plugin)).map_err(|e| DocketError::Manifest(e.to_string()))?;
        s.config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
        Ok(s.clone())
    })?;
    res
}

/// What removing a source did to its items.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct RemovedSource {
    /// Still in triage (never accepted, never worked on): deleted with the source.
    pub removed: usize,
    /// Accepted or worked on: kept in the docket, detached from the source.
    pub kept: usize,
}

/// The `source` of an item whose source was removed: no source can have this name (names are
/// lowercase letters, digits and dashes), so sync never touches the item again. Adding a source with
/// the old name back picks it up again (same slug).
pub fn detached_source(name: &str) -> String {
    format!("{name} (removed)")
}

/// Take a source out of a docket. Items still in triage go with it; the rest stay in the docket,
/// detached from the source so nothing syncs them. A triage item that was already opened (a session,
/// or folders its workspaces prepared) is kept too, so nothing is lost.
pub fn remove_source(store: &Store, ws: &str, name: &str) -> Result<RemovedSource, DocketError> {
    let found = update_sources(store, ws, |list| list.iter().position(|s| s.name == name).map(|i| list.remove(i)))?;
    let Some(source) = found else {
        return Err(DocketError::NoSource(ws.into(), name.into()));
    };
    let mut out = RemovedSource::default();
    let mine = store.list_items()?.into_iter().filter(|i| i.source == name && i.docket.as_ref().is_some_and(|b| b.name == ws));
    for item in mine {
        let untouched = item.status == Status::Triage && item.session.is_none() && item.docket.as_ref().is_none_or(|b| b.dirs.is_empty());
        if untouched {
            let _ = fs::remove_dir_all(store.docket_item_dir(ws, &item.slug));
            fs::remove_dir_all(store.item_dir(&item.slug))?;
            out.removed += 1;
        } else {
            let kept = store.update_item(&item.slug, |now| {
                let mut r = now?;
                r.source = detached_source(name);
                // Nothing else says where it's worked now.
                if let Some(b) = r.docket.as_mut().filter(|b| b.workspace.is_none() || b.dirs.is_empty()) {
                    b.workspace = source.workspace.clone();
                }
                Some(r)
            })?;
            if let Some(r) = kept {
                mirror(store, ws, &r)?;
            }
            out.kept += 1;
        }
    }
    Ok(out)
}

/// Delete a docket: the items in it, its sources, and its folder. Directories its items still have in
/// a workspace are released first. Refused while any of its items has a Claude session; end those first.
pub fn delete(store: &Store, tools: &Tools, ws: &str) -> Result<(), DocketError> {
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
    /// The workspace it's worked in, if its source names one.
    pub workspace: Option<WorkspaceRecord>,
    pub prepared: Vec<Prepared>,
}

impl Attached {
    pub fn dirs(&self) -> Vec<PathBuf> {
        self.prepared.iter().flat_map(|p| p.dirs.clone()).collect()
    }
}

/// Mirror the item into its docket and have its workspace prepare it.
pub fn attach(store: &Store, tools: &Tools, ws: &str, item: &ItemRecord) -> Result<Attached, DocketError> {
    store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    let workspace = workspace::of_item(store, item)?;
    let cwd = mirror(store, ws, item)?.canonicalize()?;
    let prepared = match &workspace {
        Some(w) => vec![workspace::prepare(tools, store, w, item)?],
        None => vec![],
    };
    Ok(Attached { cwd, workspace, prepared })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::store::{SourceState, Status};

    /// A git repo of the user's, `name`, beside Docket's folder (which a test puts in its temp folder).
    pub fn folder(store: &Store, name: &str) -> PathBuf {
        assert!(store.root.ends_with("docket"), "leaves the repo behind: {}", store.root.display());
        let dir = store.root.with_file_name(name);
        crate::worktree::tests::repo_at(&dir);
        dir.canonicalize().unwrap()
    }

    /// Docket `ws`, and a workspace `code` for a git repo.
    pub fn ready_docket(store: &Store, ws: &str) {
        store.init().unwrap();
        create(store, ws).unwrap();
        workspace::create(store, "code", &folder(store, "code")).unwrap();
    }

    /// Where item `slug`'s worktree is in workspace `code` while it's open.
    pub fn worktree(store: &Store, slug: &str) -> PathBuf {
        store.root.canonicalize().unwrap().join("workspaces/code/worktrees").join(slug)
    }

    /// An item's place in docket `ws` once it's synced, worked in workspace `code` if there is one.
    pub fn binding(store: &Store, ws: &str, slug: &str) -> crate::store::DocketBinding {
        let workspace = store.read_workspace("code").unwrap().map(|w| w.name);
        crate::store::DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![], workspace }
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
    fn docket_names_are_checked() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        assert!(matches!(create(&store, " "), Err(DocketError::Config(_))));
        let d = create(&store, "Q1: Bugs/Fixes").unwrap();
        assert_eq!((d.name.as_str(), d.label()), ("q1-bugs-fixes", "Q1: Bugs/Fixes"));
        assert_eq!(store.read_docket("q1-bugs-fixes").unwrap(), Some(d));
        assert!(matches!(create(&store, "q1: bugs/fixes"), Err(DocketError::Exists(_))), "looks the same");
        assert_eq!(create(&store, "Q1 bugs fixes").unwrap().name, "q1-bugs-fixes-2");
        assert!(matches!(rename(&store, "q1-bugs-fixes", "Q1 Bugs Fixes"), Err(DocketError::Exists(_))));
        let d = rename(&store, "q1-bugs-fixes", "Bugs").unwrap();
        assert_eq!((d.name.as_str(), store.docket_label("q1-bugs-fixes").as_str()), ("q1-bugs-fixes", "Bugs"));
        assert!(matches!(rename(&store, "gone", "X"), Err(DocketError::NoDocket(_))));
        for n in ["q1-bugs-fixes", "q1-bugs-fixes-2"] {
            delete(&store, &Tools::current(), n).unwrap();
        }
        create(&store, "w").unwrap();
        assert!(matches!(create(&store, "w"), Err(DocketError::Exists(_))));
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
    fn empty_docket_still_gives_the_item_a_folder() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        create(&store, "notes").unwrap();
        let a = attach(&store, &Tools::current(), "notes", &sample_item(SLUG)).unwrap();
        assert!(a.cwd.ends_with(format!("notes/items/{SLUG}")));
        assert!(a.prepared.is_empty());
    }

    #[test]
    fn removing_a_source_drops_its_triage_items_and_detaches_the_rest() {
        use crate::sync::tests::{ctl, fake_source_in, list_json};
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_source_in(&store, "a", "prs");
        fake_source_in(&store, "a", "issues");
        ctl(&store, "list.out", &list_json(&[("1", "t"), ("2", "t"), ("3", "t"), ("4", "t")]));
        crate::sync::sync(&store, "a", "prs").unwrap();
        crate::sync::sync(&store, "a", "issues").unwrap();
        let slug = |id: &str| crate::source::item_slug("a", "prs", id);
        // 1 stays in triage; 2 was accepted; 3 is in triage but has a session; 4 was declined.
        store.update_item(&slug("2"), |r| r.map(|mut r| (r.status = Status::Todo, r).1)).unwrap();
        store.update_item(&slug("3"), |r| r.map(|mut r| (r.session = Some("dk-x".into()), r).1)).unwrap();
        store.update_item(&slug("4"), |r| r.map(|mut r| (r.status = Status::Declined, r).1)).unwrap();

        assert_eq!(remove_source(&store, "a", "prs").unwrap(), RemovedSource { removed: 1, kept: 3 });
        assert!(store.read_item(&slug("1")).unwrap().is_none());
        assert!(!store.docket_item_dir("a", &slug("1")).exists());
        for id in ["2", "3", "4"] {
            let i = store.read_item(&slug(id)).unwrap().unwrap();
            assert_eq!(i.source, "prs (removed)");
            assert_eq!(i.docket.unwrap().name, "a");
            let mirrored: ItemRecord = serde_json::from_slice(&fs::read(store.docket_item_dir("a", &slug(id)).join("item.json")).unwrap()).unwrap();
            assert_eq!(mirrored.source, "prs (removed)");
        }
        // The other source's items are untouched, triage and all.
        let others = store.list_items().unwrap().into_iter().filter(|i| i.source == "issues").count();
        assert_eq!(others, 4);
    }

    #[test]
    fn sources_are_added_paused_and_removed_per_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        crate::sync::tests::fake_source_in(&store, "a", "prs");
        create(&store, "b").unwrap();
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        // Same name in another docket is fine; twice in one is not.
        add_source(&store, "b", "prs", "fake", cfg.clone(), None).unwrap();
        assert!(matches!(add_source(&store, "b", "prs", "fake", cfg.clone(), None), Err(DocketError::Exists(_))));
        let s = add_source(&store, "b", "My PRs (work)", "fake", cfg.clone(), None).unwrap();
        assert_eq!((s.name.as_str(), s.label()), ("my-prs-work", "My PRs (work)"));
        assert!(matches!(add_source(&store, "b", "my prs (WORK)", "fake", cfg.clone(), None), Err(DocketError::Exists(_))));
        assert_eq!(add_source(&store, "b", "My PRs: work", "fake", cfg.clone(), None).unwrap().name, "my-prs-work-2");
        assert!(matches!(rename_source(&store, "b", "my-prs-work", "prs"), Err(DocketError::Exists(_))));
        let r = rename_source(&store, "b", "my-prs-work", "Reviews").unwrap();
        assert_eq!((r.name.as_str(), r.label()), ("my-prs-work", "Reviews"), "only the title changes");
        assert!(matches!(rename_source(&store, "b", "gone", "X"), Err(DocketError::NoSource(..))));
        for n in ["my-prs-work", "my-prs-work-2"] {
            remove_source(&store, "b", n).unwrap();
        }
        assert!(matches!(add_source(&store, "nope", "prs", "fake", cfg.clone(), None), Err(DocketError::NoDocket(_))));
        assert!(matches!(add_source(&store, "b", " ", "fake", cfg.clone(), None), Err(DocketError::Config(_))));
        assert_eq!(store.list_sources().unwrap().iter().map(|(w, s)| format!("{w}/{}", s.name)).collect::<Vec<_>>(), ["a/prs", "b/prs"]);
        set_source_paused(&store, "b", "prs", true).unwrap();
        assert!(store.read_source("b", "prs").unwrap().unwrap().paused);
        assert!(!store.read_source("a", "prs").unwrap().unwrap().paused);
        assert_eq!(remove_source(&store, "b", "prs").unwrap(), RemovedSource::default());
        assert!(matches!(remove_source(&store, "b", "prs"), Err(DocketError::NoSource(..))));
        assert_eq!(store.list_sources().unwrap().len(), 1);
        store.disable("fake").unwrap();
        assert!(matches!(add_source(&store, "b", "x", "fake", cfg, None), Err(DocketError::Disabled(_))));
    }

    #[test]
    fn deleting_a_docket_takes_its_items_but_not_live_sessions() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        ready_docket(&store, "docket");
        create(&store, "other").unwrap();
        let bind = |slug: &str, ws: &str, session: Option<&str>| {
            let mut i = sample_item(slug);
            i.session = session.map(str::to_string);
            i.docket = Some(crate::store::DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![], workspace: None });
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
