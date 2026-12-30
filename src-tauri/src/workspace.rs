//! Workspaces: a repo and how Docket works in it. One workspace serves sources in any docket.
//!
//! `workspaces/<name>/` (`name` is an id made from what the user calls it, see `names.rs`) holds:
//!
//! | Path | What it is |
//! | --- | --- |
//! | `workspace.json` | Docket's record: what the user calls it, the workspace plugin, its config and status, and the agent for each stage |
//! | `checkout/` | the plugin's own folder (git: the clone and one worktree per item) |
//! | `settings.json` | permission rules and other Claude settings, layered on the agent's |
//! | `AGENTS.md` | guidance for every session here |
//! | `rules/`, `skills/` | more guidance and skills, in Claude's formats; `skills/on-<event>/` handles an event (`events.rs`) |
//!
//! The plugin sets `checkout/` up once (`add`), gives an item directories to work in when it's
//! opened (`prepare`) and takes them back when its session ends (`release`). The contract is
//! `workspace-plugins/README.md`.
//!
//! # Which workspace an item is in
//!
//! The one its source names ([`of_item`]). An item that's open keeps the one it was opened in until
//! its session ends, so changing a source never strands a worktree; an item whose source is gone
//! keeps its last one.
//!
//! # Stages
//!
//! `agents` in the record maps a stage of an item's life to the agent that handles it. Stage names are
//! data: Docket runs `plan` and `build` today ([`STAGES`]), and a workspace may name others. Both
//! default to the `build` agent, so one session plans and then builds. When the two differ, approving
//! the plan starts a new session with the build stage's agent (`session::approve_plan`).
//!
//! # Layering
//!
//! A session's Claude settings are, in order:
//! 1. its agent's `settings.json`;
//! 2. the workspace's `settings.json`, layered over it ([`layer`]). Lists add up and other values are
//!    replaced, except that a permission rule the workspace names moves to the list the workspace puts
//!    it in. So a workspace can allow what the agent asks about, or refuse what it allows, by naming
//!    the same rule;
//! 3. Docket's baseline (`hooks::settings_json`), which neither can turn off.
//!
//! Claude Code then applies deny before ask before allow. So a narrower rule doesn't undo a wider
//! one: to loosen `Bash(git push:*)`, name that rule, not `Bash(git push origin:*)`.
//!
//! # Docket never writes in the repo
//!
//! A session starts in the item's data folder, not the repo. [`install_guidance`] puts the agent's
//! and the workspace's guidance in that folder's `.claude/`, where Claude Code loads it. Copies, not
//! links, because the session's sandbox can't read the workspace's folder. They're refreshed whenever
//! a session starts, and the session can't edit them (`hooks.rs`).
use crate::agent::{self, Agent};
use crate::docket::{DocketError, Prepared, PrepareOutput, load_manifest, valid_name};
use crate::names;
use crate::plugin;
use crate::source::{self, Limits, Program};
use crate::store::{ItemRecord, PluginKind, Store, WorkspaceRecord, WorkspaceStatus, write_atomic};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const ADD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
pub const PREPARE_TIMEOUT: Duration = Duration::from_secs(5 * 60);

/// The plugin's folder in a workspace.
pub const CHECKOUT: &str = "checkout";
pub const GUIDANCE: &str = "AGENTS.md";
pub const SETTINGS: &str = "settings.json";
pub const RULES: &str = "rules";
pub const SKILLS: &str = "skills";

/// The stages Docket runs sessions for.
pub const PLAN: &str = "plan";
pub const BUILD: &str = "build";
pub const STAGES: [&str; 2] = [PLAN, BUILD];

const NEW_GUIDANCE: &str = "<!-- Guidance for every session in this workspace. The repo's own AGENTS.md and CLAUDE.md still apply. -->\n";

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub fn checkout_dir(store: &Store, name: &str) -> PathBuf {
    store.workspace_dir(name).join(CHECKOUT)
}

pub fn read(store: &Store, name: &str) -> Result<WorkspaceRecord, DocketError> {
    store.read_workspace(name)?.ok_or_else(|| DocketError::NoWorkspace(name.into()))
}

/// Read-modify-write one record under a lock, so a setup finishing doesn't lose another change.
fn update(store: &Store, name: &str, f: impl FnOnce(&mut WorkspaceRecord)) -> Result<WorkspaceRecord, DocketError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut rec = read(store, name)?;
    f(&mut rec);
    store.write_workspace(&rec)?;
    Ok(rec)
}

/// Make the folder of a new workspace. A link there is a docket from when `workspaces/` held them: the
/// workspace takes the name, and links inside it keep the paths that went through the old one working.
pub(crate) fn claim_dir(store: &Store, name: &str) -> Result<PathBuf, DocketError> {
    let dir = store.workspace_dir(name);
    if fs::symlink_metadata(&dir).is_ok_and(|m| m.file_type().is_symlink()) {
        let old = store.docket_dir(name);
        fs::remove_file(&dir)?;
        fs::create_dir_all(&dir)?;
        #[cfg(unix)]
        for e in fs::read_dir(&old).into_iter().flatten().flatten() {
            let n = e.file_name();
            let ours = [CHECKOUT, RULES, SKILLS].iter().any(|x| n == *x);
            if e.path().is_dir() && !ours {
                std::os::unix::fs::symlink(Path::new("../../dockets").join(name).join(&n), dir.join(&n))?;
            }
        }
    } else if dir.exists() {
        return Err(DocketError::Exists(format!("workspace {name}")));
    } else {
        fs::create_dir_all(&dir)?;
    }
    Ok(dir)
}

