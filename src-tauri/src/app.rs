//! Tauri glue: shared state, commands, the sync timer and the file watcher.
//!
//! Commands are thin. Each checks its input (slugs come from the UI, so anything that could leave
//! `items/` is refused), takes the app's locks, and calls the module that owns the behavior. The UI
//! calls them through `src/lib/api.ts`, and each one needs a handler in `src/mocks/backend.ts` for
//! Storybook.
//!
//! Background work: the sync timer runs each source's sync, the file watcher emits `items-changed`
//! when an item's docs change, and hc's session events, with a 1.5s poll as the fallback, drive
//! comment delivery and `agent-status` (see `delivery.rs`). An installed app also watches `main` for
//! updates (see `update.rs`).
use crate::pty::Ptys;
use crate::hc::HcRuntime;
use crate::session::{self, Session};
use crate::source;
use crate::plugin;
use crate::store::{ItemRecord, PluginKind, SourceRecord, Status, Store, Tags, DocketRecord, WorkspaceRecord, write_atomic};
use crate::sync;
use crate::tools::Tools;
use crate::docket;
use crate::workspace;
use crate::flow;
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
    /// Replaced when the tool settings change.
    tools: std::sync::RwLock<Tools>,
    /// Tool check results, kept between visits to Settings (see `toolconfig::CheckCache`).
    checks: crate::toolconfig::CheckCache,
    pub ptys: Ptys,
    /// Read-only views of Claude terminals (`observe_start`).
    pub observers: crate::hc::observe::Observers,
    pub status: Mutex<HashMap<String, SourceStatus>>,
    last_run: Mutex<HashMap<String, Instant>>,
    sync_lock: Mutex<()>,
    /// What the user is looking at, as the UI last reported it (`set_focus`), for the orchestrator.
    focus: Mutex<Focus>,
    updates: crate::update::Updater,
}

/// The docket shown and the item selected. In memory only: a new run starts with none.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Focus {
    pub docket: Option<String>,
    pub item: Option<String>,
}

