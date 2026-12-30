//! Moves what each docket held before workspaces to where it lives now, when the app starts.
//!
//! Before, `dockets/<d>/` held workspace plugin instances (`docket.json`'s `plugins`, each with a
//! folder `<instance>/`), the docket's agents (`agents/`) and its event skills (`.claude/skills/`).
//! Now:
//! - **Instances** become workspaces: `<instance>/` moves to `workspaces/<w>/checkout/`, named after
//!   the instance, or `<docket>-<instance>` when another docket's has that name. A link stays at the old
//!   path, because running sessions hold it. Git's own links between a clone and its worktrees are
//!   rewritten: they go through the old path too, which a session's sandbox can't read.
//! - **Sources** point at their docket's workspace. A docket with several instances gave every item
//!   all of them, and a source has one, so its sources get the first; the others are there to pick.
//! - **Agents** the user edited or added join the agent list, as `<agent>-<docket>` when that name is
//!   taken by something different. The docket's workspaces run its edited `build`. Ones never edited are
//!   Docket's defaults, so they go.
//! - **Event skills** the user edited or added move to each of the docket's workspaces.
//! - A docket with edits but no instance gets a workspace with no plugin to hold them.
//!
//! The docket's own copies of its agents and skills go to `legacy/dockets/<d>/`, edited or not.
//!
//! A docket is done when `docket.json` no longer lists `plugins`, written last. Starting again after
//! a crash carries on: an instance that moved is a link to its workspace.
use crate::agent;
use crate::docket::DocketError;
use crate::events;
use crate::store::{DocketRecord, Store, WorkspaceRecord, WorkspaceStatus};
use crate::workspace::{self, CHECKOUT, SKILLS};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Deserialize)]
struct Instance {
    name: String,
    plugin: String,
    #[serde(default)]
    config: BTreeMap<String, String>,
    status: WorkspaceStatus,
    #[serde(default)]
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OldDocket {
    #[serde(default)]
    plugins: Option<Vec<Instance>>,
}

/// Move every docket that still has the old layout. A docket that fails is left for the next start,
/// and doesn't stop the others.
pub fn dockets(store: &Store) -> Vec<String> {
    let mut errors = Vec::new();
    for d in store.list_dockets().unwrap_or_default() {
        if let Err(e) = docket(store, &d.name) {
            errors.push(format!("{}: {e}", d.name));
        }
    }
    errors
}

fn docket(store: &Store, d: &str) -> Result<(), DocketError> {
    let dir = store.docket_dir(d);
    let old: OldDocket = serde_json::from_slice(&fs::read(dir.join("docket.json"))?).map_err(|e| DocketError::Config(e.to_string()))?;
    let Some(instances) = old.plugins else { return Ok(()) };
    let build = move_agents(store, d)?;
    let skills = edited_skills(&dir)?;

    let mut names = Vec::new();
    for i in &instances {
        names.push(move_instance(store, d, i, &build)?);
    }
    if names.is_empty() && (build != agent::BUILD || !skills.is_empty()) {
        names.push(new_workspace(store, d, d, None, &build)?);
    }
    for w in &names {
        for s in &skills {
            workspace::copy_dir(s, &store.workspace_dir(w).join(SKILLS).join(s.file_name().expect("a folder")))?;
        }
    }
    if let Some(w) = names.first() {
        let mut f = store.read_sources(d)?;
        f.sources.iter_mut().filter(|s| s.workspace.is_none()).for_each(|s| s.workspace = Some(w.clone()));
        store.write_sources(d, &f)?;
        point_items(store, d, w)?;
    }
    for old in [agent::AGENTS, ".claude"] {
        set_aside(store, d, old)?;
    }
    Ok(store.write_docket(&DocketRecord { name: d.into(), title: None })?)
}

/// Move docket `d`'s `rel` to `legacy/dockets/<d>/`.
fn set_aside(store: &Store, d: &str, rel: &str) -> std::io::Result<()> {
    let from = store.docket_dir(d).join(rel);
    if !from.exists() {
        return Ok(());
    }
    let base = store.root.join("legacy/dockets").join(d);
    fs::create_dir_all(&base)?;
    let to = (0..).map(|n| if n == 0 { base.join(rel) } else { base.join(format!("{rel}-{n}")) }).find(|p| !p.exists()).expect("a free name");
    fs::rename(from, to)
}

/// A workspace name nothing has: `want`, else `<docket>-<want>`, else that with a number.
fn free_name(store: &Store, d: &str, want: &str) -> String {
    let free = |n: &str| {
        let link = fs::symlink_metadata(store.workspace_dir(n)).is_ok_and(|m| m.file_type().is_symlink());
        // A link is a docket from before; only that docket's own workspace takes its name.
        if link { n == d } else { !store.workspace_dir(n).exists() }
    };
    let long: String = format!("{d}-{want}").chars().take(29).collect();
    let long = long.trim_end_matches('-').to_string();
    [want.to_string(), long.clone()].into_iter().chain((2..).map(|i| format!("{long}-{i}"))).find(|n| free(n)).expect("a free name")
}

fn new_workspace(store: &Store, d: &str, want: &str, i: Option<&Instance>, build: &str) -> Result<String, DocketError> {
    let name = free_name(store, d, want);
    workspace::claim_dir(store, &name)?;
    // A setup the app didn't live to finish can be retried from here.
    let (status, error) = match i {
        Some(i) if i.status == WorkspaceStatus::Creating => (WorkspaceStatus::Error, Some("setting it up was interrupted; retry".into())),
        Some(i) => (i.status, i.error.clone()),
        None => (WorkspaceStatus::Ready, None),
    };
    let rec = WorkspaceRecord {
        title: None,
        name: name.clone(),
        plugin: i.map(|i| i.plugin.clone()),
        config: i.map(|i| i.config.clone()).unwrap_or_default(),
        status,
        error,
        agents: workspace::STAGES.iter().map(|s| (s.to_string(), build.to_string())).collect(),
    };
    workspace::write_new(store, &rec)?;
    Ok(name)
}

/// Make an instance a workspace, and return the workspace's name.
fn move_instance(store: &Store, d: &str, i: &Instance, build: &str) -> Result<String, DocketError> {
    let old = store.docket_dir(d).join(&i.name);
    if let Ok(to) = fs::read_link(&old) {
        // Moved before the app stopped: `../../workspaces/<w>/checkout`.
        if let Some(w) = to.parent().and_then(Path::file_name).and_then(|n| n.to_str()) {
            relink_worktrees(&workspace::checkout_dir(store, w))?;
            return Ok(w.into());
        }
    }
    let name = new_workspace(store, d, &i.name, Some(i), build)?;
    if old.is_dir() {
        fs::rename(&old, workspace::checkout_dir(store, &name))?;
        #[cfg(unix)]
        std::os::unix::fs::symlink(Path::new("../../workspaces").join(&name).join(CHECKOUT), &old)?;
        relink_worktrees(&workspace::checkout_dir(store, &name))?;
    }
    Ok(name)
}

/// Make the links between each clone in `checkout` and its worktrees name where they are now, as
/// `git worktree repair` would. A link that leads nowhere or outside `checkout` (into the folder this one
/// was copied from, say) is left alone.
fn relink_worktrees(checkout: &Path) -> std::io::Result<()> {
    let base = fs::canonicalize(checkout)?;
    for clone in fs::read_dir(checkout)?.flatten() {
        for wt in fs::read_dir(clone.path().join(".git/worktrees")).into_iter().flatten().flatten() {
            let to_wt = wt.path().join("gitdir");
            let Some(dot_git) = fs::read_to_string(&to_wt).ok().and_then(|p| fs::canonicalize(p.trim()).ok()) else { continue };
            if !dot_git.starts_with(&base) {
                continue;
            }
            let gitdir = fs::canonicalize(wt.path())?;
            crate::store::write_atomic(&to_wt, format!("{}\n", dot_git.display()).as_bytes())?;
            crate::store::write_atomic(&dot_git, format!("gitdir: {}\n", gitdir.display()).as_bytes())?;
        }
    }
    Ok(())
}

/// Point docket `d`'s items at workspace `w`: the directories they have open (recorded under the old
/// instance folders, which are links now) and, for one whose source is gone, the workspace itself.
fn point_items(store: &Store, d: &str, w: &str) -> std::io::Result<()> {
    let sources = store.read_sources(d)?.sources;
    for i in store.list_items()? {
        let Some(b) = i.docket.as_ref().filter(|b| b.name == d && b.workspace.is_none()) else { continue };
        if b.dirs.is_empty() && i.session.is_none() && sources.iter().any(|s| s.name == i.source) {
            continue; // its source says
        }
        store.update_item(&i.slug, |now| {
            let mut r = now?;
            if let Some(b) = &mut r.docket {
                b.workspace = Some(w.into());
                b.dirs = b.dirs.iter().map(|p| p.canonicalize().unwrap_or_else(|_| p.clone())).collect();
            }
            Some(r)
        })?;
    }
    Ok(())
}

/// The docket's event skills the user edited or added, as folders.
fn edited_skills(dir: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir.join(events::SKILLS))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .filter(|p| {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            let only = fs::read_dir(p).map(|d| d.count()).unwrap_or(0) == 1;
            !(only && fs::read_to_string(p.join("SKILL.md")).is_ok_and(|t| events::is_default(name, &t)))
        })
        .collect();
    out.sort();
    Ok(out)
}

