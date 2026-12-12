//! All Docket state lives as files under one root (default `~/.docket/`).
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub type Tags = BTreeMap<String, String>;

static ITEM_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemState {
    Open,
    ClosedAtSource,
    Done,
}

/// One queue record, stored as `items/<slug>/item.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRecord {
    pub slug: String,
    pub source: String,
    pub id: String,
    pub title: String,
    pub updated_at: String,
    /// Tags as the source last reported them.
    #[serde(default)]
    pub tags: Tags,
    /// Tags the user added or edited. Sync never touches these; they win over `tags`.
    #[serde(default)]
    pub user_tags: Tags,
    #[serde(default)]
    pub payload: serde_json::Value,
    pub state: ItemState,
    /// Herdr agent name once a session has been opened for this item.
    #[serde(default)]
    pub session: Option<String>,
    /// The workspace whose docket the item is in: set when its source (which belongs to that
    /// workspace) first syncs it. `dirs` stay empty until the item is opened.
    #[serde(default)]
    pub workspace: Option<WorkspaceBinding>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceBinding {
    pub name: String,
    /// The item's data folder in the workspace, `workspaces/<name>/items/<slug>/`, where Claude starts.
    pub cwd: PathBuf,
    /// Directories the workspace's plugins prepared for this item (e.g. a git worktree). Claude gets
    /// file access to them through `permissions.additionalDirectories`.
    #[serde(default)]
    pub dirs: Vec<PathBuf>,
}

impl ItemRecord {
    /// Source tags overlaid with user tags.
    pub fn effective_tags(&self) -> Tags {
        let mut t = self.tags.clone();
        t.extend(self.user_tags.clone());
        t
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceStatus {
    Creating,
    Ready,
    Error,
}

/// A workspace: a project folder, `workspaces/<name>/`, with plugin instances added to it.
/// Stored as `workspaces/<name>/workspace.json`. The sources that fill its docket are in
/// `sources.json` next to it ([`SourcesFile`]), so editing sources never races with plugin status.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceRecord {
    pub name: String,
    #[serde(default)]
    pub plugins: Vec<PluginInstance>,
}

/// `workspaces/<ws>/sources.json`: what fills the workspace's docket. Names are unique within it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SourcesFile {
    #[serde(default)]
    pub sources: Vec<SourceRecord>,
}

/// One use of a workspace plugin inside a workspace. It owns `workspaces/<ws>/<name>/`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PluginInstance {
    pub name: String,
    pub plugin: String,
    #[serde(default)]
    pub config: BTreeMap<String, String>,
    pub status: WorkspaceStatus,
    #[serde(default)]
    pub error: Option<String>,
}

/// A queue source: one use of a source plugin, with settings. It belongs to one workspace and is
/// kept in that workspace's `sources.json`; its items go in that workspace's docket.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SourceRecord {
    pub name: String,
    pub plugin: String,
    #[serde(default)]
    pub config: BTreeMap<String, String>,
    /// Paused sources don't sync; their items stay.
    #[serde(default)]
    pub paused: bool,
}

/// The two kinds of user-reviewed plugin folders.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PluginKind {
    /// `source-plugins/<id>/`: what queue sources run.
    Source,
    /// `workspace-plugins/<id>/`: workspace plugins.
    Workspace,
}

#[derive(Debug, Clone)]
pub struct Store {
    pub root: PathBuf,
}

/// Write via a temp file and rename, so readers never see half a file.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().and_then(|e| e.to_str()).unwrap_or("")
    ));
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> io::Result<T> {
    match fs::read(path) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(e),
    }
}