#[derive(Clone)]
pub struct AppState(pub Arc<Inner>);

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Sync status and timers are kept per `<docket>/<source>`.
fn source_key(ws: &str, name: &str) -> String {
    format!("{ws}/{name}")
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
            tools: std::sync::RwLock::new(tools),
            checks: Default::default(),
            ptys: Ptys::default(),
            observers: Default::default(),
            status: Mutex::new(HashMap::new()),
            last_run: Mutex::new(HashMap::new()),
            sync_lock: Mutex::new(()),
            focus: Mutex::new(Focus::default()),
            updates: crate::update::Updater::new(crate::update::Build::current()),
        }
    }

    pub fn focus(&self) -> Focus {
        self.focus.lock().unwrap().clone()
    }

    pub fn set_focus(&self, f: Focus) {
        *self.focus.lock().unwrap() = f;
    }

    /// Write the tool settings and apply them to programs started from now on.
    pub fn save_tool_settings(&self, s: &crate::toolconfig::ToolSettings) -> Result<(), String> {
        crate::toolconfig::write(&self.store, s)?;
        self.reload_tools()
    }

    /// The programs Docket runs, on the PATH the tool settings make.
    pub fn tools(&self) -> Tools {
        self.tools.read().unwrap().clone()
    }

    /// Apply `settings.json` (after it changes) to every program started from now on. Running
    /// sessions keep the tools they started with.
    pub fn reload_tools(&self) -> Result<(), String> {
        let r = crate::toolconfig::apply(&self.store);
        *self.tools.write().unwrap() = Tools::login();
        r
    }

    pub(crate) fn herdr(&self) -> HcRuntime {
        HcRuntime::new(self.tools(), session::session_from_env())
    }

    fn sync_one(&self, ws: &str, name: &str) {
        let _guard = self.sync_lock.lock().unwrap();
        let res = sync::sync(&self.store, ws, name);
        let key = source_key(ws, name);
        self.last_run.lock().unwrap().insert(key.clone(), Instant::now());
        let mut st = self.status.lock().unwrap();
        let s = st.entry(key).or_default();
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
        for (ws, name, interval) in self.runnable_sources() {
            let due = match self.last_run.lock().unwrap().get(&source_key(&ws, &name)) {
                None => true,
                Some(t) => t.elapsed() >= Duration::from_secs(interval),
            };
            if due {
                self.sync_one(&ws, &name);
            }
        }
    }

    /// Runnable sources (not paused, plugin enabled) as (docket, name, plugin interval).
    fn runnable_sources(&self) -> Vec<(String, String, u64)> {
        let mut out = Vec::new();
        for (ws, r) in self.store.list_sources().unwrap_or_default() {
            if r.paused || !self.store.is_enabled_of(PluginKind::Source, &r.plugin).unwrap_or(false) {
                continue;
            }
            if let Ok(m) = source::load_manifest(&self.store.source_plugin_dir(&r.plugin)) {
                out.push((ws, r.name, m.interval_seconds.unwrap_or(300)));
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
    let _ = crate::agent::ensure_defaults(&store);
    for e in crate::migrate::dockets(&store) {
        eprintln!("docket: moving a docket to workspaces: {e}");
    }
    if let Err(e) = crate::toolconfig::apply(&store) {
        eprintln!("docket: tool settings: {e}");
    }
    AppState(Arc::new(Inner::new(store, Tools::login())))
}


/// The sessions' last known states (see `delivery`), for a UI that just opened.
static AGENT_STATES: Mutex<Vec<crate::delivery::AgentState>> = Mutex::new(Vec::new());

/// What each Claude session (items' and dockets') is doing. Changes come as `agent-status` events.
#[tauri::command]
pub fn agent_statuses() -> Vec<crate::delivery::AgentState> {
    AGENT_STATES.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Background work: sync on a timer, and tell the UI when files under ~/.docket change.
pub fn start_background(app: &AppHandle, state: AppState) {
    let s = state.clone();
    let h = app.clone();
    std::thread::spawn(move || {
        // Sessions that items lost track of: put back on their item, or ended if nothing uses them.
        if let Err(e) = session::sweep(&s.0.store, &s.0.herdr()) {
            eprintln!("docket: sweeping sessions: {e}");
        }
        loop {
            s.0.sync_due();
            let _ = h.emit("sources-changed", ());
            std::thread::sleep(Duration::from_secs(15));
        }
    });

    // What each Claude session is doing, for the UI; and comments typed into idle item sessions.
    // hc's events push statuses as they change; the timer delivers on those, or reads hc while
    // the subscription is down (see `delivery.rs`).
    let poller = Arc::new(Mutex::new(crate::delivery::Poller::default()));
    let report = |h: &AppHandle, states: Option<Vec<crate::delivery::AgentState>>| {
        if let Some(states) = states {
            *AGENT_STATES.lock().unwrap_or_else(|e| e.into_inner()) = states.clone();
            let _ = h.emit("agent-status", states);
        }
    };
    let (s, h, p) = (state.clone(), app.clone(), poller.clone());
    std::thread::spawn(move || {
        crate::hc::events::follow(
            || s.0.herdr().subscribe(),
            |statuses| {
                let mut p = p.lock().unwrap_or_else(|e| e.into_inner());
                report(&h, p.push(&s.0.store, &s.0.herdr(), statuses));
                true
            },
            Duration::from_secs(1),
        )
    });
    let (s, h) = (state.clone(), app.clone());
    std::thread::spawn(move || loop {
        let states = poller.lock().unwrap_or_else(|e| e.into_inner()).tick(&s.0.store, &s.0.herdr());
        report(&h, states);
        std::thread::sleep(Duration::from_millis(1500));
    });

    let (s, h) = (state.clone(), app.clone());
    std::thread::spawn(move || s.0.updates.watch(|| s.0.tools(), |u| drop(h.emit("update-status", u))));

    use notify::{RecursiveMode, Watcher};
    let h = app.clone();
    let root = state.0.store.root.clone();
    let inner = state.0.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        let mut items = false;
        let mut sources = false;
        let mut dockets = false;
        let mut setup = false;
        // Items whose doc changed (to record a change Docket didn't make) and items with delivered
        // batches.
        let mut docs: Vec<String> = vec![];
        let mut delivered: Vec<String> = vec![];
        for p in &ev.paths {
            if let Ok(rel) = p.strip_prefix(&root) {
                let mut comps = rel.components().map(|c| c.as_os_str().to_str().unwrap_or(""));
                match comps.next() {
                    Some("items") => {
                        items = true;
                        // items/<slug>/doc.md (an item in no docket) or items/<slug>/delivered/…
                        if let (Some(slug), Some(f)) = (comps.next(), comps.next()) {
                            match f {
                                crate::flow::DELIVERED => delivered.push(slug.to_string()),
                                crate::itemdoc::DOC | crate::itemdoc::PLAN | crate::itemdoc::BRIEF => docs.push(slug.to_string()),
                                _ => {}
                            }
                        }
                    }
                    Some("source-plugins") => sources = true,
                    Some("workspace-plugins" | "agents") => dockets = true,
                    // A workspace's own files; its checkout changes a lot.
                    Some("workspaces") => dockets |= comps.nth(1).is_some_and(|f| f != crate::workspace::CHECKOUT),
                    // Tool paths, saved in Settings or edited by hand.
                    Some(crate::toolconfig::SETTINGS_FILE) => setup = true,
                    // Plugin enable records.
                    Some(crate::store::INTERNAL) => match comps.next() {
                        Some("enabled-source-plugins.json") => sources = true,
                        Some("enabled-plugins.json") => dockets = true,
                        _ => {}
                    },
                    // docket.json, sources.json, and notes in item folders (the viewer shows
                    // them). The rest is clones and worktrees, which change a lot.
                    Some("dockets") => match comps.nth(1) {
                        Some("docket.json") => dockets = true,
                        Some("sources.json") => sources = true,
                        Some("items") => {
                            let slug = comps.next().unwrap_or("").to_string();
                            match comps.next() {
                                Some("notes") => items = true,
                                Some(crate::itemdoc::DOC | crate::itemdoc::PLAN | crate::itemdoc::BRIEF | crate::itemdoc::PRESENTED) => {
                                    items = true;
                                    docs.push(slug);
                                }
                                _ => {}
                            }
                        }
                        _ => {}
                    },
                    _ => {}
                }
            }
        }
        docs.sort();
        docs.dedup();
        let tools = inner.tools();
        for slug in docs {
            let _ = crate::itemdoc::record_external(&tools, &inner.store, &slug);
        }
        delivered.sort();
        delivered.dedup();
        for slug in delivered {
            let _ = crate::flow::settle_delivered(&inner.store, &slug);
        }
        if items {
            let _ = h.emit("items-changed", ());
        }
        if sources {
            let _ = h.emit("sources-changed", ());
        }
        if dockets {
            let _ = h.emit("dockets-changed", ());
        }
        if setup {
            if let Err(e) = inner.reload_tools() {
                eprintln!("docket: tool settings: {e}");
            }
            let _ = h.emit("setup-changed", ());
        }
    })
    .expect("file watcher");
    for d in ["items", "source-plugins", "workspace-plugins", "dockets", "workspaces", "agents"] {
        let _ = watcher.watch(&state.0.store.root.join(d), RecursiveMode::Recursive);
    }
    let _ = watcher.watch(&state.0.store.root, RecursiveMode::NonRecursive);
    let _ = watcher.watch(&state.0.store.internal_dir(), RecursiveMode::NonRecursive);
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

    /// Set Docket's own status for an item (triage, todo, in progress, done, declined).
    pub fn set_status(&self, slug: &str, status: Status) -> Result<ItemRecord, String> {
        self.patch_item(slug, |r| r.status = status)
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
        let workspaces = self.store.list_workspaces().map_err(err)?;
        let mut out = Vec::new();
        for (docket, record) in self.store.list_sources().map_err(err)? {
            let m = source::load_manifest(&self.store.source_plugin_dir(&record.plugin)).ok();
            out.push(SourceInfo {
                plugin_ready: m.is_some() && self.store.is_enabled_of(PluginKind::Source, &record.plugin).unwrap_or(false),
                interval_seconds: m.and_then(|m| m.interval_seconds),
                docket_title: self.store.read_docket(&docket).ok().flatten().and_then(|d| d.title),
                workspace_title: workspaces.iter().find(|w| Some(&w.name) == record.workspace.as_ref()).and_then(|w| w.title.clone()),
                status: self.status.lock().unwrap().get(&source_key(&docket, &record.name)).cloned().unwrap_or_default(),
                docket,
                record,
            });
        }
        Ok(out)
    }

    /// Add a source to a docket from an enabled source plugin, then sync it in the background.
    pub fn create_source(
        self: &Arc<Self>,
        ws: &str,
        title: &str,
        plugin: &str,
        config: &BTreeMap<String, String>,
        workspace: Option<&str>,
    ) -> Result<SourceRecord, String> {
        check_id(ws)?;
        check_id(plugin)?;
        let rec = docket::add_source(&self.store, ws, title, plugin, config.clone(), workspace).map_err(err)?;
        let s = self.clone();
        let (w, n) = (ws.to_string(), rec.name.clone());
        std::thread::spawn(move || s.sync_one(&w, &n));
        Ok(rec)
    }

    /// Call a source something else; its id stays.
    pub fn rename_source(&self, ws: &str, name: &str, title: &str) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        docket::rename_source(&self.store, ws, name, title).map_err(err)
    }

    /// Call a workspace something else; its id stays.
    pub fn rename_workspace(&self, name: &str, title: &str) -> Result<WorkspaceRecord, String> {
        check_id(name)?;
        workspace::rename(&self.store, name, title).map_err(err)
    }

    /// Change some of a source's settings; the whole result is checked against its plugin.
    pub fn update_source_config(&self, ws: &str, name: &str, set: &BTreeMap<String, String>) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        docket::update_source_config(&self.store, ws, name, set).map_err(err)
    }

    /// The workspace a source's items are worked in (`None`: none).
    pub fn set_source_workspace(&self, ws: &str, name: &str, workspace: Option<&str>) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        docket::set_source_workspace(&self.store, ws, name, workspace).map_err(err)
    }

    pub fn set_source_paused(&self, ws: &str, name: &str, paused: bool) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        docket::set_source_paused(&self.store, ws, name, paused).map_err(err)
    }

    /// Take a source out of its docket. Its items stay in the docket.
    pub fn delete_source(&self, ws: &str, name: &str) -> Result<docket::RemovedSource, String> {
        check_names(ws, name)?;
        let out = docket::remove_source(&self.store, ws, name).map_err(err)?;
        self.status.lock().unwrap().remove(&source_key(ws, name));
        Ok(out)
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
                dir: e.path(),
                bundled: plugin::bundled(kind, &id),
                used_by: plugin::used_by(st, kind, &id).map_err(err)?,
                id,
            });
        }
        out.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(out)
    }

    /// Turn a plugin on, as its files are now: any change to them turns it off again. The caller has
    /// the user's approval (Enable in Settings, or Claude Code's dialog for the orchestrator).
    pub fn enable_plugin(self: &Arc<Self>, kind: PluginKind, id: &str) -> Result<(), String> {
        check_id(id)?;
        load_kind_manifest(&self.store, kind, id)?;
        self.store.enable(kind, id).map_err(err)?;
        if kind == PluginKind::Source {
            // Sources waiting on this plugin can run now.
            let (s, id) = (self.clone(), id.to_string());
            std::thread::spawn(move || {
                for (ws, r) in s.store.list_sources().unwrap_or_default() {
                    if r.plugin == id && !r.paused {
                        s.sync_one(&ws, &r.name);
                    }
                }
            });
        }
        Ok(())
    }

    pub fn disable_plugin(&self, kind: PluginKind, id: &str) -> Result<(), String> {
        check_id(id)?;
        self.store.disable(kind, id).map_err(err)
    }

    /// Check and record a workspace, then run its plugin's (slow) `add` in the background. Progress
    /// shows up in `workspace.json` and the `dockets-changed` event.
    pub fn create_workspace(self: &Arc<Self>, title: &str, plugin: &str, config: BTreeMap<String, String>) -> Result<WorkspaceRecord, String> {
        check_id(plugin)?;
        let rec = workspace::begin_add(&self.store, title, plugin, config).map_err(err)?;
        self.set_up(&rec.name);
        Ok(rec)
    }

    fn set_up(self: &Arc<Self>, name: &str) {
        let (s, name) = (self.clone(), name.to_string());
        std::thread::spawn(move || {
            let _ = workspace::add(&s.store, &name);
        });
    }

    /// New plugin settings for a workspace: its checkout is deleted and set up again from them in the
    /// background. Keys not named keep their values; the same settings change nothing.
    pub fn update_workspace_config(self: &Arc<Self>, name: &str, set: &BTreeMap<String, String>) -> Result<(), String> {
        check_id(name)?;
        let mut config = workspace::read(&self.store, name).map_err(err)?.config;
        config.extend(set.clone());
        if workspace::begin_reconfigure(&self.store, name, config).map_err(err)? {
            self.set_up(name);
        }
        Ok(())
    }

    /// Run `add` again for a workspace whose last attempt failed.
    pub fn retry_workspace(self: &Arc<Self>, name: &str) -> Result<(), String> {
        check_id(name)?;
        workspace::begin_retry(&self.store, name).map_err(err)?;
        self.set_up(name);
        Ok(())
    }
}

