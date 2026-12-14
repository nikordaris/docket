//! Tauri glue: shared state, commands, the sync timer and the file watcher.
use crate::pty::Ptys;
use crate::session::{self, HerdrCli, Session};
use crate::source;
use crate::plugin;
use crate::store::{ItemRecord, PluginKind, SourceRecord, Status, Store, Tags, DocketRecord, write_atomic};
use crate::sync;
use crate::tools::Tools;
use crate::docket;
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

/// Sync status and timers are kept per `<docket>/<source>`.
pub(crate) fn source_key(ws: &str, name: &str) -> String {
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
            status: Mutex::new(HashMap::new()),
            last_run: Mutex::new(HashMap::new()),
            sync_lock: Mutex::new(()),
        }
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

    fn herdr(&self) -> HerdrCli {
        HerdrCli { tools: self.tools(), session: session::session_from_env() }
    }

    pub(crate) fn sync_one(&self, ws: &str, name: &str) {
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
    // Every docket has the default skills to edit (and edited prompts from before skills move into them).
    for d in store.list_dockets().unwrap_or_default() {
        let _ = crate::events::ensure_skills(&store.docket_dir(&d.name));
    }
    if let Err(e) = crate::toolconfig::apply(&store) {
        eprintln!("docket: tool settings: {e}");
    }
    AppState(Arc::new(Inner::new(store, Tools::login())))
}