/// Write a new workspace's record and the files the user edits.
pub(crate) fn write_new(store: &Store, rec: &WorkspaceRecord) -> io::Result<()> {
    let dir = store.workspace_dir(&rec.name);
    fs::create_dir_all(dir.join(RULES))?;
    fs::create_dir_all(dir.join(SKILLS))?;
    for (f, text) in [(GUIDANCE, NEW_GUIDANCE), (SETTINGS, "{}\n")] {
        if !dir.join(f).exists() {
            write_atomic(&dir.join(f), text.as_bytes())?;
        }
    }
    store.write_workspace(rec)
}

/// Check the request and record a workspace called `title` as `creating`, its id made from the title.
/// Fast; call [`add`] with the record's `name` next.
pub fn begin_add(store: &Store, title: &str, plugin: &str, config: BTreeMap<String, String>) -> Result<WorkspaceRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let m = load_manifest(&store.workspace_plugin_dir(plugin))?;
    if !store.is_enabled_of(PluginKind::Workspace, plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    check_title(store, &title, None)?;
    // A link there is an old docket's, which the new workspace takes over (`claim_dir`).
    let taken = |id: &str| fs::symlink_metadata(store.workspace_dir(id)).is_ok_and(|m| !m.file_type().is_symlink());
    let name = names::id_for(&title, "workspace", taken);
    claim_dir(store, &name)?;
    let rec = WorkspaceRecord {
        title: names::title_for(&title, &name),
        name,
        plugin: Some(plugin.into()),
        config,
        status: WorkspaceStatus::Creating,
        error: None,
        agents: default_agents(),
    };
    write_new(store, &rec)?;
    Ok(rec)
}

/// No workspace but `own` may be called `title`.
fn check_title(store: &Store, title: &str, own: Option<&str>) -> Result<(), DocketError> {
    let clash = store.list_workspaces()?.iter().any(|w| own != Some(w.name.as_str()) && names::same(w.label(), title));
    if clash { Err(DocketError::Exists(format!("workspace {title}"))) } else { Ok(()) }
}

/// Call a workspace something else. Its id and folder stay, so what uses it does too.
pub fn rename(store: &Store, name: &str, title: &str) -> Result<WorkspaceRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut rec = read(store, name)?;
    check_title(store, &title, Some(name))?;
    rec.title = names::title_for(&title, name);
    store.write_workspace(&rec)?;
    Ok(rec)
}

fn default_agents() -> BTreeMap<String, String> {
    STAGES.iter().map(|s| (s.to_string(), agent::BUILD.to_string())).collect()
}

/// The plugin's program, set up to run in the workspace's `checkout/`.
fn program(store: &Store, rec: &WorkspaceRecord, plugin: &str) -> Result<Program, DocketError> {
    let dir = store.workspace_plugin_dir(plugin);
    let m = load_manifest(&dir)?;
    if !store.is_enabled_of(PluginKind::Workspace, plugin)? {
        return Err(DocketError::Disabled(plugin.into()));
    }
    let own = checkout_dir(store, &rec.name);
    fs::create_dir_all(&own)?;
    Ok(Program {
        exec: dir.join(&m.exec),
        cwd: own.clone(),
        env: m.env,
        extra_env: vec![
            ("DOCKET_DIR".into(), own.display().to_string()),
            ("DOCKET_WORKSPACE".into(), store.workspace_dir(&rec.name).display().to_string()),
        ],
    })
}

fn limits(timeout: Duration) -> Limits {
    Limits { timeout, ..Limits::default() }
}

/// Run the plugin's `add` and record `ready` or `error`. Slow (clones and the like).
pub fn add(store: &Store, name: &str) -> Result<WorkspaceRecord, DocketError> {
    let rec = read(store, name)?;
    let res = match &rec.plugin {
        None => Ok(String::new()),
        Some(p) => {
            let input = serde_json::to_vec(&json!({ "workspace": name, "name": name, "config": rec.config })).expect("serializable");
            program(store, &rec, p).and_then(|p| source::run_program(&p, "add", Some(&input), limits(ADD_TIMEOUT)).map_err(Into::into))
        }
    };
    update(store, name, |r| {
        (r.status, r.error) = match &res {
            Ok(_) => (WorkspaceStatus::Ready, None),
            Err(e) => (WorkspaceStatus::Error, Some(e.to_string())),
        };
    })
}

/// Mark a workspace `creating` again so [`add`] can rerun it.
pub fn begin_retry(store: &Store, name: &str) -> Result<(), DocketError> {
    update(store, name, |r| {
        r.status = WorkspaceStatus::Creating;
        r.error = None;
    })
    .map(|_| ())
}

/// The open items working in workspace `name`: with a session, or directories still prepared.
fn open_items(store: &Store, name: &str) -> Result<Vec<ItemRecord>, DocketError> {
    let mut out = Vec::new();
    for i in store.list_items()? {
        let open = i.session.is_some() || i.docket.as_ref().is_some_and(|b| !b.dirs.is_empty());
        if open && of_item(store, &i).ok().flatten().is_some_and(|w| w.name == name) {
            out.push(i);
        }
    }
    Ok(out)
}