// ---- Items ---------------------------------------------------------------

#[tauri::command]
pub fn list_items(state: State<AppState>) -> Result<Vec<ItemRecord>, String> {
    state.0.store.list_items().map_err(err)
}

/// Every item's [`flow::Progress`], by slug: the side panel derives each row's attention status
/// from it and the session states.
#[tauri::command]
pub async fn item_progress(state: State<'_, AppState>) -> Result<std::collections::HashMap<String, flow::Progress>, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let items = s.store.list_items().map_err(err)?;
        Ok(items.into_iter().map(|i| (i.slug.clone(), flow::progress(&s.store, &i.slug))).collect())
    })
    .await
    .map_err(err)?
}

#[derive(Serialize)]
pub struct DocTab {
    pub name: String,
    pub content: String,
}

/// `item.md` (the source's copy) first, then `notes/*.md` by name. Notes come from the item's folder in its docket
/// once it has one.
#[tauri::command]
pub fn read_docs(state: State<AppState>, slug: String) -> Result<Vec<DocTab>, String> {
    check_slug(&slug)?;
    let dir = state.0.store.item_dir(&slug);
    let mut tabs = vec![DocTab {
        name: crate::store::SOURCE_COPY.into(),
        content: std::fs::read_to_string(dir.join(crate::store::SOURCE_COPY)).unwrap_or_default(),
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

/// Set Docket's own status for an item (triage, todo, in progress, done, declined).
#[tauri::command]
pub fn set_status(state: State<AppState>, slug: String, status: Status) -> Result<(), String> {
    state.0.set_status(&slug, status).map(|_| ())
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

/// Open (or attach to) the item's Claude session.
#[tauri::command]
pub async fn open_item(state: State<'_, AppState>, slug: String) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || session::open_item(&s.store, &s.tools(), &s.herdr(), &slug).map_err(err))
        .await
        .map_err(err)?
}

// ---- The item doc and its threads (see `itemdoc` and `flow`) -------------

/// The item doc, what you've seen of it, who wrote each line, and its threads.
#[tauri::command]
pub async fn read_flow(state: State<'_, AppState>, slug: String) -> Result<flow::FlowView, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let tools = s.tools();
        // An older item's plan and Artifact become its doc the first time it's shown.
        if let Err(e) = crate::itemdoc::ensure(&tools, &s.store, &slug) {
            eprintln!("docket: item doc of {slug}: {e}");
        }
        if let Err(e) = crate::itemdoc::ensure_brief(&tools, &s.store, &slug) {
            eprintln!("docket: brief of {slug}: {e}");
        }
        let doc = crate::itemdoc::read(&s.store, &slug);
        let authors = crate::itemdoc::authors(&tools, &s.store, &slug);
        let brief = crate::itemdoc::read_brief(&s.store, &slug);
        let mut v = flow::view(&s.store, &slug, doc, authors, brief);
        v.plan = crate::itemdoc::read_file(&s.store, &slug, crate::itemdoc::PLAN);
        v.plan_authors = crate::itemdoc::authors_of(&tools, &s.store, &slug, crate::itemdoc::PLAN);
        // Your edits count once the plan is approved, when the doc is what was built.
        v.doc_edited = v.mode.is_some()
            && crate::itemdoc::your_edits(&tools, &s.store, &slug).is_some_and(|(_, now)| !flow::review_sent(&s.store, &slug, &now));
        v
    })
    .await
    .map_err(err)
}

/// Start: open the item's session and, the first time, send it its opening prompt.
#[tauri::command]
pub async fn start_item(state: State<'_, AppState>, slug: String) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::itemdoc::ensure(&s.tools(), &s.store, &slug)?;
        flow::start(&s.store, &slug)?;
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug).map_err(err)
    })
    .await
    .map_err(err)?
}

