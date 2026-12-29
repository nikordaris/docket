//! Dockets: a queue of work items filled by its sources, and the folder they're worked in, which you
//! add workspace plugins to.
//!
//! A docket is `dockets/<name>/`. Docket keeps `docket.json` there (its workspace plugin instances),
//! `sources.json` (the sources that fill it) and each item's data folder, `items/<slug>/` (a copy of
//! the item kept in step with its source, plus notes), made when the item is synced. Its `agents/`
//! say what item sessions may do (see `agent.rs`). Each workspace
//! plugin instance added to the docket owns `dockets/<name>/<instance>/`: `add` sets it up once (e.g.
//! clones a repo) and `prepare` gives one item directories to work in (e.g. a git worktree).
//! `prepare` only runs when an item is opened, never on sync. The plugin API still calls the docket
//! "the workspace" (`"workspace"` on stdin, `DOCKET_WORKSPACE`): it is the plugin's work area.
//!
//! Two dockets can have sources that list the same issue or PR (one fixes it, another tracks it).
//! Each keeps its own copy of the item, with its own session. Deleting a docket deletes its items,
//! sources, folder and session, and is refused while any of its items has a session.
use crate::plugin;
use crate::source::{self, Limits, Program, SourceError};
use crate::store::{ItemRecord, PluginInstance, PluginKind, SourceRecord, Status, Store, DocketRecord, WorkspaceStatus, write_atomic};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const ADD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
pub const PREPARE_TIMEOUT: Duration = Duration::from_secs(5 * 60);

/// Folder names in a docket that Docket keeps for itself.
const RESERVED: &[&str] = &["items", crate::agent::AGENTS];

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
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
    #[error("docket `{0}` has no workspace plugin `{1}`")]
    NoInstance(String, String),
    #[error("workspace plugin `{0}` in this docket is not ready (still being added, or adding it failed)")]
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

pub fn load_manifest(dir: &Path) -> Result<plugin::Manifest, DocketError> {
    plugin::load_manifest(dir).map_err(DocketError::Manifest)
}

/// Read-modify-write one docket record under a lock, so instances being added at the same time
/// don't lose each other's status.
fn update(store: &Store, ws: &str, f: impl FnOnce(&mut DocketRecord)) -> Result<DocketRecord, DocketError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut rec = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    f(&mut rec);
    store.write_docket(&rec)?;
    Ok(rec)
}

fn instance(rec: &DocketRecord, name: &str) -> Result<PluginInstance, DocketError> {
    rec.plugins
        .iter()
        .find(|p| p.name == name)
        .cloned()
        .ok_or_else(|| DocketError::NoInstance(rec.name.clone(), name.into()))
}

