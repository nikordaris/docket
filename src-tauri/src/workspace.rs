//! Workspaces: project folders that you add workspace plugins to.
//!
//! A workspace is `workspaces/<ws>/`. Docket keeps `workspace.json` there (its plugin instances),
//! `sources.json` (the sources that fill its docket) and each docket item's data folder, `items/<slug>/` (a copy of the
//! item kept in step with its source, plus notes), made when the item is synced. Each plugin instance
//! added to the workspace owns `workspaces/<ws>/<instance>/`: `add` sets it up once (e.g. clones a
//! repo) and `prepare` gives one item directories to work in (e.g. a git worktree). `prepare` only runs
//! when an item is opened, never on sync.
use crate::plugin;
use crate::source::{self, Limits, Program, SourceError};
use crate::store::{ItemRecord, PluginInstance, PluginKind, SourceRecord, Store, WorkspaceRecord, WorkspaceStatus, write_atomic};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const ADD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
pub const PREPARE_TIMEOUT: Duration = Duration::from_secs(5 * 60);

/// Folder names in a workspace that Docket keeps for itself.
const RESERVED: &[&str] = &["items"];

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
static SOURCES_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, thiserror::Error)]
pub enum WorkspaceError {
    #[error("plugin manifest: {0}")]
    Manifest(String),
    #[error("invalid name `{0}` (lowercase letters, digits and dashes, up to 32)")]
    BadName(String),
    #[error("`{0}` already exists")]
    Exists(String),
    #[error("no workspace `{0}`")]
    NoWorkspace(String),
    #[error("workspace `{0}` has no source `{1}`")]
    NoSource(String, String),
    #[error("{0}")]
    Busy(String),
    #[error("workspace `{0}` has no plugin `{1}`")]
    NoInstance(String, String),
    #[error("plugin `{0}` in this workspace is not ready (still being added, or adding it failed)")]
    NotReady(String),
    #[error("workspace plugin `{0}` is not enabled (new or changed since it was enabled); review it in Settings")]
    Disabled(String),
    #[error("{0}")]
    Config(String),
    #[error("plugin `{0}` printed a bad directory: {1}")]
    BadDir(String, String),
    #[error(transparent)]
    Run(#[from] SourceError),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

pub use crate::plugin::valid_id as valid_name;

pub fn load_manifest(dir: &Path) -> Result<plugin::Manifest, WorkspaceError> {
    plugin::load_manifest(dir).map_err(WorkspaceError::Manifest)
}

/// Read-modify-write one workspace record under a lock, so instances being added at the same time
/// don't lose each other's status.
fn update(store: &Store, ws: &str, f: impl FnOnce(&mut WorkspaceRecord)) -> Result<WorkspaceRecord, WorkspaceError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut rec = store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    f(&mut rec);
    store.write_workspace(&rec)?;
    Ok(rec)
}

fn instance(rec: &WorkspaceRecord, name: &str) -> Result<PluginInstance, WorkspaceError> {
    rec.plugins
        .iter()
        .find(|p| p.name == name)
        .cloned()
        .ok_or_else(|| WorkspaceError::NoInstance(rec.name.clone(), name.into()))
}

/// The plugin's program, set up to run in its instance folder.
fn program(store: &Store, ws: &str, inst: &PluginInstance) -> Result<Program, WorkspaceError> {
    let dir = store.workspace_plugin_dir(&inst.plugin);
    let m = load_manifest(&dir)?;
    if !store.is_enabled_of(PluginKind::Workspace, &inst.plugin)? {
        return Err(WorkspaceError::Disabled(inst.plugin.clone()));
    }
    let root = store.workspace_dir(ws);
    let own = root.join(&inst.name);
    fs::create_dir_all(&own)?;
    Ok(Program {
        exec: dir.join(&m.exec),
        cwd: own.clone(),
        env: m.env,
        extra_env: vec![
            ("DOCKET_DIR".into(), own.display().to_string()),
            ("DOCKET_WORKSPACE".into(), root.display().to_string()),
        ],
    })
}

fn limits(timeout: Duration) -> Limits {
    Limits { timeout, ..Limits::default() }
}

/// Make an empty workspace.
pub fn create(store: &Store, name: &str) -> Result<WorkspaceRecord, WorkspaceError> {
    if !valid_name(name) {
        return Err(WorkspaceError::BadName(name.into()));
    }
    if store.workspace_dir(name).exists() {
        return Err(WorkspaceError::Exists(format!("workspace {name}")));
    }
    let rec = WorkspaceRecord { name: name.into(), plugins: vec![] };
    store.write_workspace(&rec)?;
    Ok(rec)
}

/// Check the request and record the instance as `creating`. Fast; call [`add`] next.
pub fn begin_add(
    store: &Store,
    ws: &str,
    name: &str,
    plugin: &str,
    config: BTreeMap<String, String>,
) -> Result<PluginInstance, WorkspaceError> {
    if !valid_name(name) || RESERVED.contains(&name) {
        return Err(WorkspaceError::BadName(name.into()));
    }
    let m = load_manifest(&store.workspace_plugin_dir(plugin))?;
    if !store.is_enabled_of(PluginKind::Workspace, plugin)? {
        return Err(WorkspaceError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(WorkspaceError::Config)?;
    let inst = PluginInstance { name: name.into(), plugin: plugin.into(), config, status: WorkspaceStatus::Creating, error: None };
    let mut taken = false;
    update(store, ws, |rec| {
        taken = rec.plugins.iter().any(|p| p.name == name) || store.workspace_dir(ws).join(name).exists();
        if !taken {
            rec.plugins.push(inst.clone());
        }
    })?;
    if taken {
        return Err(WorkspaceError::Exists(format!("{name} in workspace {ws}")));
    }
    Ok(inst)
}

/// Run the instance's `add` and record `ready` or `error`. Slow (clones and the like).
pub fn add(store: &Store, ws: &str, name: &str) -> Result<PluginInstance, WorkspaceError> {
    let rec = store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    let inst = instance(&rec, name)?;
    let input = serde_json::json!({ "workspace": ws, "name": name, "config": inst.config });
    let input = serde_json::to_vec(&input).expect("serializable");
    let res = program(store, ws, &inst).and_then(|p| source::run_program(&p, "add", Some(&input), limits(ADD_TIMEOUT)).map_err(Into::into));
    let (status, error) = match res {
        Ok(_) => (WorkspaceStatus::Ready, None),
        Err(e) => (WorkspaceStatus::Error, Some(e.to_string())),
    };
    let rec = update(store, ws, |rec| {
        if let Some(p) = rec.plugins.iter_mut().find(|p| p.name == name) {
            p.status = status;
            p.error = error.clone();
        }
    })?;
    instance(&rec, name)
}

/// Mark an instance `creating` again so [`add`] can rerun it.
pub fn begin_retry(store: &Store, ws: &str, name: &str) -> Result<(), WorkspaceError> {
    let rec = update(store, ws, |rec| {
        if let Some(p) = rec.plugins.iter_mut().find(|p| p.name == name) {
            p.status = WorkspaceStatus::Creating;
            p.error = None;
        }
    })?;
    instance(&rec, name).map(|_| ())
}

/// Take a plugin out of a workspace and delete its folder.
pub fn remove_plugin(store: &Store, ws: &str, name: &str) -> Result<(), WorkspaceError> {
    let rec = store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    instance(&rec, name)?;
    update(store, ws, |rec| rec.plugins.retain(|p| p.name != name))?;
    let dir = store.workspace_dir(ws).join(name);
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    Ok(())
}

/// Read-modify-write a workspace's `sources.json` under a lock. The workspace must exist. The file
/// is only written if `f` changed it, so a failed change writes nothing.
fn update_sources<T>(store: &Store, ws: &str, f: impl FnOnce(&mut Vec<SourceRecord>) -> T) -> Result<T, WorkspaceError> {
    let _g = SOURCES_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    let mut file = store.read_sources(ws)?;
    let before = file.clone();
    let out = f(&mut file.sources);
    if file != before {
        store.write_sources(ws, &file)?;
    }
    Ok(out)
}

/// Add a source to a workspace. Checks the name, that the plugin is enabled, and the settings.
pub fn add_source(
    store: &Store,
    ws: &str,
    name: &str,
    plugin: &str,
    config: BTreeMap<String, String>,
) -> Result<SourceRecord, WorkspaceError> {
    if !valid_name(name) {
        return Err(WorkspaceError::BadName(name.into()));
    }
    let m = source::load_manifest(&store.source_plugin_dir(plugin)).map_err(|e| WorkspaceError::Manifest(e.to_string()))?;
    if !store.is_enabled_of(PluginKind::Source, plugin)? {
        return Err(WorkspaceError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(WorkspaceError::Config)?;
    let rec = SourceRecord { name: name.into(), plugin: plugin.into(), config, paused: false };
    let taken = update_sources(store, ws, |list| {
        let taken = list.iter().any(|s| s.name == name);
        if !taken {
            list.push(rec.clone());
        }
        taken
    })?;
    if taken {
        return Err(WorkspaceError::Exists(format!("source {name} in workspace {ws}")));
    }
    Ok(rec)
}

/// Pause or resume a workspace's source.
pub fn set_source_paused(store: &Store, ws: &str, name: &str, paused: bool) -> Result<SourceRecord, WorkspaceError> {
    let found = update_sources(store, ws, |list| {
        list.iter_mut().find(|s| s.name == name).map(|s| {
            s.paused = paused;
            s.clone()
        })
    })?;
    found.ok_or_else(|| WorkspaceError::NoSource(ws.into(), name.into()))
}

/// Change some of a source's settings; keys not named keep their values. The whole result is
/// checked against the plugin, and a bad change writes nothing.
pub fn update_source_config(
    store: &Store,
    ws: &str,
    name: &str,
    set: &BTreeMap<String, String>,
) -> Result<SourceRecord, WorkspaceError> {
    let res = update_sources(store, ws, |list| {
        let s = list.iter_mut().find(|s| s.name == name).ok_or_else(|| WorkspaceError::NoSource(ws.into(), name.into()))?;
        let mut config = s.config.clone();
        config.extend(set.clone());
        let m = source::load_manifest(&store.source_plugin_dir(&s.plugin)).map_err(|e| WorkspaceError::Manifest(e.to_string()))?;
        s.config = plugin::normalize_config(&m, &config).map_err(WorkspaceError::Config)?;
        Ok(s.clone())
    })?;
    res
}

/// Take a source out of a workspace. Its items stay in the workspace's docket; nothing syncs them.
pub fn remove_source(store: &Store, ws: &str, name: &str) -> Result<(), WorkspaceError> {
    let found = update_sources(store, ws, |list| {
        let n = list.len();
        list.retain(|s| s.name != name);
        list.len() != n
    })?;
    if found { Ok(()) } else { Err(WorkspaceError::NoSource(ws.into(), name.into())) }
}

/// Delete a workspace: its docket (the items in it), its sources, and its folder with every clone
/// and worktree. Refused while any of its items has a Claude session; end those first.
pub fn delete(store: &Store, ws: &str) -> Result<(), WorkspaceError> {
    store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    let items: Vec<ItemRecord> =
        store.list_items()?.into_iter().filter(|i| i.workspace.as_ref().is_some_and(|b| b.name == ws)).collect();
    let live: Vec<&str> = items.iter().filter(|i| i.session.is_some()).map(|i| i.title.as_str()).collect();
    if !live.is_empty() {
        return Err(WorkspaceError::Busy(format!(
            "end the Claude sessions of these items first: {}",
            live.join(", ")
        )));
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    fs::remove_dir_all(store.workspace_dir(ws))?;
    for i in items {
        let _ = fs::remove_dir_all(store.item_dir(&i.slug));
    }
    Ok(())
}

/// Copy the item's record and document into its data folder in the workspace. The first time, also
/// copy any notes from Docket's own item folder. Other files there (notes, downloads) are left alone.
pub fn mirror(store: &Store, ws: &str, item: &ItemRecord) -> std::io::Result<PathBuf> {
    let dir = store.workspace_item_dir(ws, &item.slug);
    let first = !dir.exists();
    fs::create_dir_all(dir.join("notes"))?;
    write_atomic(&dir.join("item.json"), &serde_json::to_vec_pretty(item).expect("serializable"))?;
    let src = store.item_dir(&item.slug);
    if let Ok(doc) = fs::read(src.join("doc.md")) {
        write_atomic(&dir.join("doc.md"), &doc)?;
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

/// What one plugin gave an item.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Prepared {
    /// The instance name.
    pub plugin: String,
    pub dirs: Vec<PathBuf>,
    #[serde(default)]
    pub context: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Attached {
    /// The item's data folder; Claude starts here.
    pub cwd: PathBuf,
    pub prepared: Vec<Prepared>,
}

impl Attached {
    pub fn dirs(&self) -> Vec<PathBuf> {
        self.prepared.iter().flat_map(|p| p.dirs.clone()).collect()
    }
}

#[derive(Deserialize)]
struct PrepareOutput {
    #[serde(default)]
    dirs: Vec<PathBuf>,
    #[serde(default)]
    context: Option<String>,
}

/// Mirror the item into the workspace and run every plugin's `prepare` for it.
pub fn attach(store: &Store, ws: &str, item: &ItemRecord) -> Result<Attached, WorkspaceError> {
    let rec = store.read_workspace(ws)?.ok_or_else(|| WorkspaceError::NoWorkspace(ws.into()))?;
    if let Some(p) = rec.plugins.iter().find(|p| p.status != WorkspaceStatus::Ready) {
        return Err(WorkspaceError::NotReady(p.name.clone()));
    }
    let cwd = mirror(store, ws, item)?.canonicalize()?;
    let mut prepared = Vec::new();
    for inst in &rec.plugins {
        prepared.push(prepare(store, ws, inst, item, &cwd)?);
    }
    Ok(Attached { cwd, prepared })
}

/// The stdin `prepare` and `release` get.
fn item_input(ws: &str, inst: &PluginInstance, item: &ItemRecord, item_dir: &Path) -> Vec<u8> {
    let input = serde_json::json!({
        "workspace": ws,
        "name": inst.name,
        "config": inst.config,
        "itemDir": item_dir,
        "item": {
            "slug": item.slug,
            "source": item.source,
            "id": item.id,
            "title": item.title,
            "tags": item.effective_tags(),
            "payload": item.payload,
        },
    });
    serde_json::to_vec(&input).expect("serializable")
}

/// Undo `prepare` for an item whose session has ended: each plugin removes what it made for the
/// item (the git plugin removes its worktree). Docket's item folder, with its notes, stays.
/// Returns one message per plugin that failed; the rest still run.
pub fn release(store: &Store, ws: &str, item: &ItemRecord) -> Vec<String> {
    let Ok(Some(rec)) = store.read_workspace(ws) else {
        return vec![];
    };
    let item_dir = store.workspace_item_dir(ws, &item.slug);
    let mut errors = Vec::new();
    for inst in rec.plugins.iter().filter(|p| p.status == WorkspaceStatus::Ready) {
        let input = item_input(ws, inst, item, &item_dir);
        let res = program(store, ws, inst)
            .and_then(|p| source::run_program(&p, "release", Some(&input), limits(PREPARE_TIMEOUT)).map_err(Into::into));
        if let Err(e) = res {
            errors.push(format!("{}: {e}", inst.name));
        }
    }
    errors
}

fn prepare(store: &Store, ws: &str, inst: &PluginInstance, item: &ItemRecord, item_dir: &Path) -> Result<Prepared, WorkspaceError> {
    let input = item_input(ws, inst, item, item_dir);
    let out = source::run_program(&program(store, ws, inst)?, "prepare", Some(&input), limits(PREPARE_TIMEOUT))?;
    let bad = |msg: String| WorkspaceError::BadDir(inst.name.clone(), msg);
    let out: PrepareOutput = if out.trim().is_empty() {
        PrepareOutput { dirs: vec![], context: None }
    } else {
        serde_json::from_str(&out).map_err(|e| bad(e.to_string()))?
    };
    let own = store.workspace_dir(ws).join(&inst.name).canonicalize()?;
    let mut dirs = Vec::new();
    for d in out.dirs {
        let p = if d.is_absolute() { d.clone() } else { own.join(&d) };
        let p = p.canonicalize().map_err(|e| bad(format!("{}: {e}", d.display())))?;
        if !p.starts_with(&own) || !p.is_dir() {
            return Err(bad(format!("{} is not a folder inside {}", p.display(), own.display())));
        }
        dirs.push(p);
    }
    let context = out.context.filter(|c| !c.trim().is_empty());
    Ok(Prepared { plugin: inst.name.clone(), dirs, context })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::store::ItemState;
    use std::os::unix::fs::PermissionsExt;

    /// A fake plugin `fake` whose `prepare` prints `ctl/prepare.out` if present, else makes
    /// `wt/one` and returns it with some context. Behavior is driven by files in `<root>/ctl/`,
    /// so the plugin folder hash stays the same.
    pub fn fake_plugin(store: &Store) {
        store.init().unwrap();
        let dir = store.workspace_plugin_dir("fake");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(store.root.join("ctl")).unwrap();
        fs::write(
            dir.join("plugin.json"),
            r#"{"apiVersion":1,"id":"fake","name":"Fake","exec":"./run.sh","config":[{"key":"repo","label":"Repository"}]}"#,
        )
        .unwrap();
        let ctl = store.root.join("ctl");
        let script = format!(
            r#"#!/bin/sh
CTL={ctl}
case "$1" in
  add) cat > "$DOCKET_DIR/add.in"; [ -f $CTL/add.fail ] && {{ echo "clone failed" >&2; exit 3; }}; echo ok ;;
  prepare)
    cat > prepare.in
    if [ -f $CTL/prepare.out ]; then cat $CTL/prepare.out; else mkdir -p wt/one; printf '{{"dirs":["%s/wt/one"],"context":"repo at wt/one"}}' "$PWD"; fi ;;
  release)
    cat > release.in
    [ -f $CTL/release.fail ] && {{ echo "worktree busy" >&2; exit 4; }}
    rm -rf wt/one ;;
esac
"#,
            ctl = ctl.display()
        );
        fs::write(dir.join("run.sh"), script).unwrap();
        fs::set_permissions(dir.join("run.sh"), fs::Permissions::from_mode(0o755)).unwrap();
        store.enable(PluginKind::Workspace, "fake").unwrap();
    }

    /// Workspace `ws` with one ready `fake` instance named `code`.
    pub fn ready_workspace(store: &Store, ws: &str) {
        fake_plugin(store);
        create(store, ws).unwrap();
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        begin_add(store, ws, "code", "fake", cfg).unwrap();
        assert_eq!(add(store, ws, "code").unwrap().status, WorkspaceStatus::Ready);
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
            state: ItemState::Open,
            session: None,
            workspace: None,
        }
    }

    const SLUG: &str = "manual-0123456789ab";

    #[test]
    fn add_runs_in_the_instance_folder_and_becomes_ready() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        let input = fs::read_to_string(store.workspace_dir("docket").join("code/add.in")).unwrap();
        assert!(input.contains(r#""repo":"o/n""#), "{input}");
        let ws = store.list_workspaces().unwrap();
        assert_eq!(ws.len(), 1);
        assert_eq!(ws[0].plugins[0].status, WorkspaceStatus::Ready);
    }

    #[test]
    fn same_plugin_twice_gets_separate_folders() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        begin_add(&store, "docket", "api", "fake", BTreeMap::from([("repo".into(), "o/api".into())])).unwrap();
        add(&store, "docket", "api").unwrap();
        let api = fs::read_to_string(store.workspace_dir("docket").join("api/add.in")).unwrap();
        assert!(api.contains("o/api"), "{api}");
        let a = attach(&store, "docket", &sample_item(SLUG)).unwrap();
        assert_eq!(a.dirs().len(), 2);
        assert!(a.dirs()[1].ends_with("api/wt/one"));
    }

    #[test]
    fn failed_add_records_the_error_and_blocks_attach() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        fs::write(store.root.join("ctl/add.fail"), "").unwrap();
        create(&store, "w").unwrap();
        begin_add(&store, "w", "code", "fake", BTreeMap::from([("repo".into(), "o/n".into())])).unwrap();
        let inst = add(&store, "w", "code").unwrap();
        assert_eq!(inst.status, WorkspaceStatus::Error);
        assert!(inst.error.unwrap().contains("clone failed"));
        let err = attach(&store, "w", &sample_item(SLUG)).unwrap_err();
        assert!(matches!(err, WorkspaceError::NotReady(_)));
        // Retry after the cause is fixed.
        fs::remove_file(store.root.join("ctl/add.fail")).unwrap();
        begin_retry(&store, "w", "code").unwrap();
        assert_eq!(add(&store, "w", "code").unwrap().status, WorkspaceStatus::Ready);
    }

    #[test]
    fn names_config_duplicates_and_enabling_are_checked() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        assert!(matches!(create(&store, "Bad/Name"), Err(WorkspaceError::BadName(_))));
        create(&store, "w").unwrap();
        assert!(matches!(create(&store, "w"), Err(WorkspaceError::Exists(_))));
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        assert!(matches!(begin_add(&store, "w", "items", "fake", cfg.clone()), Err(WorkspaceError::BadName(_))));
        assert!(matches!(begin_add(&store, "w", "code", "fake", BTreeMap::new()), Err(WorkspaceError::Config(_))));
        assert!(matches!(begin_add(&store, "nope", "code", "fake", cfg.clone()), Err(WorkspaceError::NoWorkspace(_))));
        begin_add(&store, "w", "code", "fake", cfg.clone()).unwrap();
        assert!(matches!(begin_add(&store, "w", "code", "fake", cfg.clone()), Err(WorkspaceError::Exists(_))));
        // Editing the plugin turns it off.
        fs::write(store.workspace_plugin_dir("fake").join("extra"), "x").unwrap();
        assert!(matches!(begin_add(&store, "w", "code2", "fake", cfg), Err(WorkspaceError::Disabled(_))));
    }

    #[test]
    fn attach_mirrors_the_item_and_collects_plugin_dirs() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        let item = sample_item(SLUG);
        store.write_item(&item).unwrap();
        fs::write(store.item_dir(SLUG).join("doc.md"), "# v1").unwrap();
        fs::create_dir_all(store.item_dir(SLUG).join("notes")).unwrap();
        fs::write(store.item_dir(SLUG).join("notes/old.md"), "kept").unwrap();

        let a = attach(&store, "docket", &item).unwrap();
        let data = store.workspace_item_dir("docket", SLUG).canonicalize().unwrap();
        assert_eq!(a.cwd, data);
        assert_eq!(fs::read_to_string(data.join("doc.md")).unwrap(), "# v1");
        assert_eq!(fs::read_to_string(data.join("notes/old.md")).unwrap(), "kept");
        let rec: ItemRecord = serde_json::from_slice(&fs::read(data.join("item.json")).unwrap()).unwrap();
        assert_eq!(rec.title, "Look at this");
        assert_eq!(a.dirs(), vec![store.workspace_dir("docket").join("code/wt/one").canonicalize().unwrap()]);
        assert_eq!(a.prepared[0].context.as_deref(), Some("repo at wt/one"));

        let input: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(store.workspace_dir("docket").join("code/prepare.in")).unwrap()).unwrap();
        assert_eq!(input["item"]["slug"], SLUG);
        assert_eq!(input["item"]["tags"]["pr"], "7", "user tags are merged in");
        assert_eq!(input["config"]["repo"], "o/n");
        assert_eq!(input["itemDir"], data.display().to_string());

        // Later mirrors refresh the document but leave notes alone.
        fs::write(store.item_dir(SLUG).join("doc.md"), "# v2").unwrap();
        fs::write(data.join("notes/mine.md"), "mine").unwrap();
        fs::write(store.item_dir(SLUG).join("notes/late.md"), "x").unwrap();
        mirror(&store, "docket", &item).unwrap();
        assert_eq!(fs::read_to_string(data.join("doc.md")).unwrap(), "# v2");
        assert_eq!(fs::read_to_string(data.join("notes/mine.md")).unwrap(), "mine");
        assert!(!data.join("notes/late.md").exists());
    }

