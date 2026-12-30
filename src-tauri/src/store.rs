//! All Docket state lives as files under one root: `~/.docket/` by default, or `DOCKET_HOME`
//! (`npm run dev` uses `.docket-dev/` in the repo).
//!
//! The top of the root holds what's the user's: `dockets/`, `workspaces/` (see `workspace.rs`),
//! `agents/` (see `agent.rs`), `items/`, `source-plugins/`, `.claude/skills/` (Docket's default event
//! skills, see `events.rs`) and `settings.json`. Docket's own files go in
//! `.internal/`:
//! - `bin/`: the hook scripts item sessions run, rewritten when a session opens.
//! - `sessions/`: the orchestrator's folder and Claude settings.
//! - `enabled-source-plugins.json`: plugin enable records, changed only by enabling a plugin, in Settings or by
//!   approving the orchestrator's `enable_plugin`.
//! - `tools/`: links to the programs set in `settings.json` (see `toolconfig.rs`).
//!
//! # Item status
//!
//! Every item has Docket's own [`Status`], kept apart from the source's state:
//!
//! | Status | Set by |
//! | --- | --- |
//! | `triage` | sync, when the item first arrives |
//! | `todo` | the user or a session, accepting it |
//! | `in_progress` | starting its Claude session (ending the session leaves it in progress) |
//! | `done` | the user or a session |
//! | `declined` | the user or a session: an archive the user can look through and revive from |
//!
//! When the source closes an item, it's marked closed at source and its status is left alone: the
//! user decides whether it's done or declined. Each docket's `items.json` indexes its items (slug,
//! title, status, source state, folder, tags) and is rewritten on every change.
//!
//! # Older layouts
//!
//! `.internal/layout` holds the number of the layout the folder is in ([`LAYOUT`]). On start, a folder
//! in an older one is renamed as a whole to `<root>-backup-<date>`, and Docket begins with an empty one:
//! nothing is converted, and nothing is deleted. A folder that a newer Docket made is refused, so
//! running an older build doesn't put it aside. Raise [`LAYOUT`] when stored files change in a way
//! older ones can't be read, and only then.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub type Tags = BTreeMap<String, String>;

/// The source's rendered copy of an item, in Docket's item folder and the item's data folder.
pub const SOURCE_COPY: &str = "item.md";

/// The folder under the root for Docket's own files.
pub const INTERNAL: &str = ".internal";

/// The layout this Docket reads and writes: see the module doc.
pub const LAYOUT: u32 = 2;

static ITEM_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Docket's own status for an item, kept apart from the source's. Sync sets `triage` on a new item
/// and opening a session sets `in_progress`; everything else is the user's or Claude's call (in the
/// app or through the MCP tools). Ending a session leaves it alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    /// New from the source; not looked at yet.
    Triage,
    /// Accepted: to be worked on.
    Todo,
    InProgress,
    Done,
    /// Archived without doing it. Kept, so it can be looked at and revived later.
    Declined,
}

impl Status {
    pub const ALL: [Status; 5] = [Status::Triage, Status::Todo, Status::InProgress, Status::Done, Status::Declined];

    pub fn as_str(self) -> &'static str {
        match self {
            Status::Triage => "triage",
            Status::Todo => "todo",
            Status::InProgress => "in_progress",
            Status::Done => "done",
            Status::Declined => "declined",
        }
    }

    pub fn parse(s: &str) -> Option<Status> {
        let s = s.trim().to_ascii_lowercase().replace(['-', ' '], "_");
        Status::ALL.into_iter().find(|x| x.as_str() == s)
    }

    /// Done or declined: out of the active queue.
    pub fn is_closed(self) -> bool {
        matches!(self, Status::Done | Status::Declined)
    }
}

/// What the source last said about the item. Sync sets it; it never changes [`Status`]. When the
/// source closes an item, Docket shows it and the user decides what to do.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceState {
    #[default]
    Open,
    Closed,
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
    /// Docket's own status.
    pub status: Status,
    /// Whether the source still has the item open.
    pub source_state: SourceState,
    /// Herdr agent name once a session has been opened for this item.
    #[serde(default)]
    pub session: Option<String>,
    /// The docket the item is in: set when its source (which belongs to that docket) first syncs
    /// it. `dirs` stay empty until the item is opened.
    #[serde(default)]
    pub docket: Option<DocketBinding>,
}