/// `plan.md` or `artifact.md`, as the `flow` constant.
fn flow_doc(name: &str) -> Option<&'static str> {
    [crate::flow::PLAN, crate::flow::ARTIFACT].into_iter().find(|d| *d == name)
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
        // Clear out sessions that ended and that no item uses any more (e.g. its source was renamed).
        if let Err(e) = session::sweep_ended(&s.0.store, &s.0.herdr()) {
            eprintln!("docket: sweeping ended sessions: {e}");
        }
        loop {
            s.0.sync_due();
            let _ = h.emit("sources-changed", ());
            std::thread::sleep(Duration::from_secs(15));
        }
    });

    // What each Claude session is doing, for the UI; and comments typed into idle item sessions.
    let s = state.clone();
    let h = app.clone();
    std::thread::spawn(move || {
        let mut poller = crate::delivery::Poller::default();
        loop {
            if let Some(states) = poller.tick(&s.0.store, &s.0.herdr()) {
                *AGENT_STATES.lock().unwrap_or_else(|e| e.into_inner()) = states.clone();
                let _ = h.emit("agent-status", states);
            }
            std::thread::sleep(Duration::from_millis(1500));
        }
    });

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
        // Flow docs that changed (to credit their authors) and items with delivered batches.
        let mut docs: Vec<(String, &'static str)> = vec![];
        let mut delivered: Vec<String> = vec![];
        for p in &ev.paths {
            if let Ok(rel) = p.strip_prefix(&root) {
                let mut comps = rel.components().map(|c| c.as_os_str().to_str().unwrap_or(""));
                match comps.next() {
                    Some("items") => {
                        items = true;
                        // items/<slug>/plan.md (an item in no docket) or items/<slug>/delivered/…
                        if let (Some(slug), Some(f)) = (comps.next(), comps.next()) {
                            match f {
                                crate::flow::DELIVERED => delivered.push(slug.to_string()),
                                f => docs.extend(flow_doc(f).map(|d| (slug.to_string(), d))),
                            }
                        }
                    }
                    Some("source-plugins") => sources = true,
                    Some("workspace-plugins") => dockets = true,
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
                                // Notes, and each pull request's description, diff and review.
                                Some("notes") | Some(crate::sync::PRS) => items = true,
                                Some(f) if flow_doc(f).is_some() => {
                                    items = true;
                                    docs.push((slug, flow_doc(f).unwrap()));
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
        for (slug, doc) in docs {
            let _ = crate::flow::on_doc_changed(&inner.store, &slug, doc);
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
    for d in ["items", "source-plugins", "workspace-plugins", "dockets"] {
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
        let mut out = Vec::new();
        for (docket, record) in self.store.list_sources().map_err(err)? {
            let m = source::load_manifest(&self.store.source_plugin_dir(&record.plugin)).ok();
            out.push(SourceInfo {
                plugin_ready: m.is_some() && self.store.is_enabled_of(PluginKind::Source, &record.plugin).unwrap_or(false),
                interval_seconds: m.and_then(|m| m.interval_seconds),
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
        name: &str,
        plugin: &str,
        config: &BTreeMap<String, String>,
    ) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        check_id(plugin)?;
        let rec = docket::add_source(&self.store, ws, name, plugin, config.clone()).map_err(err)?;
        let s = self.clone();
        let (w, n) = (ws.to_string(), name.to_string());
        std::thread::spawn(move || s.sync_one(&w, &n));
        Ok(rec)
    }

    /// Change some of a source's settings; the whole result is checked against its plugin.
    pub fn update_source_config(&self, ws: &str, name: &str, set: &BTreeMap<String, String>) -> Result<SourceRecord, String> {
        check_names(ws, name)?;
        docket::update_source_config(&self.store, ws, name, set).map_err(err)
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
                id,
            });
        }
        out.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(out)
    }

    /// Check and record a plugin instance, then run its (slow) `add` in the background. Progress
    /// shows up in `docket.json` and the `dockets-changed` event.
    pub fn add_workspace_plugin(
        self: &Arc<Self>,
        ws: &str,
        name: &str,
        plugin: &str,
        config: BTreeMap<String, String>,
    ) -> Result<(), String> {
        check_names(ws, name)?;
        docket::begin_add(&self.store, ws, name, plugin, config).map_err(err)?;
        let (s, ws, name) = (self.clone(), ws.to_string(), name.to_string());
        std::thread::spawn(move || {
            let _ = docket::add(&s.store, &ws, &name);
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

/// `doc.md` first, then `notes/*.md` by name. Notes come from the item's folder in its docket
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

/// Set Docket's own status for an item (triage, todo, in progress, done, declined).
#[tauri::command]
/// Set an item's status (yours to set; Docket never does). Setting it done sends `item.done` to its
/// sessions, for a docket skill to tidy up.
pub fn set_status(state: State<AppState>, slug: String, status: Status) -> Result<(), String> {
    let was = state.0.store.read_item(&slug).ok().flatten().map(|r| r.status);
    state.0.set_status(&slug, status)?;
    if status == Status::Done && was != Some(Status::Done) {
        flow::item_done(&state.0.store, &slug)?;
    }
    Ok(())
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

/// Open (or attach to) one of the item's Claude sessions: `plan` or `build`. Without a mode, the
/// one that fits the item's stage.
#[tauri::command]
pub async fn open_item(state: State<'_, AppState>, slug: String, mode: Option<flow::Mode>) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mode = mode.unwrap_or_else(|| session::current_mode(&s.store, &slug));
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, mode).map_err(err)
    })
    .await
    .map_err(err)?
}

// ---- The item's flow: Item → Plan → Artifact (see `flow`) ----------------

#[tauri::command]
pub fn read_flow(state: State<AppState>, slug: String) -> Result<flow::FlowView, String> {
    check_slug(&slug)?;
    Ok(flow::view(&state.0.store, &slug))
}

/// Build plan: move to the Plan step and open the item's planning session.
#[tauri::command]
pub async fn build_plan(state: State<'_, AppState>, slug: String) -> Result<Session, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        flow::start_plan(&s.store, &slug)?;
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, flow::Mode::Plan).map_err(err)
    })
    .await
    .map_err(err)?
}

/// Implement: lock the plan, move to the Artifact step and open the build session beside the
/// planning one. `Some(unsettled)` means it wants a confirmation first (call again with `force`).
#[tauri::command]
pub async fn implement(state: State<'_, AppState>, slug: String, force: Option<bool>) -> Result<Option<flow::Unsettled>, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(u) = flow::implement(&s.store, &slug, force.unwrap_or(false))? {
            return Ok(Some(u));
        }
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, flow::Mode::Build).map_err(err)?;
        Ok(None)
    })
    .await
    .map_err(err)?
}

/// Publish, on the Build step: ask the build session to publish the work (its `on-publish-requested` skill), and open it.
#[tauri::command]
pub async fn publish(state: State<'_, AppState>, slug: String) -> Result<(), String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        flow::publish(&s.store, &slug)?;
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, flow::Mode::Build).map_err(err)?;
        Ok(())
    })
    .await
    .map_err(err)?
}

