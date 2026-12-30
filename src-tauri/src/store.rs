//! All Docket state lives as files under one root: `~/.docket/` by default, or `DOCKET_HOME`
//! (`npm run dev` uses `.docket-dev/` in the repo).
//!
//! The top of the root holds what's the user's: `dockets/`, `workspaces/` (see `workspace.rs`),
//! `agents/` (see `agent.rs`), `items/`, `source-plugins/`, `workspace-plugins/`, `.claude/skills/`
//! (Docket's default event skills, see `events.rs`) and `settings.json`. Docket's own files go in
//! `.internal/`:
//! - `bin/`: the hook scripts item sessions run, rewritten when a session opens.
//! - `sessions/`: the orchestrator's folder and Claude settings.
//! - `enabled-*.json`: plugin enable records, changed only by enabling a plugin, in Settings or by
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
//! On start, older layouts move forward:
//! - Files that were once at the top of the root move into `.internal/`. The old `bin/` stays until
//!   every item using it has been reopened, because a running session's hooks still point there.
//! - `workspaces/`, when it held dockets, becomes `dockets/`. `.internal/workspaces-moved` marks
//!   that done: a `workspaces/` from then on holds workspaces. It keeps a link to each docket from
//!   before (`workspaces/<docket>`), so git worktree links and running sessions still resolve.
//! - A docket's workspace plugin instances, agents and event skills move to `workspaces/` and
//!   `agents/` (`migrate.rs`).
//! - Each global source (`sources/<name>/source.json`) moves into the docket most of its items are
//!   bound to, or a new `default` docket. Its unbound items go there too, and a docket holding other
//!   items of that source gets its own copy. The old folders go to `legacy/sources/`.
//! - The source's copy of an item was `doc.md`; it is now `item.md`, in Docket's item folder and in
//!   the item's data folder. This runs once (`.internal/item-md` marks it done), so a later
//!   `doc.md` is never mistaken for the old copy.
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

/// The item state before Docket had its own status. Only read, to migrate old records.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum LegacyState {
    Open,
    ClosedAtSource,
    Done,
}

/// One queue record, stored as `items/<slug>/item.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", from = "RawItem")]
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
    /// it. `dirs` stay empty until the item is opened. Called `workspace` before dockets.
    #[serde(default, alias = "workspace")]
    pub docket: Option<DocketBinding>,
}

/// `item.json` as stored, old or new. Records from before Docket's own status have `state`.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawItem {
    slug: String,
    source: String,
    id: String,
    title: String,
    updated_at: String,
    #[serde(default)]
    tags: Tags,
    #[serde(default)]
    user_tags: Tags,
    #[serde(default)]
    payload: serde_json::Value,
    #[serde(default)]
    status: Option<Status>,
    #[serde(default)]
    source_state: Option<SourceState>,
    #[serde(default)]
    state: Option<LegacyState>,
    #[serde(default)]
    session: Option<String>,
    /// Called `workspace` before dockets.
    #[serde(default, alias = "workspace")]
    docket: Option<DocketBinding>,
}

