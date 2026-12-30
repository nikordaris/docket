//! Workspaces: a folder of the user's, and how Docket works in it.
//!
//! `workspaces/<name>/` (`name` is an id made from what the user calls it, see `names.rs`) holds:
//!
//! | Path | What it is |
//! | --- | --- |
//! | `workspace.json` | Docket's record: what the user calls it, the folder, and the agent it runs |
//! | `settings.json` | permission rules and other Claude settings, layered on the agent's |
//! | `AGENTS.md` | guidance for every session here |
//! | `rules/`, `skills/` | more guidance and skills, in Claude's formats; `skills/on-<event>/` handles an event (`events.rs`) |
//! | `worktrees/` | the git worktrees of its open items, when the folder is in a git repo (`worktree.rs`) |
//!
//! The folder is one the user already has. An item gets its own worktree of it when it's opened and
//! loses it when its session ends; Docket needs no repo setting, since the folder's git knows its remotes.
//! Sessions can write there, so [`check_folder`] refuses the home folder, anything above it, and
//! Docket's own. Removing a workspace never touches it.
//!
//! # Which workspace an item is in
//!
//! The one its source names ([`of_item`]). An item that's open keeps the one it was opened in until
//! its session ends, so changing a source never strands a worktree; an item whose source is gone
//! keeps its last one.
//!
//! # The agent
//!
//! One agent, in one session, plans an item, builds it and answers its review. `agents` in the record
//! is a map so other sessions (a reviewer, say) can get agents of their own; today it has one entry,
//! [`BUILD`], and without it Docket's `build` agent runs.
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
use crate::docket::{DocketError, Prepared};
use crate::names;
use crate::store::{ItemRecord, Store, WorkspaceRecord, write_atomic};
use crate::tools::Tools;
use crate::worktree;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub const GUIDANCE: &str = "AGENTS.md";
pub const SETTINGS: &str = "settings.json";
pub const RULES: &str = "rules";
pub const SKILLS: &str = "skills";

/// The session that works on an item, in a workspace's `agents`.
pub const BUILD: &str = "build";

const NEW_GUIDANCE: &str = "<!-- Guidance for every session in this workspace. The repo's own AGENTS.md and CLAUDE.md still apply. -->\n";

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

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

/// The folder a workspace can use for what the user gave (`~/` is their home): it exists, and it isn't
/// one a session shouldn't be able to write all of.
pub fn check_folder(store: &Store, folder: &str) -> Result<PathBuf, DocketError> {
    let bad = |m: String| DocketError::Config(m);
    let given = folder.trim();
    let home = dirs::home_dir();
    let path = match (given.strip_prefix('~'), &home) {
        (Some(rest), Some(h)) if rest.is_empty() || rest.starts_with('/') => h.join(rest.trim_start_matches('/')),
        _ => PathBuf::from(given),
    };
    if !path.is_absolute() {
        return Err(bad(format!("give the folder's full path, not `{given}`")));
    }
    let path = path.canonicalize().map_err(|_| bad(format!("there is no folder {}", path.display())))?;
    if !path.is_dir() {
        return Err(bad(format!("{} isn't a folder", path.display())));
    }
    let home = home.map(|h| h.canonicalize().unwrap_or(h));
    if path.parent().is_none() || home.is_some_and(|h| h.starts_with(&path)) {
        return Err(bad(format!("{} is too much for a workspace: sessions can change what's in it. Pick a project's folder", path.display())));
    }
    if path.starts_with(store.root.canonicalize().unwrap_or(store.root.clone())) {
        return Err(bad(format!("{} is in Docket's own folder. Pick a project's folder", path.display())));
    }
    Ok(path)
}