/// What uses workspace `name`, in words: sources as `docket/source`, and open items by title.
pub fn used_by(store: &Store, name: &str) -> Result<Vec<String>, DocketError> {
    let sources = store.list_sources()?.into_iter().filter(|(_, s)| s.workspace.as_deref() == Some(name));
    let mut out: Vec<String> = sources.map(|(d, s)| format!("source {}/{}", store.docket_label(&d), s.label())).collect();
    out.extend(open_items(store, name)?.into_iter().map(|i| format!("item \"{}\"", i.title)));
    Ok(out)
}

/// Give a workspace new plugin settings. Its `checkout/` was set up from the old ones (a clone, say),
/// so it's deleted and the workspace marked `creating`; call [`add`] next. Refused while it is still
/// being set up, or while an item is open in it. Returns `false`, changing nothing, when the
/// settings are the same.
pub fn begin_reconfigure(store: &Store, name: &str, config: BTreeMap<String, String>) -> Result<bool, DocketError> {
    let rec = read(store, name)?;
    let Some(plugin) = &rec.plugin else {
        return Err(DocketError::Config("this workspace has no plugin to configure".into()));
    };
    let m = load_manifest(&store.workspace_plugin_dir(plugin))?;
    let config = plugin::normalize_config(&m, &config).map_err(DocketError::Config)?;
    if config == rec.config {
        return Ok(false);
    }
    if rec.status == WorkspaceStatus::Creating {
        return Err(DocketError::Busy(format!("{} is still being set up", rec.label())));
    }
    let open = open_items(store, name)?;
    if !open.is_empty() {
        let titles: Vec<String> = open.into_iter().map(|i| i.title).collect();
        return Err(DocketError::Busy(format!("end the Claude sessions of these items first: {}", titles.join(", "))));
    }
    let dir = checkout_dir(store, name);
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    update(store, name, |r| {
        r.config = config;
        r.status = WorkspaceStatus::Creating;
        r.error = None;
    })?;
    Ok(true)
}

/// Delete a workspace and its folder. Refused while a source or an open item uses it.
pub fn remove(store: &Store, name: &str) -> Result<(), DocketError> {
    let rec = read(store, name)?;
    if rec.status == WorkspaceStatus::Creating {
        return Err(DocketError::Busy(format!("{} is still being set up", rec.label())));
    }
    let used = used_by(store, name)?;
    if !used.is_empty() {
        return Err(DocketError::Busy(format!("workspace {} is in use by {}", rec.label(), used.join(", "))));
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(fs::remove_dir_all(store.workspace_dir(name))?)
}

// ---- Stages and agents ----------------------------------------------------

/// The agent `rec` runs for `stage`. A stage it doesn't name gets the `build` agent.
pub fn stage_agent(rec: Option<&WorkspaceRecord>, stage: &str) -> String {
    rec.and_then(|r| r.agents.get(stage)).cloned().unwrap_or_else(|| agent::BUILD.into())
}

/// Say which agent handles each of `stages`; stages not named keep theirs. The agents must exist.
pub fn set_agents(store: &Store, name: &str, stages: BTreeMap<String, String>) -> Result<WorkspaceRecord, DocketError> {
    for (stage, a) in &stages {
        if !valid_name(stage) {
            return Err(DocketError::BadName(stage.clone()));
        }
        agent::load(store, a).map_err(DocketError::Config)?;
    }
    update(store, name, |r| r.agents.extend(stages))
}

/// The workspaces that run agent `name` for some stage.
pub fn using_agent(store: &Store, name: &str) -> io::Result<Vec<String>> {
    Ok(store.list_workspaces()?.into_iter().filter(|w| w.agents.values().any(|a| a == name)).map(|w| w.label().to_string()).collect())
}

/// The workspace's `settings.json`, checked: a JSON object.
pub fn parse_settings(text: &str) -> Result<Value, String> {
    match serde_json::from_str::<Value>(text) {
        Ok(v) if v.is_object() => Ok(v),
        Ok(_) => Err("settings must be a JSON object".into()),
        Err(e) => Err(e.to_string()),
    }
}

/// `over` (a workspace's settings) layered on `under` (an agent's): see the module doc.
pub fn layer(under: &Value, over: &Value) -> Value {
    const LISTS: [&str; 3] = ["allow", "ask", "deny"];
    let mut v = if under.is_object() { under.clone() } else { json!({}) };
    let named: Vec<&Value> = LISTS.iter().filter_map(|l| over["permissions"][l].as_array()).flatten().collect();
    for l in LISTS {
        if let Some(a) = v.get_mut("permissions").and_then(|p| p.get_mut(l)).and_then(Value::as_array_mut) {
            a.retain(|r| !named.contains(&r));
        }
    }
    crate::hooks::merge(&mut v, over.clone());
    v
}

/// The agent a session in `rec` runs for `stage`, with the workspace's settings layered on its own.
pub fn session_agent(store: &Store, rec: Option<&WorkspaceRecord>, stage: &str) -> Result<Agent, String> {
    let mut a = agent::load(store, &stage_agent(rec, stage))?;
    if let Some(r) = rec {
        let p = store.workspace_dir(&r.name).join(SETTINGS);
        match fs::read_to_string(&p) {
            Ok(t) => a.settings = layer(&a.settings, &parse_settings(&t).map_err(|e| format!("{}: {e}", p.display()))?),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("{}: {e}", p.display())),
        }
    }
    Ok(a)
}