/// Save your edit of the brief as a version. Saving doesn't send it: Submit does.
#[tauri::command]
pub async fn save_brief(state: State<'_, AppState>, slug: String, text: String) -> Result<(), String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::itemdoc::write_brief(&s.tools(), &s.store, &slug, &text).map(|_| ()))
        .await
        .map_err(err)?
}

/// Submit the brief: save `text` as a version, send it (or what changed) to the item's session, and
/// open the session, starting it the first time.
#[tauri::command]
pub async fn submit_brief(state: State<'_, AppState>, slug: String, text: String) -> Result<Session, String> {
    check_slug(&slug)?;
    if text.trim().is_empty() {
        return Err("the brief is empty: say what you want done".into());
    }
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let tools = s.tools();
        crate::itemdoc::ensure(&tools, &s.store, &slug)?;
        crate::itemdoc::write_brief(&tools, &s.store, &slug, &text)?;
        flow::submit_brief(&s.store, &slug, &text)?;
        session::open_item(&s.store, &tools, &s.herdr(), &slug).map_err(err)
    })
    .await
    .map_err(err)?
}

/// Approve the plan with one of Claude's own choices (`flow::Approval`), and tell the session to
/// build it (`plan.md`, with any edits you made). Keeping context, the same session leaves plan mode
/// for the mode you chose (`plan_hook.py`). Clearing context, or when the workspace builds with
/// another agent, a new session starts in that mode.
/// Returns whether the session was started again.
#[tauri::command]
pub async fn submit_plan(state: State<'_, AppState>, slug: String, approval: flow::Approval) -> Result<bool, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if crate::itemdoc::read_file(&s.store, &slug, crate::itemdoc::PLAN).is_none() {
            return Err("there's no plan to approve yet".to_string());
        }
        session::approve_plan(&s.store, &s.tools(), &s.herdr(), &slug, approval)
    })
    .await
    .map_err(err)?
}

/// "No, keep planning": submit your queued comments, which say what to change, with word to revise
/// the plan and present it again. Returns how many went; there must be at least one.
#[tauri::command]
pub fn keep_planning(state: State<AppState>, slug: String) -> Result<usize, String> {
    check_slug(&slug)?;
    flow::keep_planning(&state.0.store, &slug)
}

/// "Accept": you accept the work as the item doc says it is now, and the session gets the
/// `work.accepted` event (by default: publish it, opening or updating its pull request).
#[tauri::command]
pub fn accept_work(state: State<AppState>, slug: String) -> Result<(), String> {
    check_slug(&slug)?;
    let text = crate::itemdoc::read(&state.0.store, &slug).ok_or("there's nothing built to accept yet")?;
    flow::accept(&state.0.store, &slug, &text)
}

/// "No, keep building": send your comments on the item doc, and your edits to it, for the session
/// to change the code to match. Returns how many comments went.
#[tauri::command]
pub async fn keep_building(state: State<'_, AppState>, slug: String) -> Result<usize, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let edits = crate::itemdoc::your_edits(&s.tools(), &s.store, &slug).filter(|(_, now)| !flow::review_sent(&s.store, &slug, now));
        flow::keep_building(&s.store, &slug, edits)
    })
    .await
    .map_err(err)?
}

/// Save your edit of the item doc (or the plan, `doc`) as a version, and take it as seen.
#[tauri::command]
pub async fn save_doc(state: State<'_, AppState>, slug: String, text: String, doc: Option<String>) -> Result<(), String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let doc = doc.unwrap_or_else(|| crate::itemdoc::DOC.into());
    tauri::async_runtime::spawn_blocking(move || {
        let summary = if doc == crate::itemdoc::PLAN { "Edited the plan" } else { "Edited the doc" };
        crate::itemdoc::write_file(&s.tools(), &s.store, &slug, &doc, &text, flow::Author::You, summary)?;
        flow::mark_seen_doc(&s.store, &slug, &doc, &text)
    })
    .await
    .map_err(err)?
}

/// You've seen the item doc (or the plan, `doc`) as it is now.
#[tauri::command]
pub fn mark_seen(state: State<AppState>, slug: String, doc: Option<String>) -> Result<(), String> {
    check_slug(&slug)?;
    let doc = doc.unwrap_or_else(|| crate::itemdoc::DOC.into());
    let text = crate::itemdoc::read_file(&state.0.store, &slug, &doc).unwrap_or_default();
    flow::mark_seen_doc(&state.0.store, &slug, &doc, &text)
}

/// Every version of one of the item's docs, newest first: the item doc (the default), the plan or
/// the brief (`itemdoc::check_file`).
#[tauri::command]
pub async fn doc_history(state: State<'_, AppState>, slug: String, doc: Option<String>) -> Result<Vec<crate::itemdoc::Version>, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let doc = doc.unwrap_or_else(|| crate::itemdoc::DOC.into());
    tauri::async_runtime::spawn_blocking(move || crate::itemdoc::versions(&s.tools(), &s.store, &slug, &doc)).await.map_err(err)?
}