/// Move the docket's edited and added agents to the agent list. Returns the agent its sessions
/// should run: what its `build` became.
fn move_agents(store: &Store, d: &str) -> Result<String, DocketError> {
    let base = store.docket_dir(d);
    if !base.join(agent::AGENTS).exists() && !base.join("prompts").exists() {
        return Ok(agent::BUILD.into());
    }
    agent::ensure_in(&base)?;
    let mut build = agent::BUILD.to_string();
    for name in agent::names_in(&base.join(agent::AGENTS)) {
        let from = base.join(agent::AGENTS).join(&name);
        let text = fs::read_to_string(from.join(agent::FILE))?;
        let settings = fs::read_to_string(from.join(agent::SETTINGS)).ok();
        let default = agent::DEFAULTS.iter().find(|(n, ..)| *n == name);
        if default.is_some_and(|(_, t, s)| *t == text && settings.as_deref() == Some(*s)) {
            continue;
        }
        let to = import(store, d, &name, &from, &text)?;
        if name == agent::BUILD {
            build = to;
        }
    }
    Ok(build)
}

/// Copy agent folder `from` into the agent list and return its name there.
fn import(store: &Store, d: &str, name: &str, from: &Path, text: &str) -> Result<String, DocketError> {
    let long: String = format!("{name}-{d}").chars().take(29).collect();
    let long = long.trim_end_matches('-').to_string();
    let own = (agent::builtin(name).is_none() && crate::plugin::valid_id(name)).then(|| name.to_string());
    for n in own.into_iter().chain([long.clone()]).chain((2..).map(|i| format!("{long}-{i}"))) {
        let to = agent::dir(store).join(&n);
        let text = if n == name { text.to_string() } else { agent::renamed(text, name, &n) };
        if to.exists() {
            let same = |f: &str, want: Option<String>| fs::read_to_string(to.join(f)).ok() == want;
            if same(agent::FILE, Some(text.clone())) && same(agent::SETTINGS, fs::read_to_string(from.join(agent::SETTINGS)).ok()) {
                return Ok(n); // another docket's identical copy, or this one before a crash
            }
            continue;
        }
        workspace::copy_dir(from, &to)?;
        crate::store::write_atomic(&to.join(agent::FILE), text.as_bytes())?;
        return Ok(n);
    }
    unreachable!("the numbers don't run out")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::docket::tests::{fake_plugin, sample_item};
    use crate::store::{DocketBinding, write_atomic};

    fn put(p: PathBuf, text: &str) {
        write_atomic(&p, text.as_bytes()).unwrap();
    }

    /// Docket `d` as it was: its instances, the default agents and event skills, and one source.
    fn old_docket(store: &Store, d: &str, instances: &[&str]) {
        let dir = store.docket_dir(d);
        let list: Vec<String> = instances
            .iter()
            .map(|n| format!(r#"{{"name":"{n}","plugin":"fake","config":{{"repo":"o/{n}"}},"status":"ready","error":null}}"#))
            .collect();
        put(dir.join("docket.json"), &format!(r#"{{"name":"{d}","plugins":[{}]}}"#, list.join(",")));
        put(dir.join("sources.json"), r#"{"sources":[{"name":"prs","plugin":"fake","config":{},"paused":true}]}"#);
        for n in instances {
            put(dir.join(n).join("repo/a.txt"), n);
        }
        agent::ensure_in(&dir).unwrap();
        events::ensure_skills(&dir.join(events::SKILLS)).unwrap();
    }

    fn item(store: &Store, slug: &str, d: &str, dirs: Vec<PathBuf>) {
        let mut i = sample_item(slug);
        i.source = "prs".into();
        i.docket = Some(DocketBinding { name: d.into(), cwd: store.docket_item_dir(d, slug), dirs, workspace: None });
        store.write_item(&i).unwrap();
    }

    #[test]
    fn dockets_from_before_become_workspaces_and_agents_with_every_edit_kept() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        agent::ensure_defaults(&store).unwrap();
        old_docket(&store, "web", &["site", "api"]);
        old_docket(&store, "ops", &["site"]);
        old_docket(&store, "notes", &[]);
        old_docket(&store, "ideas", &[]);
        // Edits in web: its build agent (body and settings), an agent of its own, two event skills.
        let web = store.docket_dir("web");
        put(web.join("agents/build/AGENTS.md"), "---\nname: build\ndescription: Ours\n---\nBuild it our way.\n");
        put(web.join("agents/build/settings.json"), r#"{"permissions":{"allow":["Bash(make:*)"]}}"#);
        put(web.join("agents/review/AGENTS.md"), "Review it.");
        put(web.join("agents/review/skills/lint/SKILL.md"), "Lint.");
        put(web.join(".claude/skills/on-work-accepted/SKILL.md"), "Push to our fork.");
        put(web.join(".claude/skills/deploy/SKILL.md"), "Deploy.");
        // ops has a different agent of the same name; ideas has an edited skill and no instance.
        put(store.docket_dir("ops").join("agents/review/AGENTS.md"), "Review ops.");
        put(store.docket_dir("ideas").join(".claude/skills/on-brief-submitted/SKILL.md"), "Think first.");
        // notes still has the text an earlier Docket shipped, which isn't an edit.
        put(store.docket_dir("notes").join(".claude/skills/on-work-accepted/SKILL.md"), include_str!("../skills/previous/on-work-accepted-1.md"));
        let wt = web.join("site/worktrees/one");
        put(wt.join("f.txt"), "work");
        item(&store, "prs-000000000001", "web", vec![wt.canonicalize().unwrap()]);
        item(&store, "prs-000000000002", "web", vec![]);

        assert_eq!(dockets(&store), Vec::<String>::new());
        let ws = store.list_workspaces().unwrap();
        let names: Vec<&str> = ws.iter().map(|w| w.name.as_str()).collect();
        assert_eq!(names, ["api", "ideas", "site", "web-site"], "notes, never edited, needs none");
        let get = |n: &str| ws.iter().find(|w| w.name == n).unwrap();
        // Dockets go in order, so ops took `site`.
        assert_eq!((get("site").config["repo"].as_str(), get("web-site").plugin.as_deref()), ("o/site", Some("fake")));
        assert_eq!((get("ideas").plugin.as_deref(), get("ideas").status), (None, WorkspaceStatus::Ready));
        let source = |d: &str| store.read_source(d, "prs").unwrap().unwrap();
        assert_eq!(["ops", "web", "ideas"].map(|d| source(d).workspace.unwrap()), ["site", "web-site", "ideas"]);
        assert!(source("notes").workspace.is_none() && source("web").paused, "the rest of a source stays");

        // The clone and its worktrees moved, and the old paths still lead to them.
        assert_eq!(fs::read_to_string(workspace::checkout_dir(&store, "web-site").join("repo/a.txt")).unwrap(), "site");
        assert!(wt.join("f.txt").is_file());
        let b = |slug: &str| store.read_item(slug).unwrap().unwrap().docket.unwrap();
        let open = b("prs-000000000001");
        assert_eq!((open.workspace.as_deref(), &open.dirs), (Some("web-site"), &vec![workspace::checkout_dir(&store, "web-site").join("worktrees/one").canonicalize().unwrap()]));
        assert_eq!(b("prs-000000000002").workspace, None, "its source says");

        // Edited agents are in the list, and web's sessions run its build agent; the defaults stay Docket's.
        assert_eq!(agent::names(&store), ["build", "build-web", "plan", "review", "review-web"]);
        let build = workspace::session_agent(&store, Some(get("web-site")), workspace::BUILD).unwrap();
        assert_eq!((build.name.as_str(), build.instructions().as_str()), ("build-web", "Build it our way."));
        assert_eq!(build.rules().allow, ["Bash(make:*)"]);
        assert_eq!(agent::load(&store, "build").unwrap(), agent::builtin("build").unwrap());
        assert_eq!(get("site").agents["build"], "build", "ops never edited its own");
        assert_eq!(agent::load(&store, "review").unwrap().instructions(), "Review ops.");
        assert!(agent::dir(&store).join("review-web/skills/lint/SKILL.md").is_file());

        // Edited skills are in each of web's workspaces; the ones it never touched aren't.
        for w in ["web-site", "api"] {
            let s = store.workspace_dir(w).join("skills");
            assert_eq!(fs::read_to_string(s.join("on-work-accepted/SKILL.md")).unwrap(), "Push to our fork.");
            assert!(s.join("deploy/SKILL.md").is_file() && !s.join("on-plan-approved").exists());
        }
        assert!(store.workspace_dir("ideas").join("skills/on-brief-submitted/SKILL.md").is_file());
        assert!(store.root.join("legacy/dockets/web/agents/build/AGENTS.md").is_file() && !web.join("agents").exists());
        assert!(!fs::read_to_string(web.join("docket.json")).unwrap().contains("plugins"));

        // Starting again changes nothing.
        assert!(dockets(&store).is_empty());
        store.init().unwrap();
        assert_eq!(store.list_workspaces().unwrap(), ws);
    }

    #[test]
    fn a_docket_whose_instance_has_its_name_keeps_it_and_older_paths_still_work() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        old_docket(&store, "shop", &["shop"]);
        put(store.docket_dir("shop").join("items/x/notes/n.md"), "n");
        // As an even older Docket left it: `workspaces` is a link to `dockets`.
        fs::remove_dir(store.workspaces_dir()).unwrap();
        std::os::unix::fs::symlink("dockets", store.workspaces_dir()).unwrap();
        store.init().unwrap();
        assert!(dockets(&store).is_empty());
        assert_eq!(store.list_workspaces().unwrap()[0].name, "shop");
        for p in ["shop/repo/a.txt", "items/x/notes/n.md"] {
            assert!(store.workspaces_dir().join("shop").join(p).is_file(), "{p}: git's links and running sessions go through it");
        }
    }

    #[test]
    fn worktrees_work_without_the_old_paths() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        old_docket(&store, "web", &["site"]);
        let old = store.docket_dir("web").join("site");
        let git = |dir: &Path, args: &[&str]| {
            let id = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
            let o = std::process::Command::new("git").arg("-C").arg(dir).args(id).args(args).output().unwrap();
            (o.status.success(), String::from_utf8_lossy(&o.stdout).into_owned())
        };
        assert!(git(&old.join("repo"), &["init", "-q"]).0);
        assert!(git(&old.join("repo"), &["add", "."]).0 && git(&old.join("repo"), &["commit", "-qm", "a"]).0);
        assert!(git(&old.join("repo"), &["worktree", "add", "-q", "--detach", old.join("worktrees/one").to_str().unwrap()]).0);

        // A worktree made outside the folder isn't Docket's to change.
        let outside = t.path().join("outside");
        assert!(git(&old.join("repo"), &["worktree", "add", "-q", "--detach", outside.to_str().unwrap()]).0);
        let outside_was = fs::read_to_string(outside.join(".git")).unwrap();

        assert!(dockets(&store).is_empty());
        assert_eq!(fs::read_to_string(outside.join(".git")).unwrap(), outside_was);
        let checkout = workspace::checkout_dir(&store, "site");
        // A session's sandbox can't read the link left at the old path.
        fs::remove_file(&old).unwrap();
        assert_eq!(git(&checkout.join("worktrees/one"), &["status", "--porcelain"]), (true, String::new()));
        let list = git(&checkout.join("repo"), &["worktree", "list"]).1;
        assert!(list.lines().count() == 3 && !list.contains("dockets/"), "{list}");
    }

    #[test]
    fn a_move_cut_short_carries_on() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        fake_plugin(&store);
        old_docket(&store, "web", &["site"]);
        put(store.docket_dir("web").join("agents/build/AGENTS.md"), "Ours.");
        let was = fs::read(store.docket_dir("web").join("docket.json")).unwrap();
        assert!(dockets(&store).is_empty());
        // The record is written last, so this is a crash just before it.
        fs::write(store.docket_dir("web").join("docket.json"), was).unwrap();
        fs::rename(store.root.join("legacy/dockets/web/agents"), store.docket_dir("web").join("agents")).unwrap();
        assert!(dockets(&store).is_empty());
        assert_eq!(store.list_workspaces().unwrap().len(), 1);
        assert_eq!(agent::names(&store), ["build-web"]);
    }
}