/// One line of a docket's `items.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocketEntry {
    pub slug: String,
    pub title: String,
    pub status: Status,
    pub source_state: SourceState,
    pub source: String,
    pub id: String,
    pub updated_at: String,
    #[serde(default)]
    pub session: Option<String>,
    /// The item's folder in the docket: notes, and a copy of `item.json` and `item.md`.
    pub dir: PathBuf,
    /// Source tags overlaid with the user's.
    #[serde(default)]
    pub tags: Tags,
}

/// `dockets/<name>/items.json`: an index of the docket's items, newest first. Docket rewrites
/// it whenever one of its items changes; it's for reading (by you, Claude or scripts), not editing.
/// Changes go through the app or its MCP tools.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DocketIndex {
    #[serde(default)]
    pub docket: String,
    #[serde(default)]
    pub items: Vec<DocketEntry>,
}

impl DocketEntry {
    pub fn of(item: &ItemRecord, dir: PathBuf) -> Self {
        DocketEntry {
            slug: item.slug.clone(),
            title: item.title.clone(),
            status: item.status,
            source_state: item.source_state,
            source: item.source.clone(),
            id: item.id.clone(),
            updated_at: item.updated_at.clone(),
            session: item.session.clone(),
            dir,
            tags: item.effective_tags(),
        }
    }
}


#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DocketBinding {
    pub name: String,
    /// The item's data folder in the docket, `dockets/<name>/items/<slug>/`, where Claude starts.
    pub cwd: PathBuf,
    /// Where the item is worked in while it's open: its git worktree, or its workspace's folder
    /// itself, which is the user's (`worktree.rs`). Claude gets file access to them through `permissions.additionalDirectories`.
    #[serde(default)]
    pub dirs: Vec<PathBuf>,
    /// The workspace the item was last worked in, set when it's opened. It holds while the item is
    /// open and once its source is gone; otherwise the source says (`workspace::of_item`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<String>,
}

impl ItemRecord {
    /// Source tags overlaid with user tags.
    pub fn effective_tags(&self) -> Tags {
        let mut t = self.tags.clone();
        t.extend(self.user_tags.clone());
        t
    }
}

/// A docket: a queue of work items, `dockets/<name>/`. Stored as `dockets/<name>/docket.json`. The
/// sources that fill it are in `sources.json` next to it ([`SourcesFile`]).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DocketRecord {
    /// Its id and folder name.
    pub name: String,
    /// What the user calls it, when that isn't `name` (see `names.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}

/// `dockets/<name>/sources.json`: what fills the docket. Names are unique within it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SourcesFile {
    #[serde(default)]
    pub sources: Vec<SourceRecord>,
}

/// `workspaces/<name>/workspace.json`: a folder of the user's and how Docket works in it (see `workspace.rs`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceRecord {
    /// Its id and folder name.
    pub name: String,
    /// What the user calls it, when that isn't `name` (see `names.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The user's folder that items are worked in, as a full path.
    pub folder: PathBuf,
    /// Which agent runs each kind of session, by session: today only `build` (`workspace::BUILD`), the
    /// one that works on the item.
    #[serde(default)]
    pub agents: BTreeMap<String, String>,
}

/// A queue source: one use of a source plugin, with settings. It belongs to one docket and is kept
/// in that docket's `sources.json`; its items go in that docket.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SourceRecord {
    /// Its id, unique within the docket.
    pub name: String,
    /// What the user calls it, when that isn't `name` (see `names.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub plugin: String,
    #[serde(default)]
    pub config: BTreeMap<String, String>,
    /// Paused sources don't sync; their items stay.
    #[serde(default)]
    pub paused: bool,
    /// The workspace its items are worked in. Sources in different dockets can share one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<String>,
}

impl DocketRecord {
    /// What to show the user.
    pub fn label(&self) -> &str {
        self.title.as_deref().unwrap_or(&self.name)
    }
}

