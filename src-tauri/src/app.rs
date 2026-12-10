//! Tauri glue: shared state, commands, the sync timer and the file watcher.
use crate::hooks;
use crate::pty::Ptys;
use crate::session::{self, HerdrCli, Session};
use crate::source;
use crate::store::{Config, ItemRecord, ItemState, Store, Tags, write_atomic};
use crate::sync;
use crate::tools::Tools;
use portable_pty::CommandBuilder;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

pub const SELECTION_CAP: usize = 8000;

/// Bundled sources and the source contract, copied into `~/.docket/sources/` when missing.
const BUNDLED: &[(&str, &str)] = &[
    ("README.md", include_str!("../../sources/README.md")),
    ("github-prs/source.json", include_str!("../../sources/github-prs/source.json")),
    ("github-prs/source.py", include_str!("../../sources/github-prs/source.py")),
    ("github-prs/test_source.py", include_str!("../../sources/github-prs/test_source.py")),
];

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceStatus {
    pub last_sync: Option<u64>,
    pub last_error: Option<String>,
    pub last_report: Option<sync::SyncReport>,
}

pub struct Inner {
    pub store: Store,
    pub tools: Tools,
    pub ptys: Ptys,
    pub status: Mutex<HashMap<String, SourceStatus>>,
    last_run: Mutex<HashMap<String, Instant>>,
    sync_lock: Mutex<()>,
}

#[derive(Clone)]
pub struct AppState(pub Arc<Inner>);

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Slugs come from the UI; refuse anything that could leave `items/`.
pub fn check_slug(slug: &str) -> Result<(), String> {
    let ok = !slug.is_empty() && slug.len() <= 64 && slug.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-');
    if ok { Ok(()) } else { Err(format!("invalid item `{slug}`")) }
}

impl Inner {
    fn herdr(&self) -> HerdrCli {
        HerdrCli { tools: self.tools.clone(), session: None }
    }

    fn sync_one(&self, id: &str) {
        let _guard = self.sync_lock.lock().unwrap();
        let res = sync::sync(&self.store, id);
        self.last_run.lock().unwrap().insert(id.to_string(), Instant::now());
        let mut st = self.status.lock().unwrap();
        let s = st.entry(id.to_string()).or_default();
        s.last_sync = Some(now_secs());
        match res {
            Ok(r) => {
                s.last_error = if r.errors.is_empty() { None } else { Some(r.errors.join("\n")) };
                s.last_report = Some(r);
            }
            Err(e) => s.last_error = Some(e.to_string()),
        }
    }

    /// Run every enabled source whose interval has passed.
    fn sync_due(&self) {
        for (id, interval) in self.source_ids() {
            if !self.store.is_enabled(&id).unwrap_or(false) {
                continue;
            }
            let due = match self.last_run.lock().unwrap().get(&id) {
                None => true,
                Some(t) => t.elapsed() >= Duration::from_secs(interval),
            };
            if due {
                self.sync_one(&id);
            }
        }
    }

    fn source_ids(&self) -> Vec<(String, u64)> {
        let mut out = Vec::new();
        if let Ok(rd) = std::fs::read_dir(self.store.sources_dir()) {
            for e in rd.flatten() {
                if e.path().is_dir() {
                    if let Ok(m) = source::load_manifest(&e.path()) {
                        out.push((m.id, m.interval_seconds));
                    }
                }
            }
        }
        out.sort();
        out
    }
}

pub fn install_bundled(store: &Store) -> std::io::Result<()> {
    for (rel, body) in BUNDLED {
        let p = store.sources_dir().join(rel);
        if rel == &"README.md" || !p.exists() {
            write_atomic(&p, body.as_bytes())?;
        }
        #[cfg(unix)]
        if rel.ends_with("source.py") {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755));
        }
    }
    Ok(())
}

pub fn new_state() -> AppState {
    let store = Store::new(Store::default_root());
    store.init().expect("create ~/.docket");
    let _ = install_bundled(&store);
    AppState(Arc::new(Inner {
        store,
        tools: Tools::login(),
        ptys: Ptys::default(),
        status: Mutex::new(HashMap::new()),
        last_run: Mutex::new(HashMap::new()),
        sync_lock: Mutex::new(()),
    }))
}