fn read_opt<T: for<'de> Deserialize<'de>>(path: &Path) -> io::Result<Option<T>> {
    match fs::read(path) {
        Ok(b) => serde_json::from_slice(&b).map(Some).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn write_json<T: Serialize>(path: &Path, v: &T) -> io::Result<()> {
    write_atomic(path, &serde_json::to_vec_pretty(v).expect("serializable"))
}

/// Files that tools create next to a script and that never change what it does.
const HASH_IGNORED: &[&str] = &["__pycache__", ".pytest_cache", ".DS_Store"];

/// SHA-256 over every file in a folder: relative path, length and contents, in sorted order.
pub fn hash_dir(dir: &Path) -> io::Result<String> {
    fn walk(base: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
        for e in fs::read_dir(dir)? {
            let e = e?;
            let name = e.file_name();
            if HASH_IGNORED.iter().any(|i| name == *i) {
                continue;
            }
            let p = e.path();
            let ft = e.file_type()?;
            if ft.is_dir() {
                walk(base, &p, out)?;
            } else {
                out.push(p.strip_prefix(base).unwrap().to_path_buf());
            }
        }
        Ok(())
    }
    let mut files = Vec::new();
    walk(dir, dir, &mut files)?;
    files.sort();
    let mut h = Sha256::new();
    for rel in files {
        let bytes = fs::read(dir.join(&rel))?;
        h.update(rel.to_string_lossy().as_bytes());
        h.update([0]);
        h.update((bytes.len() as u64).to_le_bytes());
        h.update(&bytes);
    }
    Ok(hex::encode(h.finalize()))
}

impl Store {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Store { root: root.into() }
    }

    /// `$DOCKET_HOME`, else `~/.docket`.
    pub fn default_root() -> PathBuf {
        if let Some(p) = std::env::var_os("DOCKET_HOME") {
            return PathBuf::from(p);
        }
        dirs::home_dir().expect("home dir").join(".docket")
    }

    pub fn init(&self) -> io::Result<()> {
        for d in ["source-plugins", "items", "workspace-plugins", "workspaces"] {
            fs::create_dir_all(self.root.join(d))?;
        }
        self.move_legacy_sources()?;
        self.move_legacy_workspaces()?;
        self.move_global_sources()
    }

    /// Workspace a source moves to when none of its items are in a workspace yet.
    pub const DEFAULT_WORKSPACE: &'static str = "default";

    /// Before workspaces owned sources, a source was `sources/<name>/source.json` and an item only
    /// got a workspace when it was opened. Move each source into the workspace most of its items are
    /// bound to (else [`Self::DEFAULT_WORKSPACE`]) and put its unbound items in that workspace's
    /// docket. Items bound to other workspaces stay there, and each of those workspaces gets its own
    /// copy of the source, so every item keeps being synced. The old folder goes to `legacy/sources/`.
    fn move_global_sources(&self) -> io::Result<()> {
        let dir = self.root.join("sources");
        let Ok(rd) = fs::read_dir(&dir) else { return Ok(()) };
        let mut records: Vec<(PathBuf, SourceRecord)> = Vec::new();
        for e in rd.flatten() {
            if let Ok(Some(r)) = read_opt::<SourceRecord>(&e.path().join("source.json")) {
                records.push((e.path(), r));
            }
        }
        records.sort_by(|a, b| a.1.name.cmp(&b.1.name));
        let items = self.list_items()?;
        for (path, rec) in records {
            let mine: Vec<&ItemRecord> = items.iter().filter(|i| i.source == rec.name).collect();
            let bound_to = |i: &ItemRecord| {
                i.workspace.as_ref().map(|b| b.name.clone()).filter(|w| self.read_workspace(w).ok().flatten().is_some())
            };
            let mut counts: BTreeMap<String, usize> = BTreeMap::new();
            for i in &mine {
                if let Some(w) = bound_to(i) {
                    *counts.entry(w).or_default() += 1;
                }
            }
            // Most bound items wins; ties go to the first name.
            let primary = counts
                .iter()
                .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))
                .map(|(w, _)| w.clone())
                .unwrap_or_else(|| Self::DEFAULT_WORKSPACE.to_string());
            let mut targets: Vec<String> = counts.keys().cloned().collect();
            if !targets.contains(&primary) {
                targets.push(primary.clone());
            }
            for ws in &targets {
                if self.read_workspace(ws)?.is_none() {
                    self.write_workspace(&WorkspaceRecord { name: ws.clone(), plugins: vec![] })?;
                }
                let mut f = self.read_sources(ws)?;
                if !f.sources.iter().any(|s| s.name == rec.name) {
                    f.sources.push(rec.clone());
                    self.write_sources(ws, &f)?;
                }
            }
            for i in mine.iter().filter(|i| bound_to(i).is_none()) {
                self.update_item(&i.slug, |now| {
                    let mut r = now?;
                    r.workspace = Some(WorkspaceBinding {
                        name: primary.clone(),
                        cwd: self.workspace_item_dir(&primary, &r.slug),
                        dirs: vec![],
                    });
                    Some(r)
                })?;
            }
            let to = self.root.join("legacy").join("sources").join(path.file_name().unwrap());
            fs::create_dir_all(to.parent().unwrap())?;
            if to.exists() {
                fs::remove_dir_all(&path)?;
            } else {
                fs::rename(&path, &to)?;
            }
        }
        let _ = fs::remove_dir(&dir); // only if empty
        Ok(())
    }

    /// Before workspaces held plugin instances, a workspace was one plugin (`workspace.json` had a
    /// `plugin` key). Move those to `legacy/workspaces/` and unbind the items that used them.
    fn move_legacy_workspaces(&self) -> io::Result<()> {
        let mut moved = Vec::new();
        for e in fs::read_dir(self.workspaces_dir())?.flatten() {
            let p = e.path();
            let legacy = fs::read(p.join("workspace.json"))
                .ok()
                .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
                .is_some_and(|v| v.get("plugin").is_some());
            if p.is_dir() && legacy {
                let to = self.root.join("legacy").join("workspaces").join(e.file_name());
                fs::create_dir_all(to.parent().unwrap())?;
                if !to.exists() {
                    fs::rename(&p, &to)?;
                    moved.push(e.file_name().to_string_lossy().to_string());
                }
            }
        }
        if moved.is_empty() {
            return Ok(());
        }
        for item in self.list_items()? {
            if item.workspace.as_ref().is_some_and(|b| moved.contains(&b.name)) {
                self.update_item(&item.slug, |now| {
                    let mut r = now?;
                    r.workspace = None;
                    Some(r)
                })?;
            }
        }
        Ok(())
    }

    /// Before source plugins, `sources/<id>/` held a source's program. Move such folders to
    /// `legacy/sources/` so `sources/` only holds source records.
    fn move_legacy_sources(&self) -> io::Result<()> {
        let dir = self.root.join("sources");
        let _ = fs::remove_file(dir.join("README.md"));
        let Ok(rd) = fs::read_dir(&dir) else { return Ok(()) };
        for e in rd.flatten() {
            let p = e.path();
            let is_record = fs::read(p.join("source.json"))
                .ok()
                .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
                .is_some_and(|v| v.get("plugin").is_some());
            if p.is_dir() && !is_record {
                let to = self.root.join("legacy").join("sources").join(e.file_name());
                fs::create_dir_all(to.parent().unwrap())?;
                if !to.exists() {
                    fs::rename(&p, &to)?;
                }
            }
        }
        Ok(())
    }

    pub fn source_plugins_dir(&self) -> PathBuf {
        self.root.join("source-plugins")
    }
    pub fn source_plugin_dir(&self, id: &str) -> PathBuf {
        self.source_plugins_dir().join(id)
    }
    pub fn item_dir(&self, slug: &str) -> PathBuf {
        self.root.join("items").join(slug)
    }
    pub fn workspace_plugins_dir(&self) -> PathBuf {
        self.root.join("workspace-plugins")
    }
    pub fn workspace_plugin_dir(&self, id: &str) -> PathBuf {
        self.workspace_plugins_dir().join(id)
    }
    pub fn workspaces_dir(&self) -> PathBuf {
        self.root.join("workspaces")
    }
    pub fn workspace_dir(&self, name: &str) -> PathBuf {
        self.workspaces_dir().join(name)
    }
    /// The item's data folder inside a workspace.
    pub fn workspace_item_dir(&self, ws: &str, slug: &str) -> PathBuf {
        self.workspace_dir(ws).join("items").join(slug)
    }

    pub fn plugin_dir(&self, kind: PluginKind, id: &str) -> PathBuf {
        match kind {
            PluginKind::Source => self.source_plugin_dir(id),
            PluginKind::Workspace => self.workspace_plugin_dir(id),
        }
    }
    fn enabled_file(&self, kind: PluginKind) -> PathBuf {
        self.root.join(match kind {
            PluginKind::Source => "enabled-source-plugins.json",
            PluginKind::Workspace => "enabled-plugins.json",
        })
    }

    /// Plugin id → folder hash at the time the user enabled it.
    pub fn enabled_of(&self, kind: PluginKind) -> io::Result<BTreeMap<String, String>> {
        read_json(&self.enabled_file(kind))
    }

    /// Record the plugin folder's current hash; it runs until any file in it changes.
    pub fn enable(&self, kind: PluginKind, id: &str) -> io::Result<()> {
        let mut e = self.enabled_of(kind)?;
        e.insert(id.to_string(), hash_dir(&self.plugin_dir(kind, id))?);
        write_json(&self.enabled_file(kind), &e)
    }

    pub fn disable(&self, kind: PluginKind, id: &str) -> io::Result<()> {
        let mut e = self.enabled_of(kind)?;
        e.remove(id);
        write_json(&self.enabled_file(kind), &e)
    }

    pub fn is_enabled_of(&self, kind: PluginKind, id: &str) -> io::Result<bool> {
        let Some(want) = self.enabled_of(kind)?.get(id).cloned() else {
            return Ok(false);
        };
        Ok(hash_dir(&self.plugin_dir(kind, id))? == want)
    }

    /// Workspace `ws`'s `sources.json` (empty if missing).
    pub fn read_sources(&self, ws: &str) -> io::Result<SourcesFile> {
        read_json(&self.workspace_dir(ws).join("sources.json"))
    }

    pub fn write_sources(&self, ws: &str, f: &SourcesFile) -> io::Result<()> {
        write_json(&self.workspace_dir(ws).join("sources.json"), f)
    }

    /// Source `name` in workspace `ws`.
    pub fn read_source(&self, ws: &str, name: &str) -> io::Result<Option<SourceRecord>> {
        Ok(self.read_sources(ws)?.sources.into_iter().find(|s| s.name == name))
    }

    /// Every source of every readable workspace, as (workspace, source), by workspace then name.
    /// An unreadable `sources.json` counts as no sources.
    pub fn list_sources(&self) -> io::Result<Vec<(String, SourceRecord)>> {
        let mut out = Vec::new();
        for w in self.list_workspaces()? {
            let mut s = self.read_sources(&w.name).map(|f| f.sources).unwrap_or_default();
            s.sort_by(|a, b| a.name.cmp(&b.name));
            out.extend(s.into_iter().map(|s| (w.name.clone(), s)));
        }
        Ok(out)
    }

    pub fn read_workspace(&self, name: &str) -> io::Result<Option<WorkspaceRecord>> {
        read_opt(&self.workspace_dir(name).join("workspace.json"))
    }

    pub fn write_workspace(&self, w: &WorkspaceRecord) -> io::Result<()> {
        write_json(&self.workspace_dir(&w.name).join("workspace.json"), w)
    }

    /// Every readable workspace, by name.
    pub fn list_workspaces(&self) -> io::Result<Vec<WorkspaceRecord>> {
        let mut out = Vec::new();
        let Ok(rd) = fs::read_dir(self.workspaces_dir()) else {
            return Ok(out);
        };
        for e in rd.flatten() {
            if let Ok(Some(w)) = self.read_workspace(&e.file_name().to_string_lossy()) {
                out.push(w);
            }
        }
        out.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(out)
    }

    pub fn read_item(&self, slug: &str) -> io::Result<Option<ItemRecord>> {
        let p = self.item_dir(slug).join("item.json");
        match fs::read(&p) {
            Ok(b) => serde_json::from_slice(&b)
                .map(Some)
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// Read-modify-write one item under a process-wide lock (and refresh its copy in its workspace), so sync and the UI never lose
    /// each other's changes. `f` gets the current record (if any) and returns what to store
    /// (`None` leaves the file alone). Returns what was stored.
    pub fn update_item(
        &self,
        slug: &str,
        f: impl FnOnce(Option<ItemRecord>) -> Option<ItemRecord>,
    ) -> io::Result<Option<ItemRecord>> {
        let _g = ITEM_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let next = f(self.read_item(slug)?);
        if let Some(n) = &next {
            self.write_item(n)?;
            // Keep the copy in the item's workspace in step. A failure here must not lose the
            // update itself; the next open mirrors again.
            if let Some(b) = &n.workspace {
                if self.workspace_dir(&b.name).is_dir() {
                    let _ = crate::workspace::mirror(self, &b.name, n);
                }
            }
        }
        Ok(next)
    }

    pub fn write_item(&self, item: &ItemRecord) -> io::Result<()> {
        write_json(&self.item_dir(&item.slug).join("item.json"), item)
    }

    /// Every readable item; unreadable folders are skipped.
    pub fn list_items(&self) -> io::Result<Vec<ItemRecord>> {
        let mut out = Vec::new();
        let dir = self.root.join("items");
        let Ok(rd) = fs::read_dir(&dir) else {
            return Ok(out);
        };
        for e in rd.flatten() {
            if let Ok(Some(i)) = self.read_item(&e.file_name().to_string_lossy()) {
                out.push(i);
            }
        }
        out.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        Ok(out)
    }
}