// ---- Items ----------------------------------------------------------------

/// The workspace `item` is worked in: see the module doc. An error when its source names one that
/// isn't there.
pub fn of_item(store: &Store, item: &ItemRecord) -> Result<Option<WorkspaceRecord>, DocketError> {
    let Some(b) = &item.docket else { return Ok(None) };
    let src = store.read_source(&b.name, &item.source)?;
    let open = item.session.is_some() || !b.dirs.is_empty();
    match src {
        Some(s) if !(open && b.workspace.is_some()) => s.workspace.map(|w| read(store, &w)).transpose(),
        // Open, or its source is gone: the one it was in, if that's still there.
        _ => Ok(b.workspace.as_ref().map(|w| store.read_workspace(w)).transpose()?.flatten()),
    }
}

/// The stdin `prepare` and `release` get.
fn item_input(rec: &WorkspaceRecord, item: &ItemRecord, item_dir: &Path) -> Vec<u8> {
    let input = json!({
        "workspace": rec.name,
        "name": rec.name,
        "docket": item.docket.as_ref().map(|b| &b.name),
        "config": rec.config,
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

/// Run the plugin's `prepare` for an item: the directories it works in, and a note about them.
pub fn prepare(store: &Store, rec: &WorkspaceRecord, item: &ItemRecord, item_dir: &Path) -> Result<Prepared, DocketError> {
    if rec.status != WorkspaceStatus::Ready {
        return Err(DocketError::NotReady(rec.name.clone()));
    }
    let none = Prepared { plugin: rec.name.clone(), dirs: vec![], context: None };
    let Some(plugin) = &rec.plugin else { return Ok(none) };
    let input = item_input(rec, item, item_dir);
    let out = source::run_program(&program(store, rec, plugin)?, "prepare", Some(&input), limits(PREPARE_TIMEOUT))?;
    if out.trim().is_empty() {
        return Ok(none);
    }
    let bad = |msg: String| DocketError::BadDir(plugin.clone(), msg);
    let out: PrepareOutput = serde_json::from_str(&out).map_err(|e| bad(e.to_string()))?;
    let own = checkout_dir(store, &rec.name).canonicalize()?;
    let mut dirs = Vec::new();
    for d in out.dirs {
        let p = own.join(&d).canonicalize().map_err(|e| bad(format!("{}: {e}", d.display())))?;
        if !p.starts_with(&own) || !p.is_dir() {
            return Err(bad(format!("{} is not a folder inside {}", p.display(), own.display())));
        }
        dirs.push(p);
    }
    Ok(Prepared { dirs, context: out.context.filter(|c| !c.trim().is_empty()), ..none })
}

/// Undo [`prepare`] for an item whose session has ended (the git plugin removes its worktree). The
/// item's own folder, with its notes, stays. Returns what went wrong, if anything did.
pub fn release(store: &Store, item: &ItemRecord) -> Vec<String> {
    let Ok(Some(rec)) = of_item(store, item) else { return vec![] };
    let (Some(plugin), Some(b)) = (&rec.plugin, &item.docket) else { return vec![] };
    if rec.status != WorkspaceStatus::Ready {
        return vec![];
    }
    let input = item_input(&rec, item, &store.docket_item_dir(&b.name, &item.slug));
    let res = program(store, &rec, plugin)
        .and_then(|p| source::run_program(&p, "release", Some(&input), limits(PREPARE_TIMEOUT)).map_err(Into::into));
    res.err().map(|e| format!("{}: {e}", rec.name)).into_iter().collect()
}

// ---- Guidance -------------------------------------------------------------

/// Copy a folder's files, following links, into `to`.
pub(crate) fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let (src, dst) = (e.path(), to.join(e.file_name()));
        if src.is_dir() {
            copy_dir(&src, &dst)?;
        } else {
            fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

/// Claude Code matches a rule's `paths` against the folder that holds its `.claude/`. Here that's the
/// item's folder, and the repo is elsewhere, so the rule would never load. In the session's copy,
/// `paths` becomes a line saying which files it's about, and the rule loads from the start.
fn widen_rules(dir: &Path) -> io::Result<()> {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            widen_rules(&p)?;
            continue;
        }
        let Ok(text) = fs::read_to_string(&p) else { continue };
        let (front, body) = agent::split_frontmatter(&text);
        let paths = match front.and_then(|f| serde_yaml_ng::from_str::<Value>(f).ok()).map(|v| v["paths"].clone()) {
            Some(Value::String(s)) => s,
            Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", "),
            _ => continue,
        };
        write_atomic(&p, format!("For files in the repo matching `{paths}`:\n\n{}", body.trim_start()).as_bytes())?;
    }
    Ok(())
}

/// Put the guidance of `agent` and `rec` in `data/.claude/`, for a session that starts in `data`
/// (the item's folder): the workspace's `AGENTS.md` as `CLAUDE.md`, and the `rules/` and `skills/` of
/// both, the workspace's winning when two have the same name. Replaces what an earlier session got.
/// Event skills aren't copied: Docket sends those itself (`events.rs`).
pub fn install_guidance(store: &Store, data: &Path, rec: Option<&WorkspaceRecord>, agent: &str) -> io::Result<()> {
    let claude = data.join(".claude");
    for d in [RULES, SKILLS] {
        match fs::remove_dir_all(claude.join(d)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
    }
    let _ = fs::remove_file(claude.join("CLAUDE.md"));
    let layers: Vec<PathBuf> = std::iter::once(agent::dir(store).join(agent)).chain(rec.map(|r| store.workspace_dir(&r.name))).collect();
    for from in &layers {
        if from.join(RULES).is_dir() {
            copy_dir(&from.join(RULES), &claude.join(RULES))?;
        }
        for e in fs::read_dir(from.join(SKILLS)).into_iter().flatten().flatten() {
            let name = e.file_name();
            let event = crate::events::DEFAULT_SKILLS.iter().any(|(ev, _)| name == *crate::events::skill_name(ev));
            if event || !e.path().is_dir() {
                continue;
            }
            let to = claude.join(SKILLS).join(&name);
            if to.exists() {
                fs::remove_dir_all(&to)?;
            }
            copy_dir(&e.path(), &to)?;
        }
    }
    widen_rules(&claude.join(RULES))?;
    let Some(r) = rec else { return Ok(()) };
    let text = fs::read_to_string(store.workspace_dir(&r.name).join(GUIDANCE)).unwrap_or_default();
    let text = crate::flow::strip_comments(&text);
    if !text.trim().is_empty() {
        write_atomic(&claude.join("CLAUDE.md"), format!("{}\n", text.trim()).as_bytes())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::docket::{self, attach, tests::{binding, fake_plugin, ready_docket, sample_item}};
    use crate::hooks;
    use crate::tools::Tools;

    const SLUG: &str = "manual-0123456789ab";

    fn repo(r: &str) -> BTreeMap<String, String> {
        BTreeMap::from([("repo".to_string(), r.to_string())])
    }

    /// A docket and a ready workspace `code`, and an item in them.
    fn setup() -> (tempfile::TempDir, Store, ItemRecord) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "web");
        agent::ensure_defaults(&store).unwrap();
        let mut item = sample_item(SLUG);
        item.docket = Some(binding(&store, "web", SLUG));
        store.write_item(&item).unwrap();
        (t, store, item)
    }

    #[test]
    fn a_workspace_keeps_the_name_the_user_typed_and_gets_an_id_from_it() {
        let (_t, store, _) = setup();
        let w = begin_add(&store, "  Web App ", "fake", repo("o/n")).unwrap();
        assert_eq!((w.name.as_str(), w.title.as_deref(), w.label()), ("web-app", Some("Web App"), "Web App"));
        assert_eq!(read(&store, "web-app").unwrap(), w, "recorded in the folder named by its id");
        assert!(matches!(begin_add(&store, "web app", "fake", repo("o/n")), Err(DocketError::Exists(_))), "looks the same");
        assert_eq!(begin_add(&store, "Web/App", "fake", repo("o/n")).unwrap().name, "web-app-2");
        assert_eq!(read(&store, "code").unwrap().title, None, "an id as typed isn't repeated");

        crate::sync::tests::fake_source_in(&store, "web", "prs");
        docket::rename_source(&store, "web", "prs", "GitHub PRs").unwrap();
        docket::set_source_workspace(&store, "web", "prs", Some("web-app")).unwrap();
        assert!(matches!(rename(&store, "web-app", "CODE"), Err(DocketError::Exists(_))));
        assert_eq!(rename(&store, "web-app", "Storefront").unwrap().label(), "Storefront");
        assert_eq!(used_by(&store, "web-app").unwrap(), ["source web/GitHub PRs"], "still used under its id");
        assert_eq!(rename(&store, "web-app", "WEB-APP").unwrap().label(), "WEB-APP", "its own name is free to it");
        assert_eq!(rename(&store, "web-app", "web-app").unwrap().title, None);
    }

    #[test]
    fn a_workspace_is_set_up_once_in_its_own_folder() {
        let (_t, store, _) = setup();
        let input = fs::read_to_string(checkout_dir(&store, "code").join("add.in")).unwrap();
        assert!(input.contains(r#""repo":"o/n""#) && input.contains(r#""workspace":"code""#), "{input}");
        for f in ["AGENTS.md", "settings.json", "rules", "skills"] {
            assert!(store.workspace_dir("code").join(f).exists(), "{f} is there to edit");
        }
        assert!(matches!(begin_add(&store, "code", "fake", repo("o/n")), Err(DocketError::Exists(_))));
        assert!(matches!(begin_add(&store, " ", "fake", repo("o/n")), Err(DocketError::Config(_))));
        assert!(matches!(begin_add(&store, "b", "fake", BTreeMap::new()), Err(DocketError::Config(_))));
        // Editing the plugin turns it off.
        fs::write(store.workspace_plugin_dir("fake").join("extra"), "x").unwrap();
        assert!(matches!(begin_add(&store, "b", "fake", repo("o/n")), Err(DocketError::Disabled(_))));
        assert!(!store.workspace_dir("b").exists(), "a refused one leaves nothing");
    }

    #[test]
    fn a_failed_setup_is_recorded_and_retried() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        fs::write(store.root.join("ctl/add.fail"), "").unwrap();
        begin_add(&store, "code", "fake", repo("o/n")).unwrap();
        let w = add(&store, "code").unwrap();
        assert!(w.status == WorkspaceStatus::Error && w.error.unwrap().contains("clone failed"));
        docket::create(&store, "web").unwrap();
        let mut item = sample_item(SLUG);
        item.docket = Some(binding(&store, "web", SLUG));
        assert!(matches!(attach(&store, "web", &item), Err(DocketError::NotReady(_))));
        fs::remove_file(store.root.join("ctl/add.fail")).unwrap();
        begin_retry(&store, "code").unwrap();
        assert_eq!(add(&store, "code").unwrap().status, WorkspaceStatus::Ready);
    }

    /// A real repo, as the bundled git plugin sets it up.
    fn git(dir: &Path, args: &[&str]) -> String {
        let out = std::process::Command::new("git").current_dir(dir).args(["-c", "user.name=t", "-c", "user.email=t@t"]).args(args).output().unwrap();
        assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stdout).unwrap()
    }

    #[test]
    fn two_dockets_share_one_clone_and_each_item_gets_a_worktree_docket_never_writes_in() {
        let t = tempfile::tempdir().unwrap();
        let origin = t.path().join("origin");
        fs::create_dir_all(&origin).unwrap();
        git(&origin, &["init", "-q", "-b", "main"]);
        fs::write(origin.join("CONTRIBUTING.md"), "Publish with make release.\n").unwrap();
        git(&origin, &["add", "."]);
        git(&origin, &["commit", "-qm", "one"]);

        let store = Store::new(t.path().join("docket"));
        crate::sync::tests::fake_source_in(&store, "web", "prs");
        crate::sync::tests::fake_source_in(&store, "ops", "prs");
        crate::app::install_bundled(&store).unwrap();
        agent::ensure_defaults(&store).unwrap();
        store.enable(PluginKind::Workspace, "git").unwrap();
        begin_add(&store, "site", "git", repo(origin.to_str().unwrap())).unwrap();
        assert_eq!(add(&store, "site").unwrap().error, None);
        let skill = store.workspace_dir("site").join("skills/on-work-accepted");
        fs::create_dir_all(&skill).unwrap();
        fs::write(skill.join("SKILL.md"), "Publish as the repo's CONTRIBUTING.md says.").unwrap();
        fs::write(store.workspace_dir("site").join(GUIDANCE), "Small commits.").unwrap();

        let herdr = crate::session::tests::FakeHerdr::default();
        let mut dirs = Vec::new();
        for (d, slug) in [("web", "manual-aaaaaaaaaaaa"), ("ops", "manual-bbbbbbbbbbbb")] {
            docket::set_source_workspace(&store, d, "prs", Some("site")).unwrap();
            let mut i = sample_item(slug);
            i.source = "prs".into();
            i.tags.clear();
            i.docket = Some(crate::store::DocketBinding { name: d.into(), cwd: store.docket_item_dir(d, slug), dirs: vec![], workspace: None });
            store.write_item(&i).unwrap();
            crate::session::open_item(&store, &Tools::current(), &herdr, slug).unwrap();
            let p = crate::events::prompt(&store, slug, crate::events::WORK_ACCEPTED, json!({})).unwrap();
            assert!(p.contains("CONTRIBUTING.md says"), "{p}");
            dirs.extend(store.read_item(slug).unwrap().unwrap().docket.unwrap().dirs);
        }
        let own = checkout_dir(&store, "site").canonicalize().unwrap();
        assert_eq!(dirs, ["manual-aaaaaaaaaaaa", "manual-bbbbbbbbbbbb"].map(|s| own.join("worktrees").join(s)));
        assert_eq!(git(&own.join("repo"), &["worktree", "list"]).lines().count(), 3, "one clone, two worktrees");
        for d in dirs.iter().chain([&own.join("repo")]) {
            assert_eq!(git(d, &["status", "--porcelain", "--ignored"]), "", "nothing of Docket's in {}", d.display());
        }
        assert_eq!(used_by(&store, "site").unwrap().len(), 4, "two sources, two open items");
        assert!(remove(&store, "site").unwrap_err().to_string().contains("in use by source ops/prs, source web/prs"));
    }

    #[test]
    fn an_open_item_keeps_its_workspace_when_its_source_changes() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        ready_docket(&store, "web");
        crate::sync::tests::fake_source_in(&store, "web", "prs");
        fake_plugin(&store);
        begin_add(&store, "other", "fake", repo("o/x")).unwrap();
        add(&store, "other").unwrap();
        docket::set_source_workspace(&store, "web", "prs", Some("code")).unwrap();
        let mut item = sample_item(SLUG);
        item.source = "prs".into();
        item.docket = Some(crate::store::DocketBinding { workspace: None, ..binding(&store, "web", SLUG) });
        store.write_item(&item).unwrap();
        let of = || of_item(&store, &store.read_item(SLUG).unwrap().unwrap()).unwrap().map(|w| w.name);
        let herdr = crate::session::tests::FakeHerdr::default();
        crate::session::open_item(&store, &Tools::current(), &herdr, SLUG).unwrap();

        docket::set_source_workspace(&store, "web", "prs", Some("other")).unwrap();
        assert_eq!(of().as_deref(), Some("code"));
        assert!(remove(&store, "code").unwrap_err().to_string().contains("item \"Look at this\""));
        assert!(matches!(begin_reconfigure(&store, "code", repo("o/new")), Err(DocketError::Busy(_))));
        crate::session::close_item(&store, &herdr, SLUG, false).unwrap();
        assert!(!checkout_dir(&store, "code").join("wt/one").exists(), "released where it was prepared");
        assert_eq!(of().as_deref(), Some("other"));
        remove(&store, "code").unwrap();
        assert!(!store.workspace_dir("code").exists());
        // Its source removed: the item stays in the workspace the source had.
        docket::remove_source(&store, "web", "prs").unwrap();
        assert_eq!(of().as_deref(), Some("other"));
    }

    #[test]
    fn directories_outside_the_checkout_are_refused() {
        let (_t, store, item) = setup();
        let out = |s: String| fs::write(store.root.join("ctl/prepare.out"), s).unwrap();
        out(format!(r#"{{"dirs":["{}"]}}"#, store.docket_dir("web").display()));
        assert!(matches!(attach(&store, "web", &item), Err(DocketError::BadDir(..))));
        out(r#"{"dirs":["../skills"]}"#.into());
        assert!(matches!(attach(&store, "web", &item), Err(DocketError::BadDir(..))));
        // No output at all is fine: the plugin has nothing per item.
        out(String::new());
        assert!(attach(&store, "web", &item).unwrap().dirs().is_empty());
    }

    #[test]
    fn new_settings_set_the_checkout_up_again() {
        let (_t, store, _) = setup();
        assert!(!begin_reconfigure(&store, "code", repo("o/n")).unwrap(), "the same ones");
        fs::write(checkout_dir(&store, "code").join("old.txt"), "x").unwrap();
        assert!(begin_reconfigure(&store, "code", repo("o/other")).unwrap());
        assert!(!checkout_dir(&store, "code").join("old.txt").exists());
        assert!(remove(&store, "code").unwrap_err().to_string().contains("still being set up"));
        assert_eq!(add(&store, "code").unwrap().config, repo("o/other"));
    }

    #[test]
    fn release_reports_what_fails_and_keeps_notes() {
        let (_t, store, mut item) = setup();
        let a = attach(&store, "web", &item).unwrap();
        item.docket.as_mut().unwrap().dirs = a.dirs();
        fs::write(a.cwd.join("notes/n.md"), "kept").unwrap();
        assert!(release(&store, &item).is_empty());
        assert!(!a.dirs()[0].exists() && a.cwd.join("notes/n.md").exists());
        fs::write(store.root.join("ctl/release.fail"), "").unwrap();
        let errs = release(&store, &item);
        assert!(errs.len() == 1 && errs[0].contains("code: ") && errs[0].contains("worktree busy"), "{errs:?}");
    }

    fn write_settings(store: &Store, ws: &str, v: Value) {
        fs::write(store.workspace_dir(ws).join(SETTINGS), v.to_string()).unwrap();
    }

    #[test]
    fn one_agent_is_allowed_in_one_workspace_and_refused_in_another() {
        let (_t, store, _) = setup();
        let own = json!({ "permissions": { "ask": ["Bash(make deploy:*)"], "allow": ["WebFetch"] }, "sandbox": { "network": { "allowedDomains": ["a.dev"] } } });
        fs::create_dir_all(agent::dir(&store).join("dev")).unwrap();
        fs::write(agent::path(&store, "dev"), "Work.").unwrap();
        fs::write(agent::settings_path(&store, "dev"), own.to_string()).unwrap();
        for (w, s) in [
            ("plain", json!({})),
            ("loose", json!({ "permissions": { "allow": ["Bash(make deploy:*)", "Bash", "Bash(gh pr merge:*)"], "defaultMode": "bypassPermissions" },
                              "sandbox": { "enabled": false, "network": { "allowedDomains": ["b.dev"] } }, "disableAllHooks": true })),
            ("tight", json!({ "permissions": { "deny": ["Bash(make deploy:*)", "WebFetch"] } })),
        ] {
            begin_add(&store, w, "fake", repo("o/n")).unwrap();
            set_agents(&store, w, BTreeMap::from([(BUILD.into(), "dev".into())])).unwrap();
            write_settings(&store, w, s);
        }
        let session = |w: &str| {
            let a = session_agent(&store, Some(&read(&store, w).unwrap()), BUILD).unwrap();
            assert_eq!(a.name, "dev");
            let p = Path::new("/x");
            let s = hooks::SessionSettings { agent: &a, bin: p, item: p, data: p, dirs: &[], locked: &[], mode: "default" };
            hooks::settings_json(&Tools::current(), &s)
        };
        // Which list a rule ends up in, as Claude Code applies them: deny, then ask, then allow.
        let verdict = |v: &Value, r: &str| ["deny", "ask", "allow"].into_iter().find(|l| v["permissions"][l].as_array().unwrap().contains(&json!(r)));
        let deploy = "Bash(make deploy:*)";
        assert_eq!(verdict(&session("plain"), deploy), Some("ask"));
        assert_eq!(verdict(&session("loose"), deploy), Some("allow"));
        assert_eq!(verdict(&session("tight"), deploy), Some("deny"));
        assert_eq!((verdict(&session("plain"), "WebFetch"), verdict(&session("tight"), "WebFetch")), (Some("allow"), Some("deny")));

        // Docket's baseline holds whatever the workspace says.
        let v = session("loose");
        assert_eq!(verdict(&v, "Bash(gh pr merge:*)"), Some("ask"));
        assert!(!v["permissions"]["allow"].as_array().unwrap().contains(&json!("Bash")), "a bare Bash would cover merging");
        assert_eq!((&v["sandbox"]["enabled"], &v["permissions"]["defaultMode"]), (&json!(true), &json!("default")));
        assert!(v.get("disableAllHooks").is_none());
        assert_eq!(v["sandbox"]["network"]["allowedDomains"], json!(["a.dev", "b.dev"]), "lists add up");
        write_settings(&store, "loose", json!([]));
        assert!(session_agent(&store, Some(&read(&store, "loose").unwrap()), BUILD).unwrap_err().contains("JSON object"));
    }

    #[test]
    fn stages_are_the_workspaces_to_name() {
        let (_t, store, _) = setup();
        agent::copy(&store, agent::PLAN, "critic").unwrap();
        let w = set_agents(&store, "code", BTreeMap::from([("review".into(), "critic".into())])).unwrap();
        // `review` is no stage Docket knows, and works like the ones it does.
        assert_eq!(session_agent(&store, Some(&w), "review").unwrap().name, "critic");
        assert_eq!((stage_agent(Some(&w), PLAN), stage_agent(Some(&w), BUILD)), ("build".into(), "build".into()));
        assert_eq!((stage_agent(Some(&w), "other"), stage_agent(None, PLAN)), ("build".into(), "build".into()));
        assert_eq!(using_agent(&store, "critic").unwrap(), ["code"]);
        assert!(set_agents(&store, "code", BTreeMap::from([("review".into(), "nobody".into())])).is_err());
    }

    #[test]
    fn a_session_gets_the_agents_and_the_workspaces_guidance() {
        let (_t, store, _) = setup();
        let put = |base: PathBuf, rel: &str, text: &str| write_atomic(&base.join(rel), text.as_bytes()).unwrap();
        let (a, w) = (agent::dir(&store).join("build"), store.workspace_dir("code"));
        put(a.clone(), "rules/tone.md", "Agent tone.");
        put(a.clone(), "rules/only.md", "Agent only.");
        put(a.clone(), "skills/lint/SKILL.md", "Agent lint.");
        put(a, "skills/lint/extra.md", "x");
        put(w.clone(), "rules/tone.md", "Workspace tone.");
        put(w.clone(), "rules/api/ts.md", "---\npaths:\n  - src/**/*.ts\n---\nWrap errors.");
        put(w.clone(), "skills/lint/SKILL.md", "Workspace lint.");
        put(w.clone(), "skills/on-work-accepted/SKILL.md", "Publish.");
        put(w.clone(), GUIDANCE, "<!-- hint -->\nRead the repo's CONTRIBUTING.md first.");
        let herdr = crate::session::tests::FakeHerdr::default();
        let open = || {
            crate::session::restart_item(&store, &Tools::current(), &herdr, SLUG, "Go.".into()).unwrap();
            store.docket_item_dir("web", SLUG).join(".claude")
        };
        let c = open();
        let text = |rel: &str| fs::read_to_string(c.join(rel)).unwrap_or_default();
        assert_eq!(text("CLAUDE.md"), "Read the repo's CONTRIBUTING.md first.\n");
        assert_eq!((text("rules/tone.md").as_str(), text("rules/only.md").as_str()), ("Workspace tone.", "Agent only."));
        assert_eq!(text("rules/api/ts.md"), "For files in the repo matching `src/**/*.ts`:\n\nWrap errors.");
        assert_eq!(text("skills/lint/SKILL.md"), "Workspace lint.");
        assert!(!c.join("skills/lint/extra.md").exists(), "a skill is replaced whole");
        assert!(!c.join("skills/on-work-accepted").exists(), "Docket sends event skills itself");
        // The session can't rewrite it, or its source.
        let v: Value = serde_json::from_slice(&fs::read(store.item_dir(SLUG).join("settings.json")).unwrap()).unwrap();
        let deny = v["permissions"]["deny"].to_string();
        for p in [c.canonicalize().unwrap().join("**"), agent::dir(&store).join("**"), store.workspaces_dir().join("*/settings.json"), store.workspaces_dir().join("*/skills/**")] {
            assert!(deny.contains(&format!("Edit(/{})", p.display())), "{}: {deny}", p.display());
        }
        assert!(v["sandbox"]["filesystem"]["denyWrite"].to_string().contains("/.claude\""));
        // What's removed is gone from the next session.
        fs::remove_dir_all(w.join(RULES)).unwrap();
        fs::write(w.join(GUIDANCE), NEW_GUIDANCE).unwrap();
        let c = open();
        assert!(!c.join("CLAUDE.md").exists() && !c.join("rules/api").exists());
    }
}