/// Background work: sync on a timer, and tell the UI when files under ~/.docket change.
pub fn start_background(app: &AppHandle, state: AppState) {
    let s = state.clone();
    let h = app.clone();
    std::thread::spawn(move || {
        loop {
            s.0.sync_due();
            let _ = h.emit("sources-changed", ());
            std::thread::sleep(Duration::from_secs(15));
        }
    });

    use notify::{RecursiveMode, Watcher};
    let h = app.clone();
    let root = state.0.store.root.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        let mut items = false;
        let mut sources = false;
        for p in &ev.paths {
            if let Ok(rel) = p.strip_prefix(&root) {
                match rel.components().next().and_then(|c| c.as_os_str().to_str()) {
                    Some("items") => items = true,
                    Some("sources") | Some("enabled.json") => sources = true,
                    _ => {}
                }
            }
        }
        if items {
            let _ = h.emit("items-changed", ());
        }
        if sources {
            let _ = h.emit("sources-changed", ());
        }
    })
    .expect("file watcher");
    for d in ["items", "sources"] {
        let _ = watcher.watch(&state.0.store.root.join(d), RecursiveMode::Recursive);
    }
    let _ = watcher.watch(&state.0.store.root, RecursiveMode::NonRecursive);
    app.manage(Mutex::new(Some(watcher)));
}

// ---- Items ---------------------------------------------------------------

#[tauri::command]
pub fn list_items(state: State<AppState>) -> Result<Vec<ItemRecord>, String> {
    state.0.store.list_items().map_err(err)
}

#[derive(Serialize)]
pub struct DocTab {
    pub name: String,
    pub content: String,
}

/// `doc.md` first, then `notes/*.md` by name.
#[tauri::command]
pub fn read_docs(state: State<AppState>, slug: String) -> Result<Vec<DocTab>, String> {
    check_slug(&slug)?;
    let dir = state.0.store.item_dir(&slug);
    let mut tabs = vec![DocTab {
        name: "doc.md".into(),
        content: std::fs::read_to_string(dir.join("doc.md")).unwrap_or_default(),
    }];
    let mut notes: Vec<_> = std::fs::read_dir(dir.join("notes"))
        .map(|rd| rd.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "md")).collect())
        .unwrap_or_default();
    notes.sort();
    for p in notes {
        tabs.push(DocTab {
            name: format!("notes/{}", p.file_name().unwrap().to_string_lossy()),
            content: std::fs::read_to_string(&p).unwrap_or_default(),
        });
    }
    Ok(tabs)
}

#[tauri::command]
pub fn set_user_tags(state: State<AppState>, slug: String, tags: Tags) -> Result<(), String> {
    check_slug(&slug)?;
    let r = state.0.store.update_item(&slug, |now| {
        let mut r = now?;
        r.user_tags = tags;
        Some(r)
    });
    r.map_err(err)?.map(|_| ()).ok_or_else(|| "no such item".into())
}

#[tauri::command]
pub fn set_done(state: State<AppState>, slug: String, done: bool) -> Result<(), String> {
    check_slug(&slug)?;
    let r = state.0.store.update_item(&slug, |now| {
        let mut r = now?;
        r.state = if done { ItemState::Done } else { ItemState::Open };
        Some(r)
    });
    r.map_err(err)?.map(|_| ()).ok_or_else(|| "no such item".into())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Selection {
    pub doc: String,
    pub heading: Option<String>,
    pub text: String,
}

#[tauri::command]
pub fn save_selection(state: State<AppState>, slug: String, selection: Selection) -> Result<(), String> {
    check_slug(&slug)?;
    if selection.text.chars().count() > SELECTION_CAP + 200 {
        return Err("selection too long".into());
    }
    let p = state.0.store.item_dir(&slug).join("selection.json");
    write_atomic(&p, &serde_json::to_vec(&selection).map_err(err)?).map_err(err)
}

#[tauri::command]
pub fn read_selection(state: State<AppState>, slug: String) -> Option<Selection> {
    check_slug(&slug).ok()?;
    let p = state.0.store.item_dir(&slug).join("selection.json");
    serde_json::from_slice(&std::fs::read(p).ok()?).ok()
}

#[tauri::command]
pub fn clear_selection(state: State<AppState>, slug: String) -> Result<(), String> {
    check_slug(&slug)?;
    match std::fs::remove_file(state.0.store.item_dir(&slug).join("selection.json")) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(()),
    }
}

// ---- Sessions and terminals ----------------------------------------------

#[tauri::command]
pub async fn open_item(state: State<'_, AppState>, slug: String) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || session::open_item(&s.store, &s.tools, &s.herdr(), &slug).map_err(err))
        .await
        .map_err(err)?
}

/// Whether the item's Claude agent is alive in Herdr.
#[tauri::command]
pub async fn session_alive(state: State<'_, AppState>, slug: String) -> Result<bool, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use crate::session::Herdr;
        s.herdr().agent_exists(&session::agent_name(&slug))
    })
    .await
    .map_err(err)
}