/// One of the item's docs at a version.
#[tauri::command]
pub async fn doc_version(state: State<'_, AppState>, slug: String, id: String, doc: Option<String>) -> Result<String, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let doc = doc.unwrap_or_else(|| crate::itemdoc::DOC.into());
    tauri::async_runtime::spawn_blocking(move || crate::itemdoc::file_at(&s.tools(), &s.store, &slug, &doc, &id)).await.map_err(err)?
}

/// Restore an earlier version of one of the item's docs, as a new version by you.
#[tauri::command]
pub async fn restore_doc(state: State<'_, AppState>, slug: String, id: String, doc: Option<String>) -> Result<(), String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let doc = doc.unwrap_or_else(|| crate::itemdoc::DOC.into());
    tauri::async_runtime::spawn_blocking(move || restore_version(&s.tools(), &s.store, &slug, &doc, &id)).await.map_err(err)?
}

pub(crate) fn restore_version(tools: &crate::tools::Tools, store: &crate::store::Store, slug: &str, doc: &str, id: &str) -> Result<(), String> {
    let text = crate::itemdoc::file_at(tools, store, slug, doc, id)?;
    match doc {
        crate::itemdoc::BRIEF => crate::itemdoc::write_brief(tools, store, slug, &text).map(|_| ()),
        _ => {
            crate::itemdoc::restore_file(tools, store, slug, doc, id)?;
            flow::mark_seen_doc(store, slug, doc, &text)
        }
    }
}

#[tauri::command]
pub fn add_comment(state: State<AppState>, slug: String, comment: flow::NewComment) -> Result<flow::Thread, String> {
    check_slug(&slug)?;
    flow::add_comment(&state.0.store, &slug, comment, flow::Author::You)
}

#[tauri::command]
pub fn reply_comment(state: State<AppState>, slug: String, thread: String, body: String) -> Result<flow::Thread, String> {
    check_slug(&slug)?;
    flow::reply(&state.0.store, &slug, &thread, &body, flow::Author::You)
}

#[tauri::command]
pub fn resolve_thread(state: State<AppState>, slug: String, thread: String) -> Result<flow::Thread, String> {
    check_slug(&slug)?;
    flow::resolve(&state.0.store, &slug, &thread)
}

#[tauri::command]
pub fn discard_comment(state: State<AppState>, slug: String, message: String) -> Result<(), String> {
    check_slug(&slug)?;
    flow::discard(&state.0.store, &slug, &message)
}

/// Submit every queued comment and reply. Returns how many went out.
#[tauri::command]
pub fn submit_comments(state: State<AppState>, slug: String) -> Result<usize, String> {
    check_slug(&slug)?;
    flow::submit(&state.0.store, &slug)
}

/// End the item's Claude session and release its workspace's directories; it stays in its docket.
/// Returns the plugins' release failures; then the directories stay on record unless `force`.
#[tauri::command]
pub async fn close_item(state: State<'_, AppState>, slug: String, force: Option<bool>) -> Result<Vec<String>, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let force = force.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || session::close_item(&s.store, &s.herdr(), &slug, force).map_err(err))
        .await
        .map_err(err)?
}

/// End the item's session and forget its work: the plan's approval, item doc, notes and threads (see
/// `session::start_over`). Returns the workspace's release failures, as `close_item` does.
#[tauri::command]
pub async fn start_over(state: State<'_, AppState>, slug: String, force: Option<bool>) -> Result<Vec<String>, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    let force = force.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || session::start_over(&s.store, &s.tools(), &s.herdr(), &slug, force).map_err(err))
        .await
        .map_err(err)?
}

/// Whether the item's Claude session is alive in Herdr.
#[tauri::command]
pub async fn session_alive(state: State<'_, AppState>, slug: String) -> Result<bool, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use crate::session::Herdr;
        s.herdr().agent_alive(&session::agent_name(&slug))
    })
    .await
    .map_err(err)
}

/// The item's data folder in its docket once it has one, else Docket's item folder.
fn item_cwd(store: &Store, slug: &str) -> std::path::PathBuf {
    crate::flow::doc_dir(store, slug)
}

/// Where an item's terminal opens: its worktree (the first directory its workspace
/// prepared) once it has one; otherwise its folder.
fn shell_cwd(store: &Store, slug: &str) -> std::path::PathBuf {
    let worktree = || store.read_item(slug).ok().flatten()?.docket?.dirs.into_iter().find(|d| d.is_dir());
    worktree().unwrap_or_else(|| item_cwd(store, slug))
}

/// A folder the file explorer shows for an item.
#[derive(Debug, Serialize, PartialEq)]
pub struct Root {
    pub label: String,
    pub path: std::path::PathBuf,
}

