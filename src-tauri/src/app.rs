//! Tauri glue: shared state, commands, the sync timer and the file watcher.
use crate::pty::Ptys;
use crate::session::{self, HerdrCli, Session};
use crate::source;
use crate::plugin;
use crate::store::{ItemRecord, ItemState, PluginKind, SourceRecord, Store, Tags, WorkspaceRecord, write_atomic};
use crate::sync;
use crate::tools::Tools;
use crate::workspace;
use portable_pty::CommandBuilder;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

pub const SELECTION_CAP: usize = 8000;

/// Bundled source plugins and their contract, copied into `~/.docket/source-plugins/` when missing.
const BUNDLED: &[(&str, &str)] = &[
    ("README.md", include_str!("../../source-plugins/README.md")),
    ("github/plugin.json", include_str!("../../source-plugins/github/plugin.json")),
    ("github/plugin.py", include_str!("../../source-plugins/github/plugin.py")),
    ("github/test_plugin.py", include_str!("../../source-plugins/github/test_plugin.py")),
];

/// Bundled workspace plugins and their contract, copied into `~/.docket/workspace-plugins/`.
const BUNDLED_PLUGINS: &[(&str, &str)] = &[
    ("README.md", include_str!("../../workspace-plugins/README.md")),
    ("git/plugin.json", include_str!("../../workspace-plugins/git/plugin.json")),
    ("git/plugin.py", include_str!("../../workspace-plugins/git/plugin.py")),
    ("git/test_plugin.py", include_str!("../../workspace-plugins/git/test_plugin.py")),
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
    pub fn new(store: Store, tools: Tools) -> Self {
        Inner {
            store,
            tools,
            ptys: Ptys::default(),
            status: Mutex::new(HashMap::new()),
            last_run: Mutex::new(HashMap::new()),
            sync_lock: Mutex::new(()),
        }
    }

    fn herdr(&self) -> HerdrCli {
        HerdrCli { tools: self.tools.clone(), session: session::session_from_env() }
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

    /// Run every source whose plugin is enabled and whose interval has passed.
    fn sync_due(&self) {
        for (id, interval) in self.source_ids() {
            let due = match self.last_run.lock().unwrap().get(&id) {
                None => true,
                Some(t) => t.elapsed() >= Duration::from_secs(interval),
            };
            if due {
                self.sync_one(&id);
            }
        }
    }

    /// Runnable sources (not paused, plugin enabled) and their plugin's interval.
    fn source_ids(&self) -> Vec<(String, u64)> {
        let mut out = Vec::new();
        for r in self.store.list_sources().unwrap_or_default() {
            if r.paused || !self.store.is_enabled_of(PluginKind::Source, &r.plugin).unwrap_or(false) {
                continue;
            }
            if let Ok(m) = source::load_manifest(&self.store.source_plugin_dir(&r.plugin)) {
                out.push((r.name, m.interval_seconds.unwrap_or(300)));
            }
        }
        out
    }
}

/// Copy bundled sources and workspace plugins in when missing; READMEs are always refreshed.
pub fn install_bundled(store: &Store) -> std::io::Result<()> {
    for (root, files) in [(store.source_plugins_dir(), BUNDLED), (store.workspace_plugins_dir(), BUNDLED_PLUGINS)] {
        for (rel, body) in files {
            let p = root.join(rel);
            if rel == &"README.md" || !p.exists() {
                write_atomic(&p, body.as_bytes())?;
            }
            #[cfg(unix)]
            if rel.ends_with("plugin.py") {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755));
            }
        }
    }
    Ok(())
}