/// Make a workspace called `title` for `folder`, its id made from the title. It has the default agent.
pub fn create(store: &Store, title: &str, folder: &Path) -> Result<WorkspaceRecord, DocketError> {
    let title = names::clean(title).map_err(DocketError::Config)?;
    let folder = check_folder(store, &folder.to_string_lossy())?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    check_title(store, &title, None)?;
    let name = names::id_for(&title, "workspace", |id| store.workspace_dir(id).exists());
    let rec = WorkspaceRecord { title: names::title_for(&title, &name), name, folder, agents: BTreeMap::from([(BUILD.into(), agent::BUILD.into())]) };
    let dir = store.workspace_dir(&rec.name);
    fs::create_dir_all(dir.join(RULES))?;
    fs::create_dir_all(dir.join(SKILLS))?;
    write_atomic(&dir.join(GUIDANCE), NEW_GUIDANCE.as_bytes())?;
    write_atomic(&dir.join(SETTINGS), b"{}\n")?;
    store.write_workspace(&rec)?;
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

/// Point a workspace at another folder. Refused while an item is open in it, since its worktree is of
/// the old one.
pub fn set_folder(store: &Store, name: &str, folder: &str) -> Result<WorkspaceRecord, DocketError> {
    let folder = check_folder(store, folder)?;
    if read(store, name)?.folder != folder {
        let open: Vec<String> = open_items(store, name)?.into_iter().map(|i| i.title).collect();
        if !open.is_empty() {
            return Err(DocketError::Busy(format!("end the Claude sessions of these items first: {}", open.join(", "))));
        }
    }
    update(store, name, |r| r.folder = folder)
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

/// Delete a workspace: what Docket keeps about it, not the user's folder. Refused while a source or an
/// open item uses it.
pub fn remove(store: &Store, name: &str) -> Result<(), DocketError> {
    let rec = read(store, name)?;
    let used = used_by(store, name)?;
    if !used.is_empty() {
        return Err(DocketError::Busy(format!("workspace {} is in use by {}", rec.label(), used.join(", "))));
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(fs::remove_dir_all(store.workspace_dir(name))?)
}

// ---- Its agent ------------------------------------------------------------

/// The agent `rec` runs. Docket's `build` agent when it doesn't say.
pub fn agent_name(rec: Option<&WorkspaceRecord>) -> String {
    rec.and_then(|r| r.agents.get(BUILD)).cloned().unwrap_or_else(|| agent::BUILD.into())
}

/// Say which agent works on the workspace's items, from their next session. It must exist.
pub fn set_agent(store: &Store, name: &str, agent: &str) -> Result<WorkspaceRecord, DocketError> {
    agent::load(store, agent).map_err(DocketError::Config)?;
    update(store, name, |r| drop(r.agents.insert(BUILD.into(), agent.into())))
}

/// The workspaces that run agent `name`.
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

/// The agent a session in `rec` runs, with the workspace's settings layered on its own.
pub fn session_agent(store: &Store, rec: Option<&WorkspaceRecord>) -> Result<Agent, String> {
    let mut a = agent::load(store, &agent_name(rec))?;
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

/// Give an item what it works in: a worktree of the workspace's folder, or the folder itself.
pub fn prepare(tools: &Tools, store: &Store, rec: &WorkspaceRecord, item: &ItemRecord) -> Result<Prepared, DocketError> {
    worktree::prepare(tools, store, rec, item).map_err(|e| DocketError::Folder(rec.label().into(), e))
}

/// Undo [`prepare`] for an item whose session has ended. The item's own folder, with its notes, stays,
/// and so does the user's. Returns what went wrong, if anything did.
pub fn release(tools: &Tools, store: &Store, item: &ItemRecord) -> Vec<String> {
    let Ok(Some(rec)) = of_item(store, item) else { return vec![] };
    worktree::release(tools, store, &rec, &item.slug).err().map(|e| format!("{}: {e}", rec.label())).into_iter().collect()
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
    use crate::docket::{self, attach, tests::{binding, folder, ready_docket, sample_item}};
    use crate::hooks;
    use crate::worktree::tests::{git, repo_at};

    const SLUG: &str = "manual-0123456789ab";

    /// A docket and a workspace `code`, and an item in them.
    fn setup() -> (tempfile::TempDir, Store, ItemRecord) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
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
        let dir = folder(&store, "web");
        let w = create(&store, "  Web App ", &dir).unwrap();
        assert_eq!((w.name.as_str(), w.title.as_deref(), w.label()), ("web-app", Some("Web App"), "Web App"));
        assert_eq!(read(&store, "web-app").unwrap(), w, "recorded in the folder named by its id");
        for f in ["AGENTS.md", "settings.json", "rules", "skills"] {
            assert!(store.workspace_dir("web-app").join(f).exists(), "{f} is there to edit");
        }
        assert!(matches!(create(&store, "web app", &dir), Err(DocketError::Exists(_))), "looks the same");
        assert!(matches!(create(&store, " ", &dir), Err(DocketError::Config(_))));
        assert_eq!(create(&store, "Web/App", &dir).unwrap().name, "web-app-2");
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
    fn a_folder_sessions_shouldnt_have_is_refused() {
        let (t, store, _) = setup();
        let home = dirs::home_dir().unwrap();
        fs::write(t.path().join("file"), "x").unwrap();
        std::os::unix::fs::symlink(&home, t.path().join("home")).unwrap();
        for (bad, why) in [
            ("/", "too much"),
            ("~", "too much"),
            (home.to_str().unwrap(), "too much"),
            (home.parent().unwrap().to_str().unwrap(), "too much"),
            (t.path().join("home").to_str().unwrap(), "too much"),
            (store.docket_dir("web").to_str().unwrap(), "Docket's own"),
            (t.path().join("file").to_str().unwrap(), "isn't a folder"),
            (t.path().join("none").to_str().unwrap(), "no folder"),
            ("web", "full path"),
            ("", "full path"),
        ] {
            let e = create(&store, "x", Path::new(bad)).unwrap_err().to_string();
            assert!(e.contains(why), "{bad}: {e}");
        }
        assert!(!store.workspace_dir("x").exists(), "a refused one leaves nothing");
    }

    #[test]
    fn two_dockets_share_a_folder_and_each_item_gets_a_worktree_docket_never_writes_in() {
        let t = tempfile::tempdir().unwrap();
        let code = t.path().join("code");
        repo_at(&code);
        let store = Store::new(t.path().join("docket"));
        crate::sync::tests::fake_source_in(&store, "web", "prs");
        crate::sync::tests::fake_source_in(&store, "ops", "prs");
        agent::ensure_defaults(&store).unwrap();
        create(&store, "site", &code).unwrap();
        let skill = store.workspace_dir("site").join("skills/on-work-accepted");
        fs::create_dir_all(&skill).unwrap();
        fs::write(skill.join("SKILL.md"), "Publish as the repo's CONTRIBUTING.md says.").unwrap();
        fs::write(store.workspace_dir("site").join(GUIDANCE), "Small commits.").unwrap();

        let (herdr, tools) = (crate::session::tests::FakeHerdr::default(), Tools::current());
        let mut dirs = Vec::new();
        for (d, slug) in [("web", "manual-aaaaaaaaaaaa"), ("ops", "manual-bbbbbbbbbbbb")] {
            docket::set_source_workspace(&store, d, "prs", Some("site")).unwrap();
            let mut i = sample_item(slug);
            i.source = "prs".into();
            i.docket = Some(crate::store::DocketBinding { name: d.into(), cwd: store.docket_item_dir(d, slug), dirs: vec![], workspace: None });
            store.write_item(&i).unwrap();
            crate::session::open_item(&store, &tools, &herdr, slug).unwrap();
            let p = crate::events::prompt(&store, slug, crate::events::WORK_ACCEPTED, json!({})).unwrap();
            assert!(p.contains("CONTRIBUTING.md says"), "{p}");
            dirs.extend(store.read_item(slug).unwrap().unwrap().docket.unwrap().dirs);
        }
        let own = store.workspace_dir("site").canonicalize().unwrap();
        assert_eq!(dirs, ["manual-aaaaaaaaaaaa", "manual-bbbbbbbbbbbb"].map(|s| own.join("worktrees").join(s)));
        for d in dirs.iter().chain([&code]) {
            assert_eq!(git(d, &["status", "--porcelain", "--ignored"]), "", "nothing of Docket's in {}", d.display());
        }
        assert_eq!(used_by(&store, "site").unwrap().len(), 4, "two sources, two open items");
        assert!(remove(&store, "site").unwrap_err().to_string().contains("in use by source ops/prs, source web/prs"));
        crate::session::close_item(&store, &tools, &herdr, "manual-aaaaaaaaaaaa", false).unwrap();
        assert!(!dirs[0].exists() && dirs[1].exists() && code.join("a.txt").exists());
    }

    #[test]
    fn an_open_item_keeps_its_workspace_when_its_source_changes() {
        let (_t, store, mut item) = setup();
        crate::sync::tests::fake_source_in(&store, "web", "prs");
        let other = folder(&store, "other");
        create(&store, "other", &other).unwrap();
        docket::set_source_workspace(&store, "web", "prs", Some("code")).unwrap();
        item.source = "prs".into();
        item.docket.as_mut().unwrap().workspace = None;
        store.write_item(&item).unwrap();
        let of = || of_item(&store, &store.read_item(SLUG).unwrap().unwrap()).unwrap().map(|w| w.name);
        let (herdr, tools) = (crate::session::tests::FakeHerdr::default(), Tools::current());
        crate::session::open_item(&store, &tools, &herdr, SLUG).unwrap();
        let wt = store.read_item(SLUG).unwrap().unwrap().docket.unwrap().dirs[0].clone();

        docket::set_source_workspace(&store, "web", "prs", Some("other")).unwrap();
        assert_eq!(of().as_deref(), Some("code"));
        assert!(remove(&store, "code").unwrap_err().to_string().contains("item \"Look at this\""));
        assert!(matches!(set_folder(&store, "code", other.to_str().unwrap()), Err(DocketError::Busy(_))));
        let mine = read(&store, "code").unwrap().folder;
        set_folder(&store, "code", mine.to_str().unwrap()).unwrap();
        crate::session::close_item(&store, &tools, &herdr, SLUG, false).unwrap();
        assert!(!wt.exists(), "released where it was prepared");
        assert_eq!(of().as_deref(), Some("other"));
        assert_eq!(set_folder(&store, "code", other.to_str().unwrap()).unwrap().folder, other);
        remove(&store, "code").unwrap();
        assert!(!store.workspace_dir("code").exists());
        assert!(mine.join("a.txt").exists() && other.join("a.txt").exists(), "the user's folders stay");
        // Its source removed: the item stays in the workspace the source had.
        docket::remove_source(&store, "web", "prs").unwrap();
        assert_eq!(of().as_deref(), Some("other"));
    }

    #[test]
    fn release_keeps_notes() {
        let (_t, store, mut item) = setup();
        let tools = Tools::current();
        let a = attach(&store, &tools, "web", &item).unwrap();
        item.docket.as_mut().unwrap().dirs = a.dirs();
        fs::write(a.cwd.join("notes/n.md"), "kept").unwrap();
        assert!(release(&tools, &store, &item).is_empty());
        assert!(!a.dirs()[0].exists() && a.cwd.join("notes/n.md").exists());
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
            create(&store, w, &folder(&store, w)).unwrap();
            set_agent(&store, w, "dev").unwrap();
            write_settings(&store, w, s);
        }
        let session = |w: &str| {
            let a = session_agent(&store, Some(&read(&store, w).unwrap())).unwrap();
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
        assert!(session_agent(&store, Some(&read(&store, "loose").unwrap())).unwrap_err().contains("JSON object"));
    }

    #[test]
    fn a_workspace_runs_one_agent() {
        let (_t, store, _) = setup();
        assert_eq!((agent_name(Some(&read(&store, "code").unwrap())), agent_name(None)), ("build".into(), "build".into()));
        agent::copy(&store, agent::BUILD, "careful").unwrap();
        let w = set_agent(&store, "code", "careful").unwrap();
        assert_eq!(session_agent(&store, Some(&w)).unwrap().name, "careful");
        assert_eq!(using_agent(&store, "careful").unwrap(), ["code"]);
        assert!(set_agent(&store, "code", "nobody").is_err());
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