impl From<RawItem> for ItemRecord {
    fn from(r: RawItem) -> Self {
        // Old states: an open item with a session was being worked on, else it was never looked at.
        // Closed at source only happened to items with a session.
        let (old_status, old_source) = match r.state {
            Some(LegacyState::Done) => (Status::Done, SourceState::Open),
            Some(LegacyState::ClosedAtSource) => (Status::InProgress, SourceState::Closed),
            _ if r.session.is_some() => (Status::InProgress, SourceState::Open),
            _ => (Status::Triage, SourceState::Open),
        };
        ItemRecord {
            slug: r.slug,
            source: r.source,
            id: r.id,
            title: r.title,
            updated_at: r.updated_at,
            tags: r.tags,
            user_tags: r.user_tags,
            payload: r.payload,
            status: r.status.unwrap_or(old_status),
            source_state: r.source_state.unwrap_or(old_source),
            session: r.session,
            docket: r.docket,
        }
    }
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
    /// Directories the workspace prepared for this item (e.g. a git worktree). Claude gets
    /// file access to them through `permissions.additionalDirectories`.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceStatus {
    Creating,
    Ready,
    Error,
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

/// `workspaces/<name>/workspace.json`: a repo and how Docket works in it (see `workspace.rs`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceRecord {
    /// Its id and folder name.
    pub name: String,
    /// What the user calls it, when that isn't `name` (see `names.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The workspace plugin that sets up its `checkout/`. `None`: no repo, only guidance and agents
    /// (what an edited docket without one became).
    #[serde(default)]
    pub plugin: Option<String>,
    #[serde(default)]
    pub config: BTreeMap<String, String>,
    pub status: WorkspaceStatus,
    #[serde(default)]
    pub error: Option<String>,
    /// Which agent handles each stage of an item's life, stage to agent name. A stage that isn't
    /// here gets the default (`workspace::stage_agent`).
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
        for d in ["source-plugins", "items", "workspace-plugins", INTERNAL] {
            fs::create_dir_all(self.root.join(d))?;
        }
        self.move_internal_files()?;
        self.move_legacy_sources()?;
        let moved = self.internal_dir().join("workspaces-moved");
        if !moved.exists() {
            self.move_legacy_workspaces()?;
            self.move_workspaces_to_dockets()?;
            write_atomic(&moved, b"")?;
        }
        fs::create_dir_all(self.dockets_dir())?;
        self.make_workspaces_dir()?;
        self.move_global_sources()?;
        self.rename_source_copies()?;
        self.rebuild_indexes()
    }

    /// The source's copy of an item was `doc.md`. Rename it to `item.md` in every item folder and
    /// data folder, once.
    fn rename_source_copies(&self) -> io::Result<()> {
        let done = self.internal_dir().join("item-md");
        if done.exists() {
            return Ok(());
        }
        let mut dirs: Vec<PathBuf> = Vec::new();
        let mut children = |p: PathBuf| {
            for e in fs::read_dir(p).into_iter().flatten().flatten() {
                if e.path().is_dir() {
                    dirs.push(e.path());
                }
            }
        };
        children(self.root.join("items"));
        for d in fs::read_dir(self.dockets_dir()).into_iter().flatten().flatten() {
            children(d.path().join("items"));
        }
        for dir in dirs {
            let (from, to) = (dir.join("doc.md"), dir.join(SOURCE_COPY));
            if from.is_file() && !to.exists() {
                fs::rename(from, to)?;
            }
        }
        write_atomic(&done, b"")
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

    /// Before dockets, the same folders were `workspaces/<name>/` with a `workspace.json`. Move the
    /// folder to `dockets/`, rename each record to `docket.json` and rewrite the paths items keep.
    /// `workspaces` stays behind as a link to `dockets`, so absolute paths recorded outside Docket
    /// (git's worktree links, the folders of Claude sessions already running) still resolve.
    fn move_workspaces_to_dockets(&self) -> io::Result<()> {
        let old = self.root.join("workspaces");
        let new = self.dockets_dir();
        match fs::symlink_metadata(&old) {
            Ok(m) if m.is_dir() => {}
            _ => return Ok(()), // nothing to move, or already the link
        }
        if new.exists() {
            if fs::read_dir(&new)?.next().is_some() {
                return Ok(()); // both hold dockets: leave them for the user rather than merge
            }
            fs::remove_dir(&new)?;
        }
        fs::rename(&old, &new)?;
        #[cfg(unix)]
        std::os::unix::fs::symlink("dockets", &old)?;
        for e in fs::read_dir(&new)?.flatten() {
            let (from, to) = (e.path().join("workspace.json"), e.path().join("docket.json"));
            if from.is_file() && !to.exists() {
                fs::rename(from, to)?;
            }
        }
        // Items keep absolute paths (some canonicalized); point them at `dockets/`.
        let olds: Vec<PathBuf> = [Some(old.clone()), self.root.canonicalize().ok().map(|r| r.join("workspaces"))]
            .into_iter()
            .flatten()
            .collect();
        let moved = |p: &Path| -> Option<PathBuf> {
            olds.iter().find_map(|o| p.strip_prefix(o).ok()).map(|rel| new.join(rel))
        };
        for item in self.list_items()? {
            let Some(b) = &item.docket else { continue };
            if moved(&b.cwd).is_none() && !b.dirs.iter().any(|d| moved(d).is_some()) {
                continue;
            }
            self.update_item(&item.slug, |now| {
                let mut r = now?;
                if let Some(b) = &mut r.docket {
                    b.cwd = moved(&b.cwd).unwrap_or(b.cwd.clone());
                    b.dirs = b.dirs.iter().map(|d| moved(d).unwrap_or(d.clone())).collect();
                }
                Some(r)
            })?;
        }
        Ok(())
    }

    /// `workspaces/` as a folder of workspaces. While it was a link to `dockets/`, paths recorded
    /// outside Docket went through it, so each docket of then keeps a link of its own in the folder.
    fn make_workspaces_dir(&self) -> io::Result<()> {
        let dir = self.workspaces_dir();
        if fs::symlink_metadata(&dir).is_ok_and(|m| m.file_type().is_symlink()) {
            fs::remove_file(&dir)?;
            fs::create_dir(&dir)?;
            #[cfg(unix)]
            for d in self.list_dockets()? {
                std::os::unix::fs::symlink(Path::new("../dockets").join(&d.name), dir.join(&d.name))?;
            }
        }
        fs::create_dir_all(dir)
    }

    /// Docket a source moves to when none of its items are in a docket yet.
    pub const DEFAULT_DOCKET: &'static str = "default";

    /// Before dockets owned sources, a source was `sources/<name>/source.json` and an item only
    /// got a workspace when it was opened. Move each source into the docket most of its items are
    /// bound to (else [`Self::DEFAULT_DOCKET`]) and put its unbound items in that docket. Items
    /// bound to other dockets stay there, and each of those dockets gets its own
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
                i.docket.as_ref().map(|b| b.name.clone()).filter(|w| self.read_docket(w).ok().flatten().is_some())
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
                .unwrap_or_else(|| Self::DEFAULT_DOCKET.to_string());
            let mut targets: Vec<String> = counts.keys().cloned().collect();
            if !targets.contains(&primary) {
                targets.push(primary.clone());
            }
            for ws in &targets {
                if self.read_docket(ws)?.is_none() {
                    self.write_docket(&DocketRecord { name: ws.clone(), title: None })?;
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
                    r.docket = Some(DocketBinding {
                        name: primary.clone(),
                        cwd: self.docket_item_dir(&primary, &r.slug),
                        dirs: vec![],
                        workspace: None,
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

    /// Docket's own files used to sit at the top of the root, next to the user's. Move the plugin
    /// enable records into `.internal/` (so enabled plugins stay enabled), drop `sessions/` (Docket
    /// writes it again when needed), and set aside files older versions left. The old `bin/` goes
    /// once no item's Claude settings use it: a running session read its hooks at start, and a
    /// missing hook script would block every prompt (exit 2). Opening an item rewrites its settings.
    fn move_internal_files(&self) -> io::Result<()> {
        for kind in [PluginKind::Source, PluginKind::Workspace] {
            let to = self.enabled_file(kind);
            let from = self.root.join(to.file_name().expect("file name"));
            if from.is_file() && !to.exists() {
                fs::rename(&from, &to)?;
            }
        }
        let sessions = self.root.join("sessions");
        if sessions.is_dir() {
            fs::remove_dir_all(sessions)?;
        }
        let bin = self.root.join("bin");
        if bin.is_dir() && !self.item_settings_mention(&bin)? {
            fs::remove_dir_all(bin)?;
        }
        for f in ["enabled.json", "add-source-settings.json", "enabled-plugins.json", "enabled-source-plugins.json"] {
            let p = self.root.join(f);
            if p.is_file() {
                let to = self.internal_dir().join("old").join(f);
                fs::create_dir_all(to.parent().unwrap())?;
                fs::rename(p, to)?;
            }
        }
        Ok(())
    }

    /// Before workspaces held plugin instances, a workspace was one plugin (`workspace.json` had a
    /// `plugin` key). Move those to `legacy/workspaces/` and unbind the items that used them.
    fn move_legacy_workspaces(&self) -> io::Result<()> {
        let mut moved = Vec::new();
        let Ok(rd) = fs::read_dir(self.root.join("workspaces")) else { return Ok(()) };
        for e in rd.flatten() {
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
            if item.docket.as_ref().is_some_and(|b| moved.contains(&b.name)) {
                self.update_item(&item.slug, |now| {
                    let mut r = now?;
                    r.docket = None;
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

    /// Whether any item's Claude settings (`items/<slug>/settings.json`) mention `path`.
    fn item_settings_mention(&self, path: &Path) -> io::Result<bool> {
        let needle = path.display().to_string();
        let Ok(rd) = fs::read_dir(self.root.join("items")) else { return Ok(false) };
        for e in rd.flatten() {
            if fs::read_to_string(e.path().join("settings.json")).is_ok_and(|s| s.contains(&needle)) {
                return Ok(true);
            }
        }
        Ok(false)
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

    pub fn read_workspace(&self, name: &str) -> io::Result<Option<WorkspaceRecord>> {
        if fs::symlink_metadata(self.workspace_dir(name)).is_ok_and(|m| m.file_type().is_symlink()) {
            return Ok(None); // a docket's folder, from when `workspaces` held them
        }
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

    pub fn plugin_dir(&self, kind: PluginKind, id: &str) -> PathBuf {
        match kind {
            PluginKind::Source => self.source_plugin_dir(id),
            PluginKind::Workspace => self.workspace_plugin_dir(id),
        }
    }
    pub fn enabled_file(&self, kind: PluginKind) -> PathBuf {
        self.internal_dir().join(match kind {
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

    /// Every readable docket, by name.
    /// What the user calls docket `name`; the name itself if it's gone.
    pub fn docket_label(&self, name: &str) -> String {
        self.read_docket(name).ok().flatten().map_or_else(|| name.to_string(), |d| d.label().to_string())
    }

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
    fn init_moves_docket_files_out_of_the_users_folder() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        fs::create_dir_all(root.join("bin")).unwrap();
        fs::write(root.join("bin/session_start.py"), "old").unwrap();
        fs::create_dir_all(root.join("sessions/settings")).unwrap();
        fs::write(root.join("sessions/settings.json"), "{}").unwrap();
        fs::write(root.join("enabled-plugins.json"), r#"{"git":"abc"}"#).unwrap();
        fs::write(root.join("enabled-source-plugins.json"), r#"{"github":"def"}"#).unwrap();
        fs::write(root.join("enabled.json"), "{}").unwrap();
        fs::write(root.join("add-source-settings.json"), "{}").unwrap();

        let store = Store::new(root);
        store.init().unwrap();

        // Enabled plugins stay enabled.
        assert_eq!(store.enabled_of(PluginKind::Workspace).unwrap().get("git").map(String::as_str), Some("abc"));
        assert_eq!(store.enabled_of(PluginKind::Source).unwrap().get("github").map(String::as_str), Some("def"));
        assert!(store.enabled_file(PluginKind::Source).starts_with(root.join(".internal")));
        for gone in ["bin", "sessions", "enabled-plugins.json", "enabled-source-plugins.json", "enabled.json", "add-source-settings.json"] {
            assert!(!root.join(gone).exists(), "{gone} still at the top");
        }
        assert!(root.join(".internal/old/enabled.json").exists());
        let mut top: Vec<String> = fs::read_dir(root).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into()).collect();
        top.sort();
        assert_eq!(top, [".internal", "dockets", "items", "source-plugins", "workspace-plugins", "workspaces"]);

        // Running again is harmless.
        store.init().unwrap();
        assert_eq!(store.enabled_of(PluginKind::Workspace).unwrap().len(), 1);
    }

    #[test]
    fn the_sources_copy_moves_from_doc_md_to_item_md_once() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        for d in ["items/s-1", "dockets/w/items/s-1", "items/s-2"] {
            fs::create_dir_all(root.join(d)).unwrap();
        }
        fs::write(root.join("items/s-1/doc.md"), "# old").unwrap();
        fs::write(root.join("dockets/w/items/s-1/doc.md"), "# old").unwrap();
        fs::write(root.join("items/s-2/doc.md"), "# stale").unwrap();
        fs::write(root.join("items/s-2/item.md"), "# new").unwrap();
        let store = Store::new(root);
        store.init().unwrap();

        assert_eq!(fs::read_to_string(root.join("items/s-1/item.md")).unwrap(), "# old");
        assert_eq!(fs::read_to_string(root.join("dockets/w/items/s-1/item.md")).unwrap(), "# old");
        assert!(!root.join("items/s-1/doc.md").exists());
        assert_eq!(fs::read_to_string(root.join("items/s-2/item.md")).unwrap(), "# new", "an existing item.md wins");

        // Once done, a new doc.md is left alone.
        fs::write(root.join("items/s-1/doc.md"), "# the item doc").unwrap();
        store.init().unwrap();
        assert!(root.join("items/s-1/doc.md").exists());
    }

    #[test]
    fn a_newer_record_in_internal_wins_over_a_stale_top_level_one() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        store.enable(PluginKind::Workspace, "git").unwrap_or(());
        fs::write(store.enabled_file(PluginKind::Workspace), r#"{"git":"new"}"#).unwrap();
        fs::write(t.path().join("enabled-plugins.json"), r#"{"git":"stale"}"#).unwrap();
        store.init().unwrap();
        assert_eq!(store.enabled_of(PluginKind::Workspace).unwrap()["git"], "new");
        assert!(t.path().join(".internal/old/enabled-plugins.json").exists());
    }

    #[test]
    fn old_bin_stays_while_an_item_session_still_uses_it() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        fs::create_dir_all(root.join("bin")).unwrap();
        fs::create_dir_all(root.join("items/s-1")).unwrap();
        let old = root.join("bin/selection_hook.py").display().to_string();
        fs::write(root.join("items/s-1/settings.json"), format!(r#"{{"hooks":{{"command":"python3 {old}"}}}}"#)).unwrap();
        let store = Store::new(root);
        store.init().unwrap();
        assert!(root.join("bin").is_dir(), "a running session's hooks still point here");
        // Reopening the item rewrites its settings with the new path; then the old folder goes.
        fs::write(root.join("items/s-1/settings.json"), "{}").unwrap();
        store.init().unwrap();
        assert!(!root.join("bin").exists());
    }
}