/// Review, on the Review step: ask the session that works on pull request `pr` (the build session
/// for yours, the review session for anyone else's) to review it, and open that session.
#[tauri::command]
pub async fn request_review(state: State<'_, AppState>, slug: String, pr: String) -> Result<flow::Mode, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mode = flow::request_review(&s.store, &slug, &pr)?;
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, mode).map_err(err)?;
        Ok(mode)
    })
    .await
    .map_err(err)?
}

/// The build's changes in the item's worktrees, for the Build step's Changes.
#[tauri::command]
pub async fn build_changes(state: State<'_, AppState>, slug: String) -> Result<String, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || flow::build_changes(&s.store, &s.tools(), &slug)).await.map_err(err)?
}

/// A pull request's description, diff and review summary, for the Build and Review steps.
#[tauri::command]
pub fn pr_docs(state: State<AppState>, slug: String, pr: String) -> Result<flow::PrDocs, String> {
    check_slug(&slug)?;
    flow::pr_docs(&state.0.store, &slug, &pr)
}

#[tauri::command]
pub fn save_doc(state: State<AppState>, slug: String, doc: String, text: String) -> Result<(), String> {
    check_slug(&slug)?;
    flow::save_doc(&state.0.store, &slug, &doc, &text)
}

#[tauri::command]
pub fn mark_seen(state: State<AppState>, slug: String, doc: String) -> Result<(), String> {
    check_slug(&slug)?;
    flow::mark_seen(&state.0.store, &slug, &doc)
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

/// Discard every unsent comment and reply on pull request `pr`, or with none on the plan and the
/// Artifact. Returns how many went.
#[tauri::command]
pub fn discard_unsent(state: State<AppState>, slug: String, pr: Option<String>) -> Result<usize, String> {
    check_slug(&slug)?;
    flow::discard_unsent(&state.0.store, &slug, pr.as_deref())
}

/// Submit every queued comment and reply. Returns how many went out.
#[tauri::command]
pub fn submit_comments(state: State<AppState>, slug: String) -> Result<usize, String> {
    check_slug(&slug)?;
    flow::submit(&state.0.store, &slug)
}

/// Restart one of the item's sessions (fresh settings, hooks and skills), resuming its conversation.
#[tauri::command]
pub async fn restart_session(state: State<'_, AppState>, slug: String, mode: flow::Mode) -> Result<(), String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || session::restart_item(&s.store, &s.tools(), &s.herdr(), &slug, mode).map(|_| ()).map_err(err))
        .await
        .map_err(err)?
}

/// Submit a pull request's queued comments with an action (the Submit dialog): a `comments.submitted`
/// event for the session that works on it, which is opened if it isn't running. Returns how many
/// messages went out.
#[tauri::command]
pub async fn submit_review(state: State<'_, AppState>, slug: String, pr: String, action: flow::ReviewAction, body: Option<String>) -> Result<usize, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let n = flow::submit_review(&s.store, &slug, &pr, action, body)?;
        session::open_item(&s.store, &s.tools(), &s.herdr(), &slug, action.mode()).map_err(err)?;
        Ok(n)
    })
    .await
    .map_err(err)?
}

/// End the item's Claude session and release its workspace plugins' directories; it stays in its docket.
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

/// Whether one of the item's Claude sessions is alive in Herdr (without a mode: any of them).
#[tauri::command]
pub async fn session_alive(state: State<'_, AppState>, slug: String, mode: Option<flow::Mode>) -> Result<bool, String> {
    check_slug(&slug)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use crate::session::Herdr;
        let h = s.herdr();
        match mode {
            Some(m) => h.agent_alive(&session::mode_agent(&slug, m)),
            None => session::item_agents(&slug).iter().any(|a| h.agent_alive(a)),
        }
    })
    .await
    .map_err(err)
}

/// The item's data folder in its docket once it has one, else Docket's item folder.
fn item_cwd(store: &Store, slug: &str) -> std::path::PathBuf {
    crate::flow::doc_dir(store, slug)
}

/// Where an item's terminal opens: on the Artifact step, its worktree (the first directory its
/// docket's workspaces prepared) once it has one; otherwise its folder.
fn shell_cwd(store: &Store, slug: &str, step: Option<&str>) -> std::path::PathBuf {
    let worktree = || store.read_item(slug).ok().flatten()?.docket?.dirs.into_iter().find(|d| d.is_dir());
    match step {
        Some("artifact") => worktree().unwrap_or_else(|| item_cwd(store, slug)),
        _ => item_cwd(store, slug),
    }
}