pub fn new_state() -> AppState {
    let store = Store::new(Store::default_root());
    store.init().expect("create ~/.docket");
    let _ = install_bundled(&store);
    AppState(Arc::new(Inner::new(store, Tools::login())))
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
        let mut workspaces = false;
        for p in &ev.paths {
            if let Ok(rel) = p.strip_prefix(&root) {
                let mut comps = rel.components().map(|c| c.as_os_str().to_str().unwrap_or(""));
                match comps.next() {
                    Some("items") => items = true,
                    Some("sources") | Some("source-plugins") | Some("enabled-source-plugins.json") => sources = true,
                    Some("workspace-plugins") | Some("enabled-plugins.json") => workspaces = true,
                    // workspace.json, and notes in item folders (the viewer shows them). The rest is
                    // clones and worktrees, which change a lot.
                    Some("workspaces") => match comps.nth(1) {
                        Some("workspace.json") => workspaces = true,
                        Some("items") => items |= comps.nth(1) == Some("notes"),
                        _ => {}
                    },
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
        if workspaces {
            let _ = h.emit("workspaces-changed", ());
        }
    })
    .expect("file watcher");
    for d in ["items", "sources", "source-plugins", "workspace-plugins", "workspaces"] {
        let _ = watcher.watch(&state.0.store.root.join(d), RecursiveMode::Recursive);
    }
    let _ = watcher.watch(&state.0.store.root, RecursiveMode::NonRecursive);
    app.manage(Mutex::new(Some(watcher)));

    // Claude sessions change the docket through this (see `mcp`).
    if let Err(e) = crate::mcp::serve(state.0.clone()) {
        eprintln!("docket mcp: {e}");
    }
}

// ---- Operations shared by the UI and Claude sessions ----------------------
//
// The Tauri commands below and the MCP tools (`mcp.rs`) both go through these, so the same checks
// and locks apply whoever makes the change.

impl Inner {
    pub fn set_user_tags(&self, slug: &str, tags: Tags) -> Result<ItemRecord, String> {
        self.patch_item(slug, |r| r.user_tags = tags)
    }

    /// Change some user tags and leave the rest, under the item lock: two sessions tagging the
    /// same item at once both keep their tags.
    pub fn patch_user_tags(&self, slug: &str, set: &Tags, remove: &[String]) -> Result<ItemRecord, String> {
        for (k, _) in set {
            if k.trim().is_empty() {
                return Err("tag names can't be empty".into());
            }
        }
        self.patch_item(slug, |r| {
            for k in remove {
                r.user_tags.remove(k);
            }
            r.user_tags.extend(set.iter().map(|(k, v)| (k.trim().to_string(), v.clone())));
        })
    }

    pub fn set_done(&self, slug: &str, done: bool) -> Result<ItemRecord, String> {
        self.patch_item(slug, |r| r.state = if done { ItemState::Done } else { ItemState::Open })
    }

    fn patch_item(&self, slug: &str, f: impl FnOnce(&mut ItemRecord)) -> Result<ItemRecord, String> {
        check_slug(slug)?;
        let r = self.store.update_item(slug, |now| {
            let mut r = now?;
            f(&mut r);
            Some(r)
        });
        r.map_err(err)?.ok_or_else(|| format!("no item `{slug}`"))
    }

    pub fn source_infos(&self) -> Result<Vec<SourceInfo>, String> {
        let mut out = Vec::new();
        for record in self.store.list_sources().map_err(err)? {
            let m = source::load_manifest(&self.store.source_plugin_dir(&record.plugin)).ok();
            out.push(SourceInfo {
                plugin_ready: m.is_some() && self.store.is_enabled_of(PluginKind::Source, &record.plugin).unwrap_or(false),
                interval_seconds: m.and_then(|m| m.interval_seconds),
                status: self.status.lock().unwrap().get(&record.name).cloned().unwrap_or_default(),
                record,
            });
        }
        Ok(out)
    }

    /// Make a source from an enabled source plugin, then sync it in the background.
    pub fn create_source(self: &Arc<Self>, name: &str, plugin: &str, config: &BTreeMap<String, String>) -> Result<SourceRecord, String> {
        check_id(name)?;
        check_id(plugin)?;
        if self.store.source_dir(name).exists() {
            return Err(format!("source `{name}` already exists"));
        }
        let m = source::load_manifest(&self.store.source_plugin_dir(plugin)).map_err(err)?;
        if !self.store.is_enabled_of(PluginKind::Source, plugin).map_err(err)? {
            return Err(format!("source plugin `{plugin}` is not enabled"));
        }
        let config = plugin::normalize_config(&m, config)?;
        let rec = SourceRecord { name: name.into(), plugin: plugin.into(), config, paused: false };
        let mut taken = false;
        self.store
            .update_source(name, |now| {
                taken = now.is_some();
                if taken { None } else { Some(rec.clone()) }
            })
            .map_err(err)?;
        if taken {
            return Err(format!("source `{name}` already exists"));
        }
        let s = self.clone();
        let n = name.to_string();
        std::thread::spawn(move || s.sync_one(&n));
        Ok(rec)
    }

    /// Change some of a source's settings; the whole result is checked against its plugin.
    pub fn update_source_config(&self, name: &str, set: &BTreeMap<String, String>) -> Result<SourceRecord, String> {
        check_id(name)?;
        let mut bad = None;
        let r = self.store.update_source(name, |now| {
            let mut r = now?;
            let mut config = r.config.clone();
            config.extend(set.clone());
            let checked = source::load_manifest(&self.store.source_plugin_dir(&r.plugin))
                .map_err(err)
                .and_then(|m| plugin::normalize_config(&m, &config));
            match checked {
                Ok(c) => {
                    r.config = c;
                    Some(r)
                }
                Err(e) => {
                    bad = Some(e);
                    None
                }
            }
        });
        if let Some(e) = bad {
            return Err(e);
        }
        r.map_err(err)?.ok_or_else(|| format!("no source `{name}`"))
    }

    pub fn set_source_paused(&self, name: &str, paused: bool) -> Result<SourceRecord, String> {
        check_id(name)?;
        let r = self.store.update_source(name, |now| {
            let mut r = now?;
            r.paused = paused;
            Some(r)
        });
        r.map_err(err)?.ok_or_else(|| format!("no source `{name}`"))
    }

    /// Remove a source. Its items stay in the queue.
    pub fn delete_source(&self, name: &str) -> Result<(), String> {
        check_id(name)?;
        if !self.store.delete_source(name).map_err(err)? {
            return Err(format!("no source `{name}`"));
        }
        self.status.lock().unwrap().remove(name);
        Ok(())
    }

    pub fn plugin_infos(&self, kind: PluginKind) -> Result<Vec<PluginInfo>, String> {
        let st = &self.store;
        let enabled_map = st.enabled_of(kind).map_err(err)?;
        let root = match kind {
            PluginKind::Source => st.source_plugins_dir(),
            PluginKind::Workspace => st.workspace_plugins_dir(),
        };
        let mut out = Vec::new();
        let Ok(rd) = std::fs::read_dir(root) else { return Ok(out) };
        for e in rd.flatten() {
            if !e.path().is_dir() {
                continue;
            }
            let id = e.file_name().to_string_lossy().to_string();
            let m = load_kind_manifest(st, kind, &id);
            let enabled = st.is_enabled_of(kind, &id).unwrap_or(false);
            out.push(PluginInfo {
                changed: enabled_map.contains_key(&id) && !enabled,
                enabled,
                name: m.as_ref().ok().map(|m| m.name.clone()),
                env: m.as_ref().map(|m| m.env.clone()).unwrap_or_default(),
                config: m.as_ref().map(|m| m.config.clone()).unwrap_or_default(),
                interval_seconds: m.as_ref().ok().and_then(|m| m.interval_seconds),
                manifest_error: m.as_ref().err().cloned(),
                id,
            });
        }
        out.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(out)
    }

    /// Check and record a plugin instance, then run its (slow) `add` in the background. Progress
    /// shows up in `workspace.json` and the `workspaces-changed` event.
    pub fn add_workspace_plugin(
        self: &Arc<Self>,
        ws: &str,
        name: &str,
        plugin: &str,
        config: BTreeMap<String, String>,
    ) -> Result<(), String> {
        check_names(ws, name)?;
        workspace::begin_add(&self.store, ws, name, plugin, config).map_err(err)?;
        let (s, ws, name) = (self.clone(), ws.to_string(), name.to_string());
        std::thread::spawn(move || {
            let _ = workspace::add(&s.store, &ws, &name);
        });
        Ok(())
    }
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

/// `doc.md` first, then `notes/*.md` by name. Notes come from the item's folder in its workspace
/// once it has one.
#[tauri::command]
pub fn read_docs(state: State<AppState>, slug: String) -> Result<Vec<DocTab>, String> {
    check_slug(&slug)?;
    let dir = state.0.store.item_dir(&slug);
    let mut tabs = vec![DocTab {
        name: "doc.md".into(),
        content: std::fs::read_to_string(dir.join("doc.md")).unwrap_or_default(),
    }];
    let notes_dir = item_cwd(&state.0.store, &slug).join("notes");
    let mut notes: Vec<_> = std::fs::read_dir(notes_dir)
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
    state.0.set_user_tags(&slug, tags).map(|_| ())
}

#[tauri::command]
pub fn set_done(state: State<AppState>, slug: String, done: bool) -> Result<(), String> {
    state.0.set_done(&slug, done).map(|_| ())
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
pub async fn open_item(state: State<'_, AppState>, slug: String, workspace: Option<String>) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        session::open_item(&s.store, &s.tools, &s.herdr(), &slug, workspace.as_deref()).map_err(err)
    })
        .await
        .map_err(err)?
}

/// End the item's Claude session, release its workspace directories and unbind it. Returns the
/// plugins' release failures; then the item stays bound unless `force`.
#[tauri::command]
pub async fn close_item(state: State<'_, AppState>, slug: String, force: Option<bool>) -> Result<Vec<String>, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let force = force.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || session::close_item(&s.store, &s.herdr(), &slug, force).map_err(err))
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

/// The item's data folder in its workspace once it has one, else Docket's item folder.
fn item_cwd(store: &Store, slug: &str) -> std::path::PathBuf {
    match store.read_item(slug).ok().flatten().and_then(|i| i.workspace) {
        Some(b) if b.cwd.is_dir() => b.cwd,
        _ => store.item_dir(slug),
    }
}

/// A folder the file explorer shows for an item.
#[derive(Debug, Serialize, PartialEq)]
pub struct Root {
    pub label: String,
    pub path: std::path::PathBuf,
}

/// What Claude can see for an item: its data folder, then each directory its workspace's plugins
/// prepared, labelled by their path inside the workspace (e.g. `code/worktrees/<slug>`).
pub fn item_roots_of(store: &Store, slug: &str) -> Result<Vec<Root>, String> {
    check_slug(slug)?;
    let item = store.read_item(slug).map_err(err)?.ok_or("no such item")?;
    let mut roots = vec![Root { label: "Item".into(), path: item_cwd(store, slug) }];
    if let Some(b) = item.workspace {
        let ws = store.workspace_dir(&b.name).canonicalize().unwrap_or_else(|_| store.workspace_dir(&b.name));
        for d in b.dirs.into_iter().filter(|d| d.is_dir()) {
            let label = d.strip_prefix(&ws).map(|r| r.display().to_string()).unwrap_or_else(|_| d.display().to_string());
            roots.push(Root { label, path: d });
        }
    }
    Ok(roots)
}

/// The explorer's roots for an item. Also lets the webview's file access (the fs plugin, which
/// has no static scope) reach them, so it can read and write only folders of items you opened.
#[tauri::command]
pub fn item_roots(app: AppHandle, state: State<AppState>, slug: String) -> Result<Vec<Root>, String> {
    use tauri_plugin_fs::FsExt;
    let roots = item_roots_of(&state.0.store, &slug)?;
    for r in &roots {
        app.fs_scope().allow_directory(&r.path, true).map_err(err)?;
    }
    Ok(roots)
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum TermKind {
    /// Attach to the item's Claude agent.
    Chat { slug: String },
    /// A plain login shell in the item's workspace directory or folder.
    Shell { slug: String },
    /// Attach to any named Herdr agent (the Settings session).
    Agent { agent: String },
    /// A plain login shell in the Docket folder: the home context, when no item is selected.
    Home,
    /// A plain login shell in the Docket folder, which holds the plugin folders (the Settings page).
    #[serde(rename = "settings-shell")]
    SettingsShell,
    /// A plain login shell in a workspace's folder.
    #[serde(rename = "workspace-shell")]
    WorkspaceShell { name: String },
    /// A plain login shell in a source's folder.
    #[serde(rename = "source-shell")]
    SourceShell { name: String },
}

/// `$SHELL -l` in `cwd`.
fn login_shell(cwd: &std::path::Path) -> CommandBuilder {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let mut c = CommandBuilder::new(shell);
    c.arg("-l");
    c.cwd(cwd);
    c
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
    if let TermKind::WorkspaceShell { name } | TermKind::SourceShell { name } = &term {
        if !crate::plugin::valid_id(name) {
            return Err(format!("invalid name `{name}`"));
        }
    }
    let st = &state.0;
    let herdr = st.tools.which("herdr").unwrap_or_else(|| "herdr".into());
    let herdr_cmd = || {
        let mut c = CommandBuilder::new(&herdr);
        if let Some(s) = session::session_from_env() {
            c.args(["--session", &s]);
        }
        c
    };
    // Attaches use --takeover: Herdr allows one client per terminal, and a page reload skips
    // React cleanup, leaving the old attach running and blocking every new one.
    let mut cmd = match &term {
        TermKind::Chat { slug } => {
            let mut c = herdr_cmd();
            c.args(["agent", "attach", &session::agent_name(slug), "--takeover"]);
            c.cwd(st.store.item_dir(slug));
            c
        }
        TermKind::Agent { agent } => {
            let mut c = herdr_cmd();
            c.args(["agent", "attach", agent, "--takeover"]);
            c.cwd(&st.store.root);
            c
        }
        TermKind::Home => login_shell(&st.store.root),
        TermKind::SettingsShell => login_shell(&st.store.root),
        TermKind::WorkspaceShell { name } => login_shell(&st.store.workspace_dir(name)),
        TermKind::SourceShell { name } => login_shell(&st.store.source_dir(name)),
        TermKind::Shell { slug } => {
            let mut c = login_shell(&item_cwd(&st.store, slug));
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

// ---- Plugins (both kinds) -------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInfo {
    pub id: String,
    pub name: Option<String>,
    pub enabled: bool,
    /// Enabled once, then edited: needs review again.
    pub changed: bool,
    pub env: Vec<String>,
    pub config: Vec<plugin::ConfigField>,
    pub interval_seconds: Option<u64>,
    pub manifest_error: Option<String>,
}

fn load_kind_manifest(store: &Store, kind: PluginKind, id: &str) -> Result<plugin::Manifest, String> {
    let dir = store.plugin_dir(kind, id);
    match kind {
        PluginKind::Source => source::load_manifest(&dir).map_err(err),
        PluginKind::Workspace => plugin::load_manifest(&dir),
    }
}

#[tauri::command]
pub fn list_plugins(state: State<AppState>, kind: PluginKind) -> Result<Vec<PluginInfo>, String> {
    state.0.plugin_infos(kind)
}

/// Every file in a plugin folder, for review before enabling.
fn plugin_files(dir: &std::path::Path) -> Vec<DocTab> {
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
    let mut files = Vec::new();
    walk(dir, dir, &mut files);
    files
}

fn check_id(id: &str) -> Result<(), String> {
    if plugin::valid_id(id) { Ok(()) } else { Err(format!("invalid name `{id}`")) }
}

#[tauri::command]
pub fn read_plugin_files(state: State<AppState>, kind: PluginKind, id: String) -> Result<Vec<DocTab>, String> {
    check_id(&id)?;
    Ok(plugin_files(&state.0.store.plugin_dir(kind, &id)))
}

#[tauri::command]
pub fn enable_plugin(state: State<AppState>, kind: PluginKind, id: String) -> Result<(), String> {
    check_id(&id)?;
    load_kind_manifest(&state.0.store, kind, &id)?;
    state.0.store.enable(kind, &id).map_err(err)?;
    if kind == PluginKind::Source {
        // Sources waiting on this plugin can run now.
        let s = state.0.clone();
        std::thread::spawn(move || {
            for r in s.store.list_sources().unwrap_or_default() {
                if r.plugin == id && !r.paused {
                    s.sync_one(&r.name);
                }
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub fn disable_plugin(state: State<AppState>, kind: PluginKind, id: String) -> Result<(), String> {
    check_id(&id)?;
    state.0.store.disable(kind, &id).map_err(err)
}

// ---- Sources ----------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    #[serde(flatten)]
    pub record: SourceRecord,
    /// The plugin is installed, valid and enabled.
    pub plugin_ready: bool,
    pub interval_seconds: Option<u64>,
    pub status: SourceStatus,
}

#[tauri::command]
pub fn list_sources(state: State<AppState>) -> Result<Vec<SourceInfo>, String> {
    state.0.source_infos()
}

/// Make a source from an enabled source plugin, then sync it in the background.
#[tauri::command]
pub fn create_source(state: State<AppState>, name: String, plugin: String, config: BTreeMap<String, String>) -> Result<(), String> {
    state.0.create_source(&name, &plugin, &config).map(|_| ())
}

#[tauri::command]
pub fn set_source_paused(state: State<AppState>, name: String, paused: bool) -> Result<(), String> {
    state.0.set_source_paused(&name, paused).map(|_| ())
}

/// Remove a source. Its items stay in the queue.
#[tauri::command]
pub fn delete_source(state: State<AppState>, name: String) -> Result<(), String> {
    state.0.delete_source(&name)
}

#[tauri::command]
pub async fn sync_now(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || s.sync_one(&id)).await.map_err(err)
}

// ---- Workspaces -----------------------------------------------------------

#[tauri::command]
pub fn list_workspaces(state: State<AppState>) -> Result<Vec<WorkspaceRecord>, String> {
    state.0.store.list_workspaces().map_err(err)
}

/// Make an empty workspace.
#[tauri::command]
pub fn create_workspace(state: State<AppState>, name: String) -> Result<(), String> {
    workspace::create(&state.0.store, &name).map(|_| ()).map_err(err)
}

fn check_names(ws: &str, name: &str) -> Result<(), String> {
    if workspace::valid_name(ws) && workspace::valid_name(name) { Ok(()) } else { Err("invalid name".into()) }
}

/// Check and record a plugin instance, then run its (slow) `add` in the background.
#[tauri::command]
pub fn add_workspace_plugin(
    state: State<AppState>,
    workspace: String,
    name: String,
    plugin: String,
    config: BTreeMap<String, String>,
) -> Result<(), String> {
    state.0.add_workspace_plugin(&workspace, &name, &plugin, config)
}

/// Run `add` again for a plugin instance whose last attempt failed.
#[tauri::command]
pub fn retry_workspace_plugin(state: State<AppState>, workspace: String, name: String) -> Result<(), String> {
    check_names(&workspace, &name)?;
    let s = state.0.clone();
    workspace::begin_retry(&s.store, &workspace, &name).map_err(err)?;
    std::thread::spawn(move || {
        let _ = workspace::add(&s.store, &workspace, &name);
    });
    Ok(())
}

/// Take a plugin out of a workspace and delete its folder (clones, worktrees and all).
#[tauri::command]
pub fn remove_workspace_plugin(state: State<AppState>, workspace: String, name: String) -> Result<(), String> {
    check_names(&workspace, &name)?;
    workspace::remove_plugin(&state.0.store, &workspace, &name).map_err(err)
}

/// The Settings Claude session (plugin writing). Starts it, or reuses the live one.
#[tauri::command]
pub async fn open_settings_session(state: State<'_, AppState>) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::settings_session::open_locked(&s.store, &s.herdr()))
        .await
        .map_err(err)?
}

/// The Docket Claude session (the home context). Starts it, or reuses the live one.
#[tauri::command]
pub async fn open_docket_session(state: State<'_, AppState>) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::docket_session::open_locked(&s.store, &s.herdr()))
        .await
        .map_err(err)?
}

#[cfg(test)]
mod tests {
    /// Live, read-only: the bundled GitHub plugin through the real sync, in a temp store.
    /// Run with `DOCKET_LIVE_REPO=owner/name cargo test --lib -- --ignored live_github`.
    #[test]
    #[ignore]
    fn live_github_sync() {
        let Ok(repo) = std::env::var("DOCKET_LIVE_REPO") else {
            eprintln!("set DOCKET_LIVE_REPO=owner/name to run");
            return;
        };
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        store.init().unwrap();
        super::install_bundled(&store).unwrap();
        store
            .write_source(&crate::store::SourceRecord {
                name: "gh".into(),
                plugin: "github".into(),
                config: [("repo".to_string(), repo), ("events".to_string(), "pr-all,issue-all".to_string())].into(),
                paused: false,
            })
            .unwrap();
        assert!(crate::sync::sync(&store, "gh").is_err(), "bundled plugin must start disabled");
        store.enable(crate::store::PluginKind::Source, "github").unwrap();
        assert!(store.workspace_plugin_dir("git").join("plugin.json").exists());
        let r = crate::sync::sync(&store, "gh").unwrap();
        assert!(r.errors.is_empty(), "{:?}", r.errors);
        let items = store.list_items().unwrap();
        assert_eq!(items.len(), r.added);
        let first = &items[0];
        let doc = std::fs::read_to_string(store.item_dir(&first.slug).join("doc.md")).unwrap();
        assert!(doc.starts_with("# "));
        eprintln!("synced {} items; newest: {} ({} bytes of doc)", r.added, first.title, doc.len());
        let again = crate::sync::sync(&store, "gh").unwrap();
        assert_eq!((again.added, again.updated), (0, 0));
    }

    #[test]
    fn explorer_roots_are_what_claude_sees() {
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        crate::workspace::tests::ready_workspace(&store, "docket");
        let mut item = crate::workspace::tests::sample_item("manual-0123456789ab");
        store.write_item(&item).unwrap();
        // Unbound: Docket's item folder only.
        let roots = super::item_roots_of(&store, &item.slug).unwrap();
        assert_eq!(roots, vec![super::Root { label: "Item".into(), path: store.item_dir(&item.slug) }]);
        // Bound: the data folder, then each plugin directory labelled by its place in the workspace.
        let a = crate::workspace::attach(&store, "docket", &item).unwrap();
        item.workspace = Some(crate::store::WorkspaceBinding { name: "docket".into(), cwd: a.cwd.clone(), dirs: a.dirs() });
        store.write_item(&item).unwrap();
        let roots = super::item_roots_of(&store, &item.slug).unwrap();
        assert_eq!(roots[0].path, a.cwd);
        assert_eq!(roots[1].label, "code/wt/one");
        assert!(super::item_roots_of(&store, "../x").is_err());
    }

    #[test]
    fn slugs_cannot_escape() {
        assert!(super::check_slug("github-prs-0123456789ab").is_ok());
        for bad in ["", "../x", "a/b", "A", "x.md"] {
            assert!(super::check_slug(bad).is_err(), "{bad}");
        }
    }
}
