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
}

impl ItemRecord {
    /// Source tags overlaid with user tags.
    pub fn effective_tags(&self) -> Tags {
        let mut t = self.tags.clone();
        t.extend(self.user_tags.clone());
        t
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub repos: BTreeMap<String, String>,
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
        for d in ["sources", "items", "worktrees"] {
            fs::create_dir_all(self.root.join(d))?;
        }
        Ok(())
    }

    pub fn sources_dir(&self) -> PathBuf {
        self.root.join("sources")
    }
    pub fn source_dir(&self, id: &str) -> PathBuf {
        self.sources_dir().join(id)
    }
    pub fn item_dir(&self, slug: &str) -> PathBuf {
        self.root.join("items").join(slug)
    }
    pub fn worktree_dir(&self, slug: &str) -> PathBuf {
        self.root.join("worktrees").join(slug)
    }

    pub fn config(&self) -> io::Result<Config> {
        read_json(&self.root.join("config.json"))
    }
    pub fn save_config(&self, c: &Config) -> io::Result<()> {
        write_json(&self.root.join("config.json"), c)
    }

    pub fn enabled(&self) -> io::Result<BTreeMap<String, String>> {
        read_json(&self.root.join("enabled.json"))
    }

    /// Record the source folder's current hash; it runs until any file in it changes.
    pub fn enable_source(&self, id: &str) -> io::Result<()> {
        let mut e = self.enabled()?;
        e.insert(id.to_string(), hash_dir(&self.source_dir(id))?);
        write_json(&self.root.join("enabled.json"), &e)
    }

    pub fn disable_source(&self, id: &str) -> io::Result<()> {
        let mut e = self.enabled()?;
        e.remove(id);
        write_json(&self.root.join("enabled.json"), &e)
    }

    pub fn is_enabled(&self, id: &str) -> io::Result<bool> {
        let Some(want) = self.enabled()?.get(id).cloned() else {
            return Ok(false);
        };
        Ok(hash_dir(&self.source_dir(id))? == want)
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

    /// Read-modify-write one item under a process-wide lock, so sync and the UI never lose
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