/// A folder the file explorer shows for an item.
#[derive(Debug, Serialize, PartialEq)]
pub struct Root {
    pub label: String,
    pub path: std::path::PathBuf,
}

/// What Claude can see for an item: its data folder, then each directory its docket's workspace
/// plugins prepared, labelled by their path inside the docket (e.g. `code/worktrees/<slug>`).
pub fn item_roots_of(store: &Store, slug: &str) -> Result<Vec<Root>, String> {
    check_slug(slug)?;
    let item = store.read_item(slug).map_err(err)?.ok_or("no such item")?;
    let mut roots = vec![Root { label: "Item".into(), path: item_cwd(store, slug) }];
    if let Some(b) = item.docket {
        let ws = store.docket_dir(&b.name).canonicalize().unwrap_or_else(|_| store.docket_dir(&b.name));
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
    /// Attach to one of the item's Claude sessions (without a mode: whichever runs, build first).
    Chat {
        slug: String,
        #[serde(default)]
        mode: Option<flow::Mode>,
    },
    /// A plain login shell in the item's folder in its docket, or with `step: "artifact"` in its
    /// worktree (the first directory its docket's workspaces prepared).
    Shell {
        slug: String,
        #[serde(default)]
        step: Option<String>,
    },
    /// Attach to any named Herdr agent (the Settings session).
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
    let herdr = st.tools().which("herdr").unwrap_or_else(|| "herdr".into());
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
        TermKind::Chat { slug, mode } => {
            let agent = session::chat_agent(&st.herdr(), slug, *mode);
            let mut c = herdr_cmd();
            c.args(["agent", "attach", &agent, "--takeover"]);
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
        TermKind::DocketShell { name } => login_shell(&st.store.docket_dir(name)),
        TermKind::Shell { slug, step } => {
            let mut c = login_shell(&shell_cwd(&st.store, slug, step.as_deref()));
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
            for (ws, r) in s.store.list_sources().unwrap_or_default() {
                if r.plugin == id && !r.paused {
                    s.sync_one(&ws, &r.name);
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
    /// The docket this source fills.
    pub docket: String,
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

/// Add a source to a docket from an enabled source plugin, then sync it in the background.
#[tauri::command]
pub fn create_source(
    state: State<AppState>,
    docket: String,
    name: String,
    plugin: String,
    config: BTreeMap<String, String>,
) -> Result<(), String> {
    state.0.create_source(&docket, &name, &plugin, &config).map(|_| ())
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

// ---- Workspaces -----------------------------------------------------------

#[tauri::command]
pub fn list_dockets(state: State<AppState>) -> Result<Vec<DocketRecord>, String> {
    state.0.store.list_dockets().map_err(err)
}

/// Make an empty docket.
#[tauri::command]
pub fn create_docket(state: State<AppState>, name: String) -> Result<(), String> {
    docket::create(&state.0.store, &name).map(|_| ()).map_err(err)
}

/// Delete a docket with its items, sources, clones and worktrees, and end its Claude session.
/// Refused while any of its items has a Claude session.
#[tauri::command]
pub async fn delete_docket(state: State<'_, AppState>, name: String) -> Result<(), String> {
    check_id(&name)?;
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        docket::delete(&s.store, &name).map_err(err)?;
        s.status.lock().unwrap().retain(|k, _| !k.starts_with(&format!("{name}/")));
        // Its folder is gone; the session that worked in it goes too.
        let _ = crate::docket_session::close(&s.store, &s.herdr(), &name);
        Ok(())
    })
    .await
    .map_err(err)?
}

fn check_names(ws: &str, name: &str) -> Result<(), String> {
    if docket::valid_name(ws) && docket::valid_name(name) { Ok(()) } else { Err("invalid name".into()) }
}

/// Check and record a plugin instance, then run its (slow) `add` in the background.
#[tauri::command]
pub fn add_workspace_plugin(
    state: State<AppState>,
    docket: String,
    name: String,
    plugin: String,
    config: BTreeMap<String, String>,
) -> Result<(), String> {
    state.0.add_workspace_plugin(&docket, &name, &plugin, config)
}

/// Run `add` again for a plugin instance whose last attempt failed.
#[tauri::command]
pub fn retry_workspace_plugin(state: State<AppState>, docket: String, name: String) -> Result<(), String> {
    check_names(&docket, &name)?;
    let s = state.0.clone();
    docket::begin_retry(&s.store, &docket, &name).map_err(err)?;
    std::thread::spawn(move || {
        let _ = docket::add(&s.store, &docket, &name);
    });
    Ok(())
}

/// New settings for a workspace: its folder is deleted and set up again from them in the
/// background. Same settings change nothing.
#[tauri::command]
pub fn update_workspace_config(
    state: State<AppState>,
    docket: String,
    name: String,
    config: BTreeMap<String, String>,
) -> Result<(), String> {
    check_names(&docket, &name)?;
    let s = state.0.clone();
    if docket::begin_reconfigure(&s.store, &docket, &name, config).map_err(err)? {
        std::thread::spawn(move || {
            let _ = docket::add(&s.store, &docket, &name);
        });
    }
    Ok(())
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

/// Take a workspace plugin out of a docket and delete its folder (clones, worktrees and all).
#[tauri::command]
pub fn remove_workspace_plugin(state: State<AppState>, docket: String, name: String) -> Result<(), String> {
    check_names(&docket, &name)?;
    docket::remove_plugin(&state.0.store, &docket, &name).map_err(err)
}

/// The Settings Claude session (plugin writing). Starts it, or reuses the live one.
#[tauri::command]
pub async fn open_settings_session(state: State<'_, AppState>) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::settings_session::open_locked(&s.store, &s.herdr()))
        .await
        .map_err(err)?
}

/// Docket `name`'s Claude session. Starts it, or reuses the live one.
#[tauri::command]
pub async fn open_docket_session(state: State<'_, AppState>, name: String) -> Result<String, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || crate::docket_session::open_locked(&s.store, &s.herdr(), &name))
        .await
        .map_err(err)?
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
        crate::toolconfig::write(&s.store, &settings)?;
        s.reload_tools()?;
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
                plugin: "github".into(),
                config: [("repo".to_string(), repo), ("events".to_string(), "pr-all,issue-all".to_string())].into(),
                paused: false,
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
        let doc = std::fs::read_to_string(store.item_dir(&first.slug).join("doc.md")).unwrap();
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
        // Bound: the data folder, then each plugin directory labelled by its place in the docket.
        let a = crate::docket::attach(&store, "docket", &item).unwrap();
        item.docket = Some(crate::store::DocketBinding { name: "docket".into(), cwd: a.cwd.clone(), dirs: a.dirs() });
        store.write_item(&item).unwrap();
        let roots = super::item_roots_of(&store, &item.slug).unwrap();
        assert_eq!(roots[0].path, a.cwd);
        assert_eq!(roots[1].label, "code/wt/one");
        assert!(super::item_roots_of(&store, "../x").is_err());
    }

    #[test]
    fn the_artifact_steps_terminal_opens_in_the_worktree() {
        let t = tempfile::tempdir().unwrap();
        let store = crate::store::Store::new(t.path());
        crate::docket::tests::ready_docket(&store, "docket");
        let mut item = crate::docket::tests::sample_item("manual-0123456789ab");
        store.write_item(&item).unwrap();
        let slug = item.slug.clone();
        // No worktree yet: every step opens in the item's folder.
        assert_eq!(super::shell_cwd(&store, &slug, Some("artifact")), store.item_dir(&slug));
        let a = crate::docket::attach(&store, "docket", &item).unwrap();
        item.docket = Some(crate::store::DocketBinding { name: "docket".into(), cwd: a.cwd.clone(), dirs: a.dirs() });
        store.write_item(&item).unwrap();
        assert_eq!(super::shell_cwd(&store, &slug, None), a.cwd);
        assert_eq!(super::shell_cwd(&store, &slug, Some("artifact")), a.dirs()[0]);
    }

    #[test]
    fn slugs_cannot_escape() {
        assert!(super::check_slug("github-prs-0123456789ab").is_ok());
        for bad in ["", "../x", "a/b", "A", "x.md"] {
            assert!(super::check_slug(bad).is_err(), "{bad}");
        }
    }
}