impl WorkspaceRecord {
    /// What to show the user.
    pub fn label(&self) -> &str {
        self.title.as_deref().unwrap_or(&self.name)
    }
}

impl SourceRecord {
    /// What to show the user.
    pub fn label(&self) -> &str {
        self.title.as_deref().unwrap_or(&self.name)
    }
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

/// `YYYY-MM-DD` of a day counted from 1970-01-01, in UTC (Howard Hinnant's `civil_from_days`).
fn date(days: i64) -> String {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:04}-{m:02}-{:02}", yoe + era * 400 + i64::from(m <= 2), doy - (153 * mp + 2) / 5 + 1)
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

    /// Make the folder ready to use, first putting one in an older layout aside (see the module doc).
    /// Returns where that went.
    pub fn init(&self) -> io::Result<Option<PathBuf>> {
        let mark = self.internal_dir().join("layout");
        let layout = fs::read_to_string(&mark).ok().and_then(|t| t.trim().parse::<u32>().ok()).unwrap_or(0);
        if layout > LAYOUT {
            let msg = format!("{} was made by a newer version of Docket. Update Docket to use it.", self.root.display());
            return Err(io::Error::new(io::ErrorKind::Unsupported, msg));
        }
        // Only what Docket made: a folder of the user's that `DOCKET_HOME` names by mistake stays put.
        let ours = self.internal_dir().is_dir() || (self.root.join("items").is_dir() && self.root.join("source-plugins").is_dir());
        let backup = if layout < LAYOUT && ours { Some(self.set_aside()?) } else { None };
        for d in ["source-plugins", "items", "dockets", "workspaces", INTERNAL] {
            fs::create_dir_all(self.root.join(d))?;
        }
        write_atomic(&mark, format!("{LAYOUT}\n").as_bytes())?;
        self.rebuild_indexes()?;
        Ok(backup)
    }