    #[test]
    fn empty_workspace_still_gives_the_item_a_folder() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        create(&store, "notes").unwrap();
        let a = attach(&store, "notes", &sample_item(SLUG)).unwrap();
        assert!(a.cwd.ends_with(format!("notes/items/{SLUG}")));
        assert!(a.prepared.is_empty());
    }

    #[test]
    fn dirs_outside_the_instance_folder_are_rejected() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        // Another part of the workspace is still outside this plugin's folder.
        let outside = store.workspace_dir("docket").join("items");
        fs::create_dir_all(&outside).unwrap();
        fs::write(store.root.join("ctl/prepare.out"), format!(r#"{{"dirs":["{}"]}}"#, outside.display())).unwrap();
        let err = attach(&store, "docket", &sample_item(SLUG)).unwrap_err();
        assert!(matches!(err, WorkspaceError::BadDir(..)), "{err:?}");
        fs::write(store.root.join("ctl/prepare.out"), r#"{"dirs":["../../../items"]}"#).unwrap();
        assert!(matches!(attach(&store, "docket", &sample_item(SLUG)), Err(WorkspaceError::BadDir(..))));
        // No output at all is fine: the plugin has nothing per item.
        fs::write(store.root.join("ctl/prepare.out"), "").unwrap();
        assert!(attach(&store, "docket", &sample_item(SLUG)).unwrap().dirs().is_empty());
    }

    #[test]
    fn release_undoes_prepare_and_keeps_notes() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        let item = sample_item(SLUG);
        let a = attach(&store, "docket", &item).unwrap();
        fs::write(a.cwd.join("notes/n.md"), "kept").unwrap();
        assert!(a.dirs()[0].is_dir());
        assert!(release(&store, "docket", &item).is_empty());
        assert!(!store.workspace_dir("docket").join("code/wt/one").exists());
        assert!(a.cwd.join("notes/n.md").exists());
        let input = fs::read_to_string(store.workspace_dir("docket").join("code/release.in")).unwrap();
        assert!(input.contains(SLUG), "{input}");
        // A failure is reported, not fatal.
        fs::write(store.root.join("ctl/release.fail"), "").unwrap();
        let errs = release(&store, "docket", &item);
        assert!(errs.len() == 1 && errs[0].contains("worktree busy"), "{errs:?}");
    }

    #[test]
    fn removing_a_plugin_deletes_its_folder() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        remove_plugin(&store, "docket", "code").unwrap();
        assert!(!store.workspace_dir("docket").join("code").exists());
        assert!(store.read_workspace("docket").unwrap().unwrap().plugins.is_empty());
    }

    #[test]
    fn disabled_plugin_is_refused() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        store.disable(PluginKind::Workspace, "fake").unwrap();
        let err = attach(&store, "docket", &sample_item(SLUG)).unwrap_err();
        assert!(matches!(err, WorkspaceError::Disabled(_)), "{err:?}");
        assert!(err.to_string().contains("Settings"));
    }

    #[test]
    fn sources_are_added_paused_and_removed_per_workspace() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        crate::sync::tests::fake_source_in(&store, "a", "prs");
        create(&store, "b").unwrap();
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        // Same name in another workspace is fine; twice in one is not.
        add_source(&store, "b", "prs", "fake", cfg.clone()).unwrap();
        assert!(matches!(add_source(&store, "b", "prs", "fake", cfg.clone()), Err(WorkspaceError::Exists(_))));
        assert!(matches!(add_source(&store, "nope", "prs", "fake", cfg.clone()), Err(WorkspaceError::NoWorkspace(_))));
        assert!(matches!(add_source(&store, "b", "Bad", "fake", cfg.clone()), Err(WorkspaceError::BadName(_))));
        assert_eq!(store.list_sources().unwrap().iter().map(|(w, s)| format!("{w}/{}", s.name)).collect::<Vec<_>>(), ["a/prs", "b/prs"]);
        set_source_paused(&store, "b", "prs", true).unwrap();
        assert!(store.read_source("b", "prs").unwrap().unwrap().paused);
        assert!(!store.read_source("a", "prs").unwrap().unwrap().paused);
        remove_source(&store, "b", "prs").unwrap();
        assert!(matches!(remove_source(&store, "b", "prs"), Err(WorkspaceError::NoSource(..))));
        assert_eq!(store.list_sources().unwrap().len(), 1);
        store.disable(PluginKind::Source, "fake").unwrap();
        assert!(matches!(add_source(&store, "b", "x", "fake", cfg), Err(WorkspaceError::Disabled(_))));
    }

    #[test]
    fn deleting_a_workspace_takes_its_docket_but_not_live_sessions() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_workspace(&store, "docket");
        create(&store, "other").unwrap();
        let bind = |slug: &str, ws: &str, session: Option<&str>| {
            let mut i = sample_item(slug);
            i.session = session.map(str::to_string);
            i.workspace = Some(crate::store::WorkspaceBinding { name: ws.into(), cwd: store.workspace_item_dir(ws, slug), dirs: vec![] });
            store.write_item(&i).unwrap();
        };
        bind("a-000000000001", "docket", Some("dk-000000000001"));
        bind("a-000000000002", "docket", None);
        bind("a-000000000003", "other", None);
        let err = delete(&store, "docket").unwrap_err();
        assert!(matches!(err, WorkspaceError::Busy(_)) && err.to_string().contains("Look at this"), "{err}");
        assert!(store.workspace_dir("docket").exists());
        bind("a-000000000001", "docket", None);
        delete(&store, "docket").unwrap();
        assert!(!store.workspace_dir("docket").exists());
        let left: Vec<String> = store.list_items().unwrap().into_iter().map(|i| i.slug).collect();
        assert_eq!(left, vec!["a-000000000003"]);
        assert!(matches!(delete(&store, "docket"), Err(WorkspaceError::NoWorkspace(_))));
    }

    #[test]
    fn old_single_plugin_workspaces_are_moved_aside_and_items_unbound() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        fs::create_dir_all(store.workspace_dir("old/repo")).unwrap();
        fs::write(store.workspace_dir("old").join("workspace.json"), r#"{"name":"old","plugin":"git","status":"ready"}"#).unwrap();
        let mut item = sample_item(SLUG);
        item.workspace = Some(crate::store::WorkspaceBinding { name: "old".into(), cwd: "/x".into(), dirs: vec![] });
        store.write_item(&item).unwrap();
        store.init().unwrap();
        assert!(!store.workspace_dir("old").exists());
        assert!(store.root.join("legacy/workspaces/old/repo").is_dir());
        assert_eq!(store.read_item(SLUG).unwrap().unwrap().workspace, None);
    }
}