/// What Claude can see for an item: its data folder, then each directory its workspace prepared,
/// labelled by the workspace and their path in its checkout (e.g. `web/worktrees/<slug>`).
pub fn item_roots_of(store: &Store, slug: &str) -> Result<Vec<Root>, String> {
    check_slug(slug)?;
    let item = store.read_item(slug).map_err(err)?.ok_or("no such item")?;
    let mut roots = vec![Root { label: "Item".into(), path: item_cwd(store, slug) }];
    if let Some(b) = item.docket {
        let ws = b.workspace.unwrap_or_default();
        let own = workspace::checkout_dir(store, &ws);
        let own = own.canonicalize().unwrap_or(own);
        for d in b.dirs.into_iter().filter(|d| d.is_dir()) {
            let label = d.strip_prefix(&own).map(|r| format!("{ws}/{}", r.display())).unwrap_or_else(|_| d.display().to_string());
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

/// The explorer's root for a docket context: the docket's folder, or for every docket (`name`
/// unset) the Docket folder itself (dockets and plugins). Also lets the webview's file access reach it.
#[tauri::command]
pub fn docket_roots(app: AppHandle, state: State<AppState>, name: Option<String>) -> Result<Vec<Root>, String> {
    use tauri_plugin_fs::FsExt;
    let path = match &name {
        Some(n) if docket::valid_name(n) => state.0.store.docket_dir(n),
        Some(n) => return Err(format!("invalid docket `{n}`")),
        None => state.0.store.root.clone(),
    };
    app.fs_scope().allow_directory(&path, true).map_err(err)?;
    Ok(vec![Root { label: "Docket".into(), path }])
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum TermKind {
    /// Attach to the item's Claude session.
    Chat { slug: String },
    /// A plain login shell in the item's worktree (the first directory its workspace
    /// prepared), or its folder before it has one.
    Shell { slug: String },
    /// Attach to any named Herdr agent (the orchestrator).
    Agent { agent: String },
    /// A plain login shell in the Docket folder: the all-dockets view, when no item is selected.
    Home,
    /// A plain login shell in the Docket folder, which holds the plugin folders (the Settings page).
    #[serde(rename = "settings-shell")]
    SettingsShell,
    /// A plain login shell in a docket's folder.
    #[serde(rename = "docket-shell")]
    DocketShell { name: String },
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
    if let TermKind::Chat { slug, .. } | TermKind::Shell { slug, .. } = &term {
        check_slug(slug)?;
    }
    if let TermKind::DocketShell { name } = &term {
        if !crate::plugin::valid_id(name) {
            return Err(format!("invalid name `{name}`"));
        }
    }
    let st = &state.0;
    let hc = st.tools().which("hc").unwrap_or_else(|| "hc".into());
    // `hc attach` lets several viewers share a terminal, so an attach a page reload left behind
    // (it skips React cleanup) doesn't block a new one.
    let attach = |agent: &str| {
        let mut c = CommandBuilder::new(&hc);
        c.env("PATH", st.tools().path);
        if let Some(s) = session::session_from_env() {
            c.env("HC_SESSION", s);
        }
        c.args(["attach", agent]);
        c
    };
    let mut cmd = match &term {
        TermKind::Chat { slug } => {
            let agent = session::agent_name(slug);
            let mut c = attach(&agent);
            c.cwd(st.store.item_dir(slug));
            c
        }
        TermKind::Agent { agent } => {
            let mut c = attach(agent);
            c.cwd(&st.store.root);
            c
        }
        TermKind::Home => login_shell(&st.store.root),
        TermKind::SettingsShell => login_shell(&st.store.root),
        TermKind::DocketShell { name } => login_shell(&st.store.docket_dir(name)),
        TermKind::Shell { slug } => {
            let mut c = login_shell(&shell_cwd(&st.store, slug));
            c.env("DOCKET_ITEM", st.store.item_dir(slug));
            c
        }
    };
    cmd.env("PATH", st.tools().path);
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

/// Watch a Claude session read-only (see `hc::observe`): no typing, no resizing, no taking it
/// from anyone else. `term` is a `chat` or an `agent`; events come on `on_event`.
#[tauri::command]
pub fn observe_start(
    state: State<AppState>,
    term: TermKind,
    cols: u16,
    rows: u16,
    on_event: Channel<crate::hc::observe::ObserveEvent>,
) -> Result<u32, String> {
    let st = &state.0;
    let agent = match &term {
        TermKind::Chat { slug } => {
            check_slug(slug)?;
            session::agent_name(slug)
        }
        TermKind::Agent { agent } => agent.clone(),
        _ => return Err("only Claude sessions can be watched".into()),
    };
    let hc = st.herdr();
    let o = crate::hc::observe::Observer::start(move || hc.connect_framed(), agent, cols, rows, Default::default(), move |e| {
        let _ = on_event.send(e);
    });
    Ok(st.observers.add(o))
}

#[tauri::command]
pub fn observe_stop(state: State<AppState>, id: u32) {
    state.0.observers.stop(id)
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
    /// Its folder.
    pub dir: std::path::PathBuf,
    /// It comes with Docket, so it can be turned off but not removed.
    pub bundled: bool,
    /// The sources or workspaces made from it. While there are any, it can't be removed.
    pub used_by: Vec<String>,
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
    state.0.enable_plugin(kind, &id)
}

#[tauri::command]
pub fn disable_plugin(state: State<AppState>, kind: PluginKind, id: String) -> Result<(), String> {
    state.0.disable_plugin(kind, &id)
}

/// Make a plugin from a starter, off until it's enabled.
#[tauri::command]
pub fn create_plugin(state: State<AppState>, kind: PluginKind, id: String) -> Result<(), String> {
    plugin::create(&state.0.store, kind, &id)
}

/// Delete a plugin's folder. Refused while a source or workspace uses it.
#[tauri::command]
pub fn remove_plugin(state: State<AppState>, kind: PluginKind, id: String) -> Result<(), String> {
    plugin::remove(&state.0.store, kind, &id)
}

// ---- Sources ----------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    /// The docket this source fills.
    pub docket: String,
    #[serde(flatten)]
    pub record: SourceRecord,
    /// What the user calls its docket, when that isn't the docket's `name`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub docket_title: Option<String>,
    /// What the user calls its workspace, when that isn't the workspace's `name`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_title: Option<String>,
    /// The plugin is installed, valid and enabled.
    pub plugin_ready: bool,
    pub interval_seconds: Option<u64>,
    pub status: SourceStatus,
}

#[tauri::command]
pub fn list_sources(state: State<AppState>) -> Result<Vec<SourceInfo>, String> {
    state.0.source_infos()
}

/// Add a source called `title` to a docket from an enabled source plugin, then sync it in the
/// background. Returns its `name`, the id made from the title.
#[tauri::command]
pub fn create_source(
    state: State<AppState>,
    docket: String,
    title: String,
    plugin: String,
    config: BTreeMap<String, String>,
    workspace: Option<String>,
) -> Result<String, String> {
    state.0.create_source(&docket, &title, &plugin, &config, workspace.as_deref()).map(|r| r.name)
}

/// Call a source something else; its `name` stays.
#[tauri::command]
pub fn rename_source(state: State<AppState>, docket: String, name: String, title: String) -> Result<(), String> {
    state.0.rename_source(&docket, &name, &title).map(|_| ())
}

/// The workspace a source's items are worked in (none: only a folder for notes).
#[tauri::command]
pub fn set_source_workspace(state: State<AppState>, docket: String, name: String, workspace: Option<String>) -> Result<(), String> {
    state.0.set_source_workspace(&docket, &name, workspace.as_deref()).map(|_| ())
}

#[tauri::command]
pub fn set_source_paused(state: State<AppState>, docket: String, name: String, paused: bool) -> Result<(), String> {
    state.0.set_source_paused(&docket, &name, paused).map(|_| ())
}

/// Remove a source from its docket: its triage items go with it, the rest stay, detached.
#[tauri::command]
pub fn delete_source(state: State<AppState>, docket: String, name: String) -> Result<docket::RemovedSource, String> {
    state.0.delete_source(&docket, &name)
}

#[tauri::command]
pub async fn sync_now(state: State<'_, AppState>, docket: String, name: String) -> Result<(), String> {
    check_names(&docket, &name)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || s.sync_one(&docket, &name)).await.map_err(err)
}

// ---- Dockets --------------------------------------------------------------

#[tauri::command]
pub fn list_dockets(state: State<AppState>) -> Result<Vec<DocketRecord>, String> {
    state.0.store.list_dockets().map_err(err)
}

/// Make an empty docket called `title`. Returns its `name`, the id made from the title.
#[tauri::command]
pub fn create_docket(state: State<AppState>, title: String) -> Result<String, String> {
    docket::create(&state.0.store, &title).map(|r| r.name).map_err(err)
}

/// Call a docket something else; its `name` stays.
#[tauri::command]
pub fn rename_docket(state: State<AppState>, name: String, title: String) -> Result<(), String> {
    check_id(&name)?;
    docket::rename(&state.0.store, &name, &title).map(|_| ()).map_err(err)
}

/// Delete a docket with its items and sources. Workspaces stay. Refused while any of its items
/// has a Claude session.
#[tauri::command]
pub async fn delete_docket(state: State<'_, AppState>, name: String) -> Result<(), String> {
    check_id(&name)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        docket::delete(&s.store, &name).map_err(err)?;
        s.status.lock().unwrap().retain(|k, _| !k.starts_with(&format!("{name}/")));
        Ok(())
    })
    .await
    .map_err(err)?
}

fn check_names(ws: &str, name: &str) -> Result<(), String> {
    if docket::valid_name(ws) && docket::valid_name(name) { Ok(()) } else { Err("invalid name".into()) }
}

// ---- Workspaces -----------------------------------------------------------

/// A workspace, with what uses it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    #[serde(flatten)]
    pub record: WorkspaceRecord,
    /// Its folder.
    pub dir: std::path::PathBuf,
    /// Sources (`source <docket>/<name>`) and open items, in words. While there are any, it can't be removed.
    pub used_by: Vec<String>,
}