    /// Rename the whole folder to `<root>-backup-<date>`.
    fn set_aside(&self) -> io::Result<PathBuf> {
        let name = self.root.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let days = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() / 86400);
        let base = format!("{name}-backup-{}", date(days as i64));
        let names = std::iter::once(base.clone()).chain((2..).map(|n| format!("{base}-{n}")));
        let to = names.map(|n| self.root.with_file_name(n)).find(|p| fs::symlink_metadata(p).is_err()).expect("a free name");
        fs::rename(&self.root, &to)?;
        Ok(to)
    }

    /// Rewrite every docket's `items.json` from the item records.
    pub fn rebuild_indexes(&self) -> io::Result<()> {
        let _g = ITEM_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let items = self.list_items()?;
        for w in self.list_dockets()? {
            let entries = items
                .iter()
                .filter(|i| i.docket.as_ref().is_some_and(|b| b.name == w.name))
                .map(|i| DocketEntry::of(i, self.docket_item_dir(&w.name, &i.slug)))
                .collect();
            self.write_index(&w.name, entries)?;
        }
        Ok(())
    }

    pub fn index_path(&self, ws: &str) -> PathBuf {
        self.docket_dir(ws).join("items.json")
    }

    /// Docket `ws`'s `items.json` (empty if missing).
    pub fn read_index(&self, ws: &str) -> io::Result<DocketIndex> {
        read_json(&self.index_path(ws))
    }

    fn write_index(&self, ws: &str, mut items: Vec<DocketEntry>) -> io::Result<()> {
        items.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then(a.slug.cmp(&b.slug)));
        write_json(&self.index_path(ws), &DocketIndex { docket: ws.into(), items })
    }

    /// Put one item's line in its docket's `items.json`.
    fn index_upsert(&self, ws: &str, item: &ItemRecord) -> io::Result<()> {
        let mut items = self.read_index(ws).map(|i| i.items).unwrap_or_default();
        items.retain(|e| e.slug != item.slug);
        items.push(DocketEntry::of(item, self.docket_item_dir(ws, &item.slug)));
        self.write_index(ws, items)
    }

    /// Docket's own files, hidden from the user: hook scripts, session settings, plugin enable
    /// records. Inside the root (not the app's data folder) so `DOCKET_HOME` keeps a dev store apart.
    pub fn internal_dir(&self) -> PathBuf {
        self.root.join(INTERNAL)
    }
    /// Hook scripts that item sessions run.
    pub fn bin_dir(&self) -> PathBuf {
        self.internal_dir().join("bin")
    }
    /// The orchestrator's folder and Claude settings.
    pub fn sessions_dir(&self) -> PathBuf {
        self.internal_dir().join("sessions")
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
    pub fn workspaces_dir(&self) -> PathBuf {
        self.root.join("workspaces")
    }
    pub fn workspace_dir(&self, name: &str) -> PathBuf {
        self.workspaces_dir().join(name)
    }

    pub fn read_workspace(&self, name: &str) -> io::Result<Option<WorkspaceRecord>> {
        read_opt(&self.workspace_dir(name).join("workspace.json"))
    }

    pub fn write_workspace(&self, rec: &WorkspaceRecord) -> io::Result<()> {
        write_json(&self.workspace_dir(&rec.name).join("workspace.json"), rec)
    }

    /// Every readable workspace, by name.
    pub fn list_workspaces(&self) -> io::Result<Vec<WorkspaceRecord>> {
        let mut out: Vec<WorkspaceRecord> = fs::read_dir(self.workspaces_dir())
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| self.read_workspace(e.file_name().to_str()?).ok().flatten())
            .collect();
        out.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(out)
    }

    pub fn dockets_dir(&self) -> PathBuf {
        self.root.join("dockets")
    }
    pub fn docket_dir(&self, name: &str) -> PathBuf {
        self.dockets_dir().join(name)
    }
    /// The item's data folder inside a docket.
    pub fn docket_item_dir(&self, ws: &str, slug: &str) -> PathBuf {
        self.docket_dir(ws).join("items").join(slug)
    }

    pub fn enabled_file(&self) -> PathBuf {
        self.internal_dir().join("enabled-source-plugins.json")
    }

    /// Plugin id → folder hash at the time the user enabled it.
    pub fn enabled(&self) -> io::Result<BTreeMap<String, String>> {
        read_json(&self.enabled_file())
    }

    /// Record the plugin folder's current hash; it runs until any file in it changes.
    pub fn enable(&self, id: &str) -> io::Result<()> {
        let mut e = self.enabled()?;
        e.insert(id.to_string(), hash_dir(&self.source_plugin_dir(id))?);
        write_json(&self.enabled_file(), &e)
    }

    pub fn disable(&self, id: &str) -> io::Result<()> {
        let mut e = self.enabled()?;
        e.remove(id);
        write_json(&self.enabled_file(), &e)
    }

    pub fn is_enabled(&self, id: &str) -> io::Result<bool> {
        let Some(want) = self.enabled()?.get(id).cloned() else {
            return Ok(false);
        };
        Ok(hash_dir(&self.source_plugin_dir(id))? == want)
    }

    /// Workspace `ws`'s `sources.json` (empty if missing).
    pub fn read_sources(&self, ws: &str) -> io::Result<SourcesFile> {
        read_json(&self.docket_dir(ws).join("sources.json"))
    }

    pub fn write_sources(&self, ws: &str, f: &SourcesFile) -> io::Result<()> {
        write_json(&self.docket_dir(ws).join("sources.json"), f)
    }

    /// Source `name` in docket `ws`.
    pub fn read_source(&self, ws: &str, name: &str) -> io::Result<Option<SourceRecord>> {
        Ok(self.read_sources(ws)?.sources.into_iter().find(|s| s.name == name))
    }

    /// Every source of every readable docket, as (docket, source), by docket then name.
    /// An unreadable `sources.json` counts as no sources.
    pub fn list_sources(&self) -> io::Result<Vec<(String, SourceRecord)>> {
        let mut out = Vec::new();
        for w in self.list_dockets()? {
            let mut s = self.read_sources(&w.name).map(|f| f.sources).unwrap_or_default();
            s.sort_by(|a, b| a.name.cmp(&b.name));
            out.extend(s.into_iter().map(|s| (w.name.clone(), s)));
        }
        Ok(out)
    }

    pub fn read_docket(&self, name: &str) -> io::Result<Option<DocketRecord>> {
        read_opt(&self.docket_dir(name).join("docket.json"))
    }

    pub fn write_docket(&self, w: &DocketRecord) -> io::Result<()> {
        write_json(&self.docket_dir(&w.name).join("docket.json"), w)
    }

    /// What the user calls docket `name`; the name itself if it's gone.
    pub fn docket_label(&self, name: &str) -> String {
        self.read_docket(name).ok().flatten().map_or_else(|| name.to_string(), |d| d.label().to_string())
    }

    /// Every readable docket, by name.
    pub fn list_dockets(&self) -> io::Result<Vec<DocketRecord>> {
        let mut out = Vec::new();
        let Ok(rd) = fs::read_dir(self.dockets_dir()) else {
            return Ok(out);
        };
        for e in rd.flatten() {
            if let Ok(Some(w)) = self.read_docket(&e.file_name().to_string_lossy()) {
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

    /// Read-modify-write one item under a process-wide lock, so sync, the UI and Claude sessions (whose
    /// MCP tool calls run in the app) never lose each other's changes. Also refreshes the item's copy
    /// in its docket and its line in the docket's `items.json`. `f` gets the current record
    /// (if any) and returns what to store (`None` leaves the file alone). Returns what was stored.
    pub fn update_item(
        &self,
        slug: &str,
        f: impl FnOnce(Option<ItemRecord>) -> Option<ItemRecord>,
    ) -> io::Result<Option<ItemRecord>> {
        let _g = ITEM_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let next = f(self.read_item(slug)?);
        if let Some(n) = &next {
            self.write_item(n)?;
            // Keep the copy and the index in the item's docket in step. A failure here must not
            // lose the update itself; the next update or start fixes them.
            if let Some(b) = &n.docket {
                if self.docket_dir(&b.name).is_dir() {
                    let _ = crate::docket::mirror(self, &b.name, n);
                    let _ = self.index_upsert(&b.name, n);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_older_layout_is_put_aside_whole_and_docket_starts_empty() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path().join("docket");
        let store = Store::new(&root);
        fs::create_dir_all(root.join(INTERNAL)).unwrap();
        fs::create_dir_all(root.join("dockets/web/items")).unwrap();
        fs::write(root.join("dockets/web/docket.json"), r#"{"name":"web"}"#).unwrap();
        let backup = store.init().unwrap().unwrap();
        assert!(backup.file_name().unwrap().to_str().unwrap().starts_with("docket-backup-20"), "{}", backup.display());
        assert_eq!(fs::read_to_string(backup.join("dockets/web/docket.json")).unwrap(), r#"{"name":"web"}"#);
        assert!(store.list_dockets().unwrap().is_empty());

        // The current one is left alone.
        crate::docket::create(&store, "ops").unwrap();
        assert_eq!(store.init().unwrap(), None);
        assert_eq!(store.list_dockets().unwrap().len(), 1);
        // A second one on the same day gets a name of its own, and one from the future is refused.
        fs::write(root.join(INTERNAL).join("layout"), "1").unwrap();
        assert_eq!(store.init().unwrap().unwrap(), backup.with_file_name(format!("{}-2", backup.file_name().unwrap().to_str().unwrap())));
        fs::write(root.join(INTERNAL).join("layout"), "999").unwrap();
        assert!(store.init().unwrap_err().to_string().contains("newer version"));
        assert!(root.is_dir());
    }

    #[test]
    fn a_folder_that_isnt_dockets_is_never_moved() {
        let t = tempfile::tempdir().unwrap();
        fs::write(t.path().join("mine.txt"), "x").unwrap();
        fs::create_dir(t.path().join("workspaces")).unwrap();
        assert_eq!(Store::new(t.path()).init().unwrap(), None);
        assert!(t.path().join("mine.txt").exists());
    }

    #[test]
    fn dates_are_calendar_dates() {
        for (d, want) in [(0, "1970-01-01"), (59, "1970-03-01"), (11_016, "2000-02-29"), (20_816, "2026-12-29")] {
            assert_eq!(date(d), want);
        }
    }
}