/// Worktree if there is one, else the item folder.
fn item_cwd(store: &Store, slug: &str) -> std::path::PathBuf {
    let wt = store.worktree_dir(slug);
    if wt.join(".git").exists() { wt } else { store.item_dir(slug) }
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum TermKind {
    /// Attach to the item's Claude agent.
    Chat { slug: String },
    /// A plain login shell in the item's folder or worktree.
    Shell { slug: String },
    /// Attach to any named Herdr agent (the Add source session).
    Agent { agent: String },
}

#[tauri::command]
pub fn pty_spawn(
    app: AppHandle,
    state: State<AppState>,
    term: TermKind,
    cols: u16,
    rows: u16,
    on_data: Channel<String>,
) -> Result<u32, String> {
    if let TermKind::Chat { slug } | TermKind::Shell { slug } = &term {
        check_slug(slug)?;
    }
    let st = &state.0;
    let herdr = st.tools.which("herdr").unwrap_or_else(|| "herdr".into());
    let mut cmd = match &term {
        TermKind::Chat { slug } => {
            let mut c = CommandBuilder::new(&herdr);
            c.args(["agent", "attach", &session::agent_name(slug)]);
            c.cwd(st.store.item_dir(slug));
            c
        }
        TermKind::Agent { agent } => {
            let mut c = CommandBuilder::new(&herdr);
            c.args(["agent", "attach", agent]);
            c.cwd(st.store.sources_dir());
            c
        }
        TermKind::Shell { slug } => {
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
            let mut c = CommandBuilder::new(shell);
            c.arg("-l");
            c.cwd(item_cwd(&st.store, slug));
            c.env("DOCKET_ITEM", st.store.item_dir(slug));
            c
        }
    };
    cmd.env("PATH", &st.tools.path);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    let id_cell = Arc::new(Mutex::new(0u32));
    let idc = id_cell.clone();
    let id = st.ptys.spawn(
        cmd,
        cols,
        rows,
        move |s| {
            let _ = on_data.send(s);
        },
        move || {
            let _ = app.emit("pty-exit", *idc.lock().unwrap());
        },
    )?;
    *id_cell.lock().unwrap() = id;
    Ok(id)
}

#[tauri::command]
pub fn pty_write(state: State<AppState>, id: u32, data: String) -> Result<(), String> {
    state.0.ptys.write(id, &data)
}

#[tauri::command]
pub fn pty_resize(state: State<AppState>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    state.0.ptys.resize(id, cols, rows)
}

#[tauri::command]
pub fn pty_kill(state: State<AppState>, id: u32) {
    state.0.ptys.kill(id)
}

// ---- Sources and settings ------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    pub id: String,
    pub name: Option<String>,
    pub enabled: bool,
    /// Enabled once, then edited: needs review again.
    pub changed: bool,
    pub env: Vec<String>,
    pub interval_seconds: Option<u64>,
    pub manifest_error: Option<String>,
    pub status: SourceStatus,
}