impl Inner {
    pub fn workspace_infos(&self) -> Result<Vec<WorkspaceInfo>, String> {
        let info = |record: WorkspaceRecord| {
            let used_by = workspace::used_by(&self.store, &record.name).map_err(err)?;
            Ok(WorkspaceInfo { dir: self.store.workspace_dir(&record.name), used_by, record })
        };
        self.store.list_workspaces().map_err(err)?.into_iter().map(info).collect()
    }
}

#[tauri::command]
pub fn list_workspaces(state: State<AppState>) -> Result<Vec<WorkspaceInfo>, String> {
    state.0.workspace_infos()
}

/// Record a workspace called `title`, then run its plugin's (slow) `add` in the background. Returns its
/// `name`, the id made from the title.
#[tauri::command]
pub fn create_workspace(state: State<AppState>, title: String, plugin: String, config: BTreeMap<String, String>) -> Result<String, String> {
    state.0.create_workspace(&title, &plugin, config).map(|r| r.name)
}

/// Call a workspace something else; its `name` stays.
#[tauri::command]
pub fn rename_workspace(state: State<AppState>, name: String, title: String) -> Result<(), String> {
    state.0.rename_workspace(&name, &title).map(|_| ())
}

#[tauri::command]
pub fn retry_workspace(state: State<AppState>, name: String) -> Result<(), String> {
    state.0.retry_workspace(&name)
}

#[tauri::command]
pub fn update_workspace_config(state: State<AppState>, name: String, config: BTreeMap<String, String>) -> Result<(), String> {
    state.0.update_workspace_config(&name, &config)
}

/// Which agent handles each stage, stage to agent. Stages not named keep theirs.
#[tauri::command]
pub fn set_workspace_agents(state: State<AppState>, name: String, agents: BTreeMap<String, String>) -> Result<(), String> {
    check_id(&name)?;
    workspace::set_agents(&state.0.store, &name, agents).map(|_| ()).map_err(err)
}

/// Delete a workspace and its folder (clones, worktrees and all). Refused while it's in use.
#[tauri::command]
pub async fn remove_workspace(state: State<'_, AppState>, name: String) -> Result<(), String> {
    check_id(&name)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || workspace::remove(&s.store, &name).map_err(err)).await.map_err(err)?
}

/// New settings for a source, then a sync with them in the background.
#[tauri::command]
pub fn update_source_config(
    state: State<AppState>,
    docket: String,
    name: String,
    config: BTreeMap<String, String>,
) -> Result<(), String> {
    let rec = state.0.update_source_config(&docket, &name, &config)?;
    if !rec.paused {
        let s = state.0.clone();
        std::thread::spawn(move || s.sync_one(&docket, &name));
    }
    Ok(())
}

// ---- Agents ---------------------------------------------------------------

/// An agent in the list.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    pub name: String,
    pub description: String,
    pub model: Option<String>,
    /// Its folder.
    pub dir: std::path::PathBuf,
    /// One of Docket's own, which can be edited but not removed.
    pub builtin: bool,
    /// The workspaces that run it. While there are any, it can't be removed.
    pub used_by: Vec<String>,
    /// Why its files can't be used, if they can't.
    pub error: Option<String>,
}

impl Inner {
    pub fn agent_infos(&self) -> Result<Vec<AgentInfo>, String> {
        let info = |name: String| {
            let a = crate::agent::load(&self.store, &name);
            Ok(AgentInfo {
                description: a.as_ref().map(|a| a.description.clone()).unwrap_or_default(),
                model: a.as_ref().ok().and_then(|a| a.model.clone()),
                dir: crate::agent::dir(&self.store).join(&name),
                builtin: crate::agent::builtin(&name).is_some(),
                used_by: workspace::using_agent(&self.store, &name).map_err(err)?,
                error: a.err(),
                name,
            })
        };
        crate::agent::names(&self.store).into_iter().map(info).collect()
    }
}

#[tauri::command]
pub fn list_agents(state: State<AppState>) -> Result<Vec<AgentInfo>, String> {
    state.0.agent_infos()
}

/// Make agent `name`, a copy of `from`.
#[tauri::command]
pub fn create_agent(state: State<AppState>, name: String, from: String) -> Result<(), String> {
    crate::agent::copy(&state.0.store, &from, &name)
}

/// Delete an agent. Refused for Docket's own, and while a workspace runs it.
#[tauri::command]
pub fn remove_agent(state: State<AppState>, name: String) -> Result<(), String> {
    crate::agent::remove(&state.0.store, &name)
}

/// The path of an agent's or a workspace's file, made if it isn't there, for the editor to open.
#[tauri::command]
pub fn config_file(state: State<AppState>, owner: crate::configfile::Owner, name: String, path: String) -> Result<std::path::PathBuf, String> {
    crate::configfile::ensure(&state.0.store, owner, &name, &path)
}