/// The plugin's program, set up to run in its instance folder.
fn program(store: &Store, ws: &str, inst: &PluginInstance) -> Result<Program, DocketError> {
    let dir = store.workspace_plugin_dir(&inst.plugin);
    let m = load_manifest(&dir)?;
    if !store.is_enabled_of(PluginKind::Workspace, &inst.plugin)? {
        return Err(DocketError::Disabled(inst.plugin.clone()));
    }
    let root = store.docket_dir(ws);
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

/// Make an empty docket.
pub fn create(store: &Store, name: &str) -> Result<DocketRecord, DocketError> {
    if !valid_name(name) {
        return Err(DocketError::BadName(name.into()));
    }
    if store.docket_dir(name).exists() {
        return Err(DocketError::Exists(format!("docket {name}")));
    }
    let rec = DocketRecord { name: name.into(), plugins: vec![] };
    store.write_docket(&rec)?;
    ensure_agents(store, name)?;
    Ok(rec)
}

/// Docket `name`'s default agents (`agents/`) and event skills (`.claude/skills/`, see
/// `events.rs`), leaving the user's own files alone.
pub fn ensure_agents(store: &Store, name: &str) -> std::io::Result<()> {
    crate::agent::ensure_defaults(store, name)?;
    crate::events::ensure_skills(&store.docket_dir(name).join(crate::events::SKILLS))
}

/// Check the request and record the instance as `creating`. Fast; call [`add`] next.
pub fn begin_add(
    store: &Store,
    ws: &str,
    name: &str,
    plugin: &str,
    config: BTreeMap<String, String>,
) -> Result<PluginInstance, DocketError> {
    if !valid_name(name) || RESERVED.contains(&name) {
        return Err(DocketError::BadName(name.into()));
    }
    let m = load_manifest(&store.workspace_plugin_dir(plugin))?;
    if !store.is_enabled_of(PluginKind::Workspace, plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    let inst = PluginInstance { name: name.into(), plugin: plugin.into(), config, status: WorkspaceStatus::Creating, error: None };
    let mut taken = false;
    update(store, ws, |rec| {
        taken = rec.plugins.iter().any(|p| p.name == name) || store.docket_dir(ws).join(name).exists();
        if !taken {
            rec.plugins.push(inst.clone());
        }
    })?;
    if taken {
        return Err(DocketError::Exists(format!("{name} in docket {ws}")));
    }
    Ok(inst)
}

/// Run the instance's `add` and record `ready` or `error`. Slow (clones and the like).
pub fn add(store: &Store, ws: &str, name: &str) -> Result<PluginInstance, DocketError> {
    let rec = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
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
pub fn begin_retry(store: &Store, ws: &str, name: &str) -> Result<(), DocketError> {
    let rec = update(store, ws, |rec| {
        if let Some(p) = rec.plugins.iter_mut().find(|p| p.name == name) {
            p.status = WorkspaceStatus::Creating;
            p.error = None;
        }
    })?;
    instance(&rec, name).map(|_| ())
}

/// Give an instance new settings. Its folder was set up from the old ones (a clone, say), so it
/// is deleted and the instance marked `creating`; call [`add`] next. Refused while it is still
/// being set up, or while any item in the docket has a Claude session (it may be working in that
/// folder). Returns `false`, changing nothing, when the settings are the same.
pub fn begin_reconfigure(
    store: &Store,
    ws: &str,
    name: &str,
    config: BTreeMap<String, String>,
) -> Result<bool, DocketError> {
    let rec = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    let inst = instance(&rec, name)?;
    let m = load_manifest(&store.workspace_plugin_dir(&inst.plugin))?;
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    if config == inst.config {
        return Ok(false);
    }
    if inst.status == WorkspaceStatus::Creating {
        return Err(DocketError::Busy(format!("{name} is still being set up")));
    }
    let live: Vec<String> = store
        .list_items()?
        .into_iter()
        .filter(|i| i.session.is_some() && i.docket.as_ref().is_some_and(|b| b.name == ws))
        .map(|i| i.title)
        .collect();
    if !live.is_empty() {
        return Err(DocketError::Busy(format!("end the Claude sessions of these items first: {}", live.join(", "))));
    }
    let dir = store.docket_dir(ws).join(name);
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    update(store, ws, |rec| {
        if let Some(p) = rec.plugins.iter_mut().find(|p| p.name == name) {
            p.config = config.clone();
            p.status = WorkspaceStatus::Creating;
            p.error = None;
        }
    })?;
    Ok(true)
}

/// Take a workspace plugin out of a docket and delete its folder.
pub fn remove_plugin(store: &Store, ws: &str, name: &str) -> Result<(), DocketError> {
    let rec = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    instance(&rec, name)?;
    update(store, ws, |rec| rec.plugins.retain(|p| p.name != name))?;
    let dir = store.docket_dir(ws).join(name);
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    Ok(())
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

/// Add a source to a docket. Checks the name, that the plugin is enabled, and the settings.
pub fn add_source(
    store: &Store,
    ws: &str,
    name: &str,
    plugin: &str,
    config: BTreeMap<String, String>,
) -> Result<SourceRecord, DocketError> {
    if !valid_name(name) {
        return Err(DocketError::BadName(name.into()));
    }
    let m = source::load_manifest(&store.source_plugin_dir(plugin)).map_err(|e| DocketError::Manifest(e.to_string()))?;
    if !store.is_enabled_of(PluginKind::Source, plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    let rec = SourceRecord { name: name.into(), plugin: plugin.into(), config, paused: false };
    let taken = update_sources(store, ws, |list| {
        let taken = list.iter().any(|s| s.name == name);
        if !taken {
            list.push(rec.clone());
        }
        taken
    })?;
    if taken {
        return Err(DocketError::Exists(format!("source {name} in docket {ws}")));
    }
    Ok(rec)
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
    let found = update_sources(store, ws, |list| {
        let n = list.len();
        list.retain(|s| s.name != name);
        list.len() != n
    })?;
    if !found {
        return Err(DocketError::NoSource(ws.into(), name.into()));
    }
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

/// Delete a docket: its docket (the items in it), its sources, and its folder with every clone
/// and worktree. Refused while any of its items has a Claude session; end those first.
pub fn delete(store: &Store, ws: &str) -> Result<(), DocketError> {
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
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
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

/// Mirror the item into its docket and run every workspace plugin's `prepare` for it.
pub fn attach(store: &Store, ws: &str, item: &ItemRecord) -> Result<Attached, DocketError> {
    let rec = store.read_docket(ws)?.ok_or_else(|| DocketError::NoDocket(ws.into()))?;
    if let Some(p) = rec.plugins.iter().find(|p| p.status != WorkspaceStatus::Ready) {
        return Err(DocketError::NotReady(p.name.clone()));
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
    let Ok(Some(rec)) = store.read_docket(ws) else {
        return vec![];
    };
    let item_dir = store.docket_item_dir(ws, &item.slug);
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

fn prepare(store: &Store, ws: &str, inst: &PluginInstance, item: &ItemRecord, item_dir: &Path) -> Result<Prepared, DocketError> {
    let input = item_input(ws, inst, item, item_dir);
    let out = source::run_program(&program(store, ws, inst)?, "prepare", Some(&input), limits(PREPARE_TIMEOUT))?;
    let bad = |msg: String| DocketError::BadDir(inst.name.clone(), msg);
    let out: PrepareOutput = if out.trim().is_empty() {
        PrepareOutput { dirs: vec![], context: None }
    } else {
        serde_json::from_str(&out).map_err(|e| bad(e.to_string()))?
    };
    let own = store.docket_dir(ws).join(&inst.name).canonicalize()?;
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
    use crate::store::{SourceState, Status};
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
    touch $CTL/release.started; while [ -f $CTL/release.hold ]; do sleep 0.02; done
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
    pub fn ready_docket(store: &Store, ws: &str) {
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
            status: Status::Triage,
            source_state: SourceState::Open,
            session: None,
            docket: None,
        }
    }

    const SLUG: &str = "manual-0123456789ab";

    #[test]
    fn add_runs_in_the_instance_folder_and_becomes_ready() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        let input = fs::read_to_string(store.docket_dir("docket").join("code/add.in")).unwrap();
        assert!(input.contains(r#""repo":"o/n""#), "{input}");
        let ws = store.list_dockets().unwrap();
        assert_eq!(ws.len(), 1);
        assert_eq!(ws[0].plugins[0].status, WorkspaceStatus::Ready);
    }

    #[test]
    fn same_plugin_twice_gets_separate_folders() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        begin_add(&store, "docket", "api", "fake", BTreeMap::from([("repo".into(), "o/api".into())])).unwrap();
        add(&store, "docket", "api").unwrap();
        let api = fs::read_to_string(store.docket_dir("docket").join("api/add.in")).unwrap();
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
        assert!(matches!(err, DocketError::NotReady(_)));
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
        assert!(matches!(create(&store, "Bad/Name"), Err(DocketError::BadName(_))));
        create(&store, "w").unwrap();
        assert!(matches!(create(&store, "w"), Err(DocketError::Exists(_))));
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        assert!(matches!(begin_add(&store, "w", "items", "fake", cfg.clone()), Err(DocketError::BadName(_))));
        assert!(matches!(begin_add(&store, "w", "code", "fake", BTreeMap::new()), Err(DocketError::Config(_))));
        assert!(matches!(begin_add(&store, "nope", "code", "fake", cfg.clone()), Err(DocketError::NoDocket(_))));
        begin_add(&store, "w", "code", "fake", cfg.clone()).unwrap();
        assert!(matches!(begin_add(&store, "w", "code", "fake", cfg.clone()), Err(DocketError::Exists(_))));
        // Editing the plugin turns it off.
        fs::write(store.workspace_plugin_dir("fake").join("extra"), "x").unwrap();
        assert!(matches!(begin_add(&store, "w", "code2", "fake", cfg), Err(DocketError::Disabled(_))));
    }

    #[test]
    fn attach_mirrors_the_item_and_collects_plugin_dirs() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        let item = sample_item(SLUG);
        store.write_item(&item).unwrap();
        fs::write(store.item_dir(SLUG).join("item.md"), "# v1").unwrap();
        fs::create_dir_all(store.item_dir(SLUG).join("notes")).unwrap();
        fs::write(store.item_dir(SLUG).join("notes/old.md"), "kept").unwrap();

        let a = attach(&store, "docket", &item).unwrap();
        let data = store.docket_item_dir("docket", SLUG).canonicalize().unwrap();
        assert_eq!(a.cwd, data);
        assert_eq!(fs::read_to_string(data.join("item.md")).unwrap(), "# v1");
        assert_eq!(fs::read_to_string(data.join("notes/old.md")).unwrap(), "kept");
        let rec: ItemRecord = serde_json::from_slice(&fs::read(data.join("item.json")).unwrap()).unwrap();
        assert_eq!(rec.title, "Look at this");
        assert_eq!(a.dirs(), vec![store.docket_dir("docket").join("code/wt/one").canonicalize().unwrap()]);
        assert_eq!(a.prepared[0].context.as_deref(), Some("repo at wt/one"));

        let input: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(store.docket_dir("docket").join("code/prepare.in")).unwrap()).unwrap();
        assert_eq!(input["item"]["slug"], SLUG);
        assert_eq!(input["item"]["tags"]["pr"], "7", "user tags are merged in");
        assert_eq!(input["config"]["repo"], "o/n");
        assert_eq!(input["itemDir"], data.display().to_string());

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
        let a = attach(&store, "notes", &sample_item(SLUG)).unwrap();
        assert!(a.cwd.ends_with(format!("notes/items/{SLUG}")));
        assert!(a.prepared.is_empty());
    }

    #[test]
    fn dirs_outside_the_instance_folder_are_rejected() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        // Another part of the docket is still outside this plugin's folder.
        let outside = store.docket_dir("docket").join("items");
        fs::create_dir_all(&outside).unwrap();
        fs::write(store.root.join("ctl/prepare.out"), format!(r#"{{"dirs":["{}"]}}"#, outside.display())).unwrap();
        let err = attach(&store, "docket", &sample_item(SLUG)).unwrap_err();
        assert!(matches!(err, DocketError::BadDir(..)), "{err:?}");
        fs::write(store.root.join("ctl/prepare.out"), r#"{"dirs":["../../../items"]}"#).unwrap();
        assert!(matches!(attach(&store, "docket", &sample_item(SLUG)), Err(DocketError::BadDir(..))));
        // No output at all is fine: the plugin has nothing per item.
        fs::write(store.root.join("ctl/prepare.out"), "").unwrap();
        assert!(attach(&store, "docket", &sample_item(SLUG)).unwrap().dirs().is_empty());
    }

    #[test]
    fn release_undoes_prepare_and_keeps_notes() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        let item = sample_item(SLUG);
        let a = attach(&store, "docket", &item).unwrap();
        fs::write(a.cwd.join("notes/n.md"), "kept").unwrap();
        assert!(a.dirs()[0].is_dir());
        assert!(release(&store, "docket", &item).is_empty());
        assert!(!store.docket_dir("docket").join("code/wt/one").exists());
        assert!(a.cwd.join("notes/n.md").exists());
        let input = fs::read_to_string(store.docket_dir("docket").join("code/release.in")).unwrap();
        assert!(input.contains(SLUG), "{input}");
        // A failure is reported, not fatal.
        fs::write(store.root.join("ctl/release.fail"), "").unwrap();
        let errs = release(&store, "docket", &item);
        assert!(errs.len() == 1 && errs[0].contains("worktree busy"), "{errs:?}");
    }

    #[test]
    fn new_settings_rebuild_the_folder_unless_a_session_is_live() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        let same = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        assert!(!begin_reconfigure(&store, "docket", "code", same).unwrap());

        let mut item = sample_item(SLUG);
        item.docket = Some(crate::store::DocketBinding { name: "docket".into(), cwd: store.docket_item_dir("docket", SLUG), dirs: vec![] });
        item.session = Some("dk-000000000001".into());
        store.write_item(&item).unwrap();
        let other = BTreeMap::from([("repo".to_string(), "o/other".to_string())]);
        let err = begin_reconfigure(&store, "docket", "code", other.clone()).unwrap_err();
        assert!(matches!(err, DocketError::Busy(_)) && err.to_string().contains("Look at this"), "{err}");

        item.session = None;
        store.write_item(&item).unwrap();
        fs::write(store.docket_dir("docket").join("code/old.txt"), "x").unwrap();
        assert!(begin_reconfigure(&store, "docket", "code", other).unwrap());
        assert!(!store.docket_dir("docket").join("code/old.txt").exists());
        assert_eq!(add(&store, "docket", "code").unwrap().status, WorkspaceStatus::Ready);
        let input = fs::read_to_string(store.docket_dir("docket").join("code/add.in")).unwrap();
        assert!(input.contains("o/other"), "{input}");
    }

    #[test]
    fn removing_a_plugin_deletes_its_folder() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        remove_plugin(&store, "docket", "code").unwrap();
        assert!(!store.docket_dir("docket").join("code").exists());
        assert!(store.read_docket("docket").unwrap().unwrap().plugins.is_empty());
    }

    #[test]
    fn disabled_plugin_is_refused() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        store.disable(PluginKind::Workspace, "fake").unwrap();
        let err = attach(&store, "docket", &sample_item(SLUG)).unwrap_err();
        assert!(matches!(err, DocketError::Disabled(_)), "{err:?}");
        assert!(err.to_string().contains("Settings"));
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
        // A new docket comes with the default agents to edit.
        assert!(store.docket_dir("b").join("agents/build/AGENTS.md").exists() && store.docket_dir("b").join("agents/build/settings.json").exists());
        let cfg = BTreeMap::from([("repo".to_string(), "o/n".to_string())]);
        // Same name in another docket is fine; twice in one is not.
        add_source(&store, "b", "prs", "fake", cfg.clone()).unwrap();
        assert!(matches!(add_source(&store, "b", "prs", "fake", cfg.clone()), Err(DocketError::Exists(_))));
        assert!(matches!(add_source(&store, "nope", "prs", "fake", cfg.clone()), Err(DocketError::NoDocket(_))));
        assert!(matches!(add_source(&store, "b", "Bad", "fake", cfg.clone()), Err(DocketError::BadName(_))));
        assert_eq!(store.list_sources().unwrap().iter().map(|(w, s)| format!("{w}/{}", s.name)).collect::<Vec<_>>(), ["a/prs", "b/prs"]);
        set_source_paused(&store, "b", "prs", true).unwrap();
        assert!(store.read_source("b", "prs").unwrap().unwrap().paused);
        assert!(!store.read_source("a", "prs").unwrap().unwrap().paused);
        assert_eq!(remove_source(&store, "b", "prs").unwrap(), RemovedSource::default());
        assert!(matches!(remove_source(&store, "b", "prs"), Err(DocketError::NoSource(..))));
        assert_eq!(store.list_sources().unwrap().len(), 1);
        store.disable(PluginKind::Source, "fake").unwrap();
        assert!(matches!(add_source(&store, "b", "x", "fake", cfg), Err(DocketError::Disabled(_))));
    }

    #[test]
    fn deleting_a_docket_takes_its_items_but_not_live_sessions() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "docket");
        create(&store, "other").unwrap();
        let bind = |slug: &str, ws: &str, session: Option<&str>| {
            let mut i = sample_item(slug);
            i.session = session.map(str::to_string);
            i.docket = Some(crate::store::DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![] });
            store.write_item(&i).unwrap();
        };
        bind("a-000000000001", "docket", Some("dk-000000000001"));
        bind("a-000000000002", "docket", None);
        bind("a-000000000003", "other", None);
        let err = delete(&store, "docket").unwrap_err();
        assert!(matches!(err, DocketError::Busy(_)) && err.to_string().contains("Look at this"), "{err}");
        assert!(store.docket_dir("docket").exists());
        bind("a-000000000001", "docket", None);
        delete(&store, "docket").unwrap();
        assert!(!store.docket_dir("docket").exists());
        let left: Vec<String> = store.list_items().unwrap().into_iter().map(|i| i.slug).collect();
        assert_eq!(left, vec!["a-000000000003"]);
        assert!(matches!(delete(&store, "docket"), Err(DocketError::NoDocket(_))));
    }

    #[test]
    fn workspaces_become_dockets() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        // The layout before dockets, with an item opened in it (a worktree recorded by absolute path).
        let old = store.root.join("workspaces/web");
        fs::create_dir_all(old.join("code/worktrees/s")).unwrap();
        fs::write(old.join("workspace.json"), r#"{"name":"web","plugins":[]}"#).unwrap();
        fs::write(old.join("sources.json"), r#"{"sources":[]}"#).unwrap();
        let mut item = sample_item(SLUG);
        let canon = t.path().canonicalize().unwrap();
        item.docket = Some(crate::store::DocketBinding {
            name: "web".into(),
            cwd: store.root.join("workspaces/web/items").join(SLUG),
            dirs: vec![canon.join("workspaces/web/code/worktrees/s")],
        });
        store.write_item(&item).unwrap();
        store.init().unwrap();

        assert_eq!(store.read_docket("web").unwrap().unwrap().name, "web");
        assert!(store.docket_dir("web").join("docket.json").is_file() && !store.docket_dir("web").join("workspace.json").exists());
        let b = store.read_item(SLUG).unwrap().unwrap().docket.unwrap();
        assert_eq!(b.cwd, store.docket_item_dir("web", SLUG));
        assert_eq!(b.dirs, vec![store.docket_dir("web").join("code/worktrees/s")]);
        // Paths recorded elsewhere (git's worktree links, live sessions) still resolve.
        assert!(fs::symlink_metadata(store.root.join("workspaces")).unwrap().file_type().is_symlink());
        assert!(old.join("code/worktrees/s").is_dir());
        // Starting again changes nothing.
        store.init().unwrap();
        assert_eq!(store.list_dockets().unwrap().len(), 1);
    }

    #[test]
    fn old_single_plugin_workspaces_are_moved_aside_and_items_unbound() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        // The layout before dockets: `workspaces/<name>/workspace.json`.
        let old = store.root.join("workspaces/old");
        fs::create_dir_all(old.join("repo")).unwrap();
        fs::write(old.join("workspace.json"), r#"{"name":"old","plugin":"git","status":"ready"}"#).unwrap();
        let mut item = sample_item(SLUG);
        item.docket = Some(crate::store::DocketBinding { name: "old".into(), cwd: "/x".into(), dirs: vec![] });
        store.write_item(&item).unwrap();
        store.init().unwrap();
        assert!(!old.exists() && !store.docket_dir("old").exists());
        assert!(store.root.join("legacy/workspaces/old/repo").is_dir());
        assert_eq!(store.read_item(SLUG).unwrap().unwrap().docket, None);
    }
}