#[tauri::command]
pub fn list_sources(state: State<AppState>) -> Result<Vec<SourceInfo>, String> {
    let st = &state.0;
    let enabled_map = st.store.enabled().map_err(err)?;
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(st.store.sources_dir()) else { return Ok(out) };
    for e in rd.flatten() {
        if !e.path().is_dir() {
            continue;
        }
        let id = e.file_name().to_string_lossy().to_string();
        let m = source::load_manifest(&e.path());
        let enabled = st.store.is_enabled(&id).unwrap_or(false);
        out.push(SourceInfo {
            changed: enabled_map.contains_key(&id) && !enabled,
            enabled,
            name: m.as_ref().ok().map(|m| m.name.clone()),
            env: m.as_ref().map(|m| m.env.clone()).unwrap_or_default(),
            interval_seconds: m.as_ref().ok().map(|m| m.interval_seconds),
            manifest_error: m.as_ref().err().map(err),
            status: st.status.lock().unwrap().get(&id).cloned().unwrap_or_default(),
            id,
        });
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

/// Every file in a source folder, for review before enabling.
#[tauri::command]
pub fn source_files(state: State<AppState>, id: String) -> Result<Vec<DocTab>, String> {
    if !source::valid_id(&id) {
        return Err("invalid source id".into());
    }
    let dir = state.0.store.source_dir(&id);
    let mut files = Vec::new();
    fn walk(base: &std::path::Path, d: &std::path::Path, out: &mut Vec<DocTab>) {
        let Ok(rd) = std::fs::read_dir(d) else { return };
        let mut es: Vec<_> = rd.flatten().collect();
        es.sort_by_key(|e| e.file_name());
        for e in es {
            let p = e.path();
            let name = e.file_name();
            if name == "__pycache__" || name == ".pytest_cache" || name == ".DS_Store" {
                continue;
            }
            if p.is_dir() {
                walk(base, &p, out);
            } else {
                let content = std::fs::read(&p)
                    .map(|b| String::from_utf8(b).unwrap_or_else(|_| "(binary file)".into()))
                    .unwrap_or_default();
                out.push(DocTab { name: p.strip_prefix(base).unwrap().display().to_string(), content });
            }
        }
    }
    walk(&dir, &dir, &mut files);
    Ok(files)
}

#[tauri::command]
pub fn enable_source(state: State<AppState>, id: String) -> Result<(), String> {
    source::load_manifest(&state.0.store.source_dir(&id)).map_err(err)?;
    state.0.store.enable_source(&id).map_err(err)
}

#[tauri::command]
pub fn disable_source(state: State<AppState>, id: String) -> Result<(), String> {
    state.0.store.disable_source(&id).map_err(err)
}

#[tauri::command]
pub async fn sync_now(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || s.sync_one(&id)).await.map_err(err)
}

#[tauri::command]
pub fn get_config(state: State<AppState>) -> Result<Config, String> {
    state.0.store.config().map_err(err)
}

#[tauri::command]
pub fn save_config(state: State<AppState>, config: Config) -> Result<(), String> {
    state.0.store.save_config(&config).map_err(err)
}

pub const ADD_SOURCE_AGENT: &str = "dk-add-source";

/// A Claude session in `sources/` for writing a new source. Reuses a live one.
#[tauri::command]
pub async fn open_add_source(state: State<'_, AppState>) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        use crate::session::Herdr;
        let herdr = s.herdr();
        herdr.ensure_server()?;
        if herdr.agent_exists(ADD_SOURCE_AGENT) {
            return Ok(ADD_SOURCE_AGENT.into());
        }
        install_bundled(&s.store).map_err(err)?;
        let dir = s.store.sources_dir();
        let settings = s.store.root.join("add-source-settings.json");
        let v = serde_json::json!({
            "permissions": { "defaultMode": "acceptEdits", "ask": hooks::ASK }
        });
        write_atomic(&settings, &serde_json::to_vec_pretty(&v).unwrap()).map_err(err)?;
        herdr.close_workspaces_labeled("add-source")?;
        let pane = herdr.create_workspace(&dir, "add-source", &[])?;
        let prompt = "Help me add a new Docket source. Read README.md here for the source contract and \
                      github-prs/ as the example. Ask me what the source should pull in, then create \
                      <id>/source.json and its script, and test the script's list, render and check commands.";
        herdr.start_agent(
            ADD_SOURCE_AGENT,
            &pane,
            &[
                "--settings".into(),
                settings.display().to_string(),
                "--remote-control".into(),
                "Docket: add a source".into(),
                prompt.into(),
            ],
        )?;
        Ok(ADD_SOURCE_AGENT.into())
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    /// Live, read-only: the bundled GitHub source through the real sync, in a temp store.
    /// Run with `cargo test --lib -- --ignored live_github`.
    #[test]
    #[ignore]
    fn live_github_prs_sync() {
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        store.init().unwrap();
        super::install_bundled(&store).unwrap();
        assert!(crate::sync::sync(&store, "github-prs").is_err(), "bundled source must start disabled");
        store.enable_source("github-prs").unwrap();
        let r = crate::sync::sync(&store, "github-prs").unwrap();
        assert!(r.errors.is_empty(), "{:?}", r.errors);
        let items = store.list_items().unwrap();
        assert_eq!(items.len(), r.added);
        let first = &items[0];
        let doc = std::fs::read_to_string(store.item_dir(&first.slug).join("doc.md")).unwrap();
        assert!(doc.starts_with("# "));
        eprintln!("synced {} PRs; newest: {} ({} bytes of doc)", r.added, first.title, doc.len());
        let again = crate::sync::sync(&store, "github-prs").unwrap();
        assert_eq!((again.added, again.updated), (0, 0));
    }

    #[test]
    fn slugs_cannot_escape() {
        assert!(super::check_slug("github-prs-0123456789ab").is_ok());
        for bad in ["", "../x", "a/b", "A", "x.md"] {
            assert!(super::check_slug(bad).is_err(), "{bad}");
        }
    }
}