/// The orchestrator, the app-wide Claude session. Starts it, or reuses the live one.
#[tauri::command]
pub async fn open_orchestrator(state: State<'_, AppState>) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::orchestrator::open_locked(&s.store, &s.herdr()))
        .await
        .map_err(err)?
}

/// What the user is looking at now: the docket shown and the item selected. The orchestrator reads
/// it with `get_focus`.
#[tauri::command]
pub fn set_focus(state: State<AppState>, docket: Option<String>, item: Option<String>) {
    state.0.set_focus(Focus { docket, item });
}

/// Each tool Docket needs as found on disk, without running anything: instant. Tools whose last
/// results are still good come back complete.
#[tauri::command]
pub fn locate_tools(state: State<AppState>) -> Vec<crate::toolconfig::ToolCheck> {
    crate::toolconfig::locate(&state.0.store, &state.0.tools(), &state.0.checks)
}

/// Check each tool (version, GitHub login) and send each result over `on_result` as it finishes.
/// Reuses results still good (`--version` while the program is unchanged, the GitHub login for 15
/// minutes) unless `force`.
#[tauri::command]
pub async fn check_setup(
    state: State<'_, AppState>,
    force: bool,
    on_result: Channel<crate::toolconfig::ToolCheck>,
) -> Result<(), String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::toolconfig::check_each(&s.store, &s.tools(), &s.checks, force, |c| {
            let _ = on_result.send(c.clone());
        });
    })
    .await
    .map_err(err)
}

/// Whether `main` has something newer than this app. Changes come as `update-status` events.
#[tauri::command]
pub fn update_status(state: State<AppState>) -> crate::update::Status {
    state.0.updates.status()
}

/// Start updating to the latest `main`, in the background. Progress and failure come as
/// `update-status` events; when it's done the app restarts.
#[tauri::command]
pub fn install_update(app: AppHandle, state: State<AppState>) {
    let s = state.0.clone();
    std::thread::spawn(move || match s.updates.install(&s.tools(), |u| drop(app.emit("update-status", u))) {
        Ok(()) => app.request_restart(),
        Err(e) => eprintln!("docket: updating: {e}"),
    });
}

/// The tool paths and extra PATH folders from `settings.json`.
#[tauri::command]
pub fn get_tool_settings(state: State<AppState>) -> Result<crate::toolconfig::ToolSettings, String> {
    crate::toolconfig::read(&state.0.store).map(crate::toolconfig::normalize)
}

/// Save tool paths and extra PATH folders and apply them. Resolves to where each tool is now (from
/// disk; run `check_setup` for versions).
#[tauri::command]
pub async fn save_tool_settings(
    state: State<'_, AppState>,
    settings: crate::toolconfig::ToolSettings,
) -> Result<Vec<crate::toolconfig::ToolCheck>, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        s.save_tool_settings(&settings)?;
        Ok(crate::toolconfig::locate(&s.store, &s.tools(), &s.checks))
    })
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
        crate::docket::create(&store, "live").unwrap();
        let sources = crate::store::SourcesFile {
            sources: vec![crate::store::SourceRecord {
                name: "gh".into(),
                title: None,
                plugin: "github".into(),
                config: [("repo".to_string(), repo), ("events".to_string(), "pr-all,issue-all".to_string())].into(),
                paused: false,
                workspace: None,
            }],
        };
        store.write_sources("live", &sources).unwrap();
        assert!(crate::sync::sync(&store, "live", "gh").is_err(), "bundled plugin must start disabled");
        store.enable(crate::store::PluginKind::Source, "github").unwrap();
        assert!(store.workspace_plugin_dir("git").join("plugin.json").exists());
        let r = crate::sync::sync(&store, "live", "gh").unwrap();
        assert!(r.errors.is_empty(), "{:?}", r.errors);
        let items = store.list_items().unwrap();
        assert_eq!(items.len(), r.added);
        let first = &items[0];
        let doc = std::fs::read_to_string(store.item_dir(&first.slug).join("item.md")).unwrap();
        assert!(doc.starts_with("# "));
        eprintln!("synced {} items; newest: {} ({} bytes of doc)", r.added, first.title, doc.len());
        let again = crate::sync::sync(&store, "live", "gh").unwrap();
        assert_eq!((again.added, again.updated), (0, 0));
    }

    #[test]
    fn explorer_roots_are_what_claude_sees() {
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        crate::docket::tests::ready_docket(&store, "docket");
        let mut item = crate::docket::tests::sample_item("manual-0123456789ab");
        store.write_item(&item).unwrap();
        // Unbound: Docket's item folder only.
        let roots = super::item_roots_of(&store, &item.slug).unwrap();
        assert_eq!(roots, vec![super::Root { label: "Item".into(), path: store.item_dir(&item.slug) }]);
        // Bound: the data folder, then each prepared directory labelled by its workspace.
        item.docket = Some(crate::docket::tests::binding(&store, "docket", &item.slug));
        let a = crate::docket::attach(&store, "docket", &item).unwrap();
        item.docket = Some(crate::store::DocketBinding { name: "docket".into(), cwd: a.cwd.clone(), dirs: a.dirs(), workspace: Some("code".into()) });
        store.write_item(&item).unwrap();
        let roots = super::item_roots_of(&store, &item.slug).unwrap();
        assert_eq!(roots[0].path, a.cwd);
        assert_eq!(roots[1].label, "code/wt/one");
        assert!(super::item_roots_of(&store, "../x").is_err());
    }

    #[test]
    fn the_items_terminal_opens_in_its_worktree() {
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        crate::docket::tests::ready_docket(&store, "docket");
        let mut item = crate::docket::tests::sample_item("manual-0123456789ab");
        store.write_item(&item).unwrap();
        let slug = item.slug.clone();
        // No worktree yet: the item's folder.
        assert_eq!(super::shell_cwd(&store, &slug), store.item_dir(&slug));
        item.docket = Some(crate::docket::tests::binding(&store, "docket", &item.slug));
        let a = crate::docket::attach(&store, "docket", &item).unwrap();
        item.docket = Some(crate::store::DocketBinding { name: "docket".into(), cwd: a.cwd.clone(), dirs: a.dirs(), workspace: Some("code".into()) });
        store.write_item(&item).unwrap();
        assert_eq!(super::shell_cwd(&store, &slug), a.dirs()[0]);
    }

    #[test]
    fn slugs_cannot_escape() {
        assert!(super::check_slug("github-prs-0123456789ab").is_ok());
        for bad in ["", "../x", "a/b", "A", "x.md"] {
            assert!(super::check_slug(bad).is_err(), "{bad}");
        }
    }
}
