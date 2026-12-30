//! Changing the files of an agent (`agent.rs`) or a workspace (`workspace.rs`) from a Claude session.
//! In the app the user edits them as files; the orchestrator, which can't, goes through
//! [`write`] (its `write_config_file` tool), so what it writes is checked first and lands only in
//! the files that are the user's: `AGENTS.md`, `settings.json`, `rules/` and `skills/`. [`ensure`] is for
//! the app: it makes a file that isn't there yet, for the editor to open.
use crate::agent;
use crate::store::{Store, write_atomic};
use crate::workspace::{self, GUIDANCE, RULES, SETTINGS, SKILLS};
use serde::Deserialize;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Owner {
    Agent,
    Workspace,
}

/// The file `rel` of `owner` `name`, if it's one of the user's.
fn file(store: &Store, owner: Owner, name: &str, rel: &str) -> Result<PathBuf, String> {
    let dir = match owner {
        Owner::Agent if agent::names(store).iter().any(|n| n == name) => agent::dir(store).join(name),
        Owner::Workspace if store.read_workspace(name).ok().flatten().is_some() => store.workspace_dir(name),
        Owner::Agent => return Err(format!("no agent `{name}`")),
        Owner::Workspace => return Err(format!("no workspace `{name}`")),
    };
    let parts: Vec<&str> = Path::new(rel).components().map(|c| match c {
        Component::Normal(s) => s.to_str().unwrap_or(""),
        _ => "",
    }).collect();
    let ours = match parts.as_slice() {
        [one] => [GUIDANCE, SETTINGS].contains(one),
        [first, rest @ ..] => [RULES, SKILLS].contains(first) && !rest.contains(&""),
        [] => false,
    };
    if !ours {
        return Err(format!("`{rel}` must be {GUIDANCE}, {SETTINGS}, or a file in {RULES}/ or {SKILLS}/"));
    }
    // A link in the folder may lead out of it: whatever is there already has to resolve inside.
    let path = dir.join(rel);
    let base = dir.canonicalize().map_err(|e| e.to_string())?;
    let have = path.ancestors().find(|p| p.symlink_metadata().is_ok()).unwrap_or(&dir);
    if !have.canonicalize().is_ok_and(|p| p.starts_with(&base)) {
        return Err(format!("`{rel}` is a link to somewhere else"));
    }
    Ok(path)
}

/// Write `text` to an agent's or a workspace's file `rel`, or delete the file (`None`). Settings and
/// an agent's `AGENTS.md` are checked first, so a bad change writes nothing.
pub fn write(store: &Store, owner: Owner, name: &str, rel: &str, text: Option<&str>) -> Result<(), String> {
    let path = file(store, owner, name, rel)?;
    let Some(text) = text else {
        if [GUIDANCE, SETTINGS].contains(&rel) {
            return Err(format!("{rel} can be changed, not deleted"));
        }
        return std::fs::remove_file(path).map_err(|e| format!("{rel}: {e}"));
    };
    match (owner, rel) {
        (Owner::Agent, GUIDANCE) => drop(agent::parse(name, text, None)?),
        (_, SETTINGS) => drop(workspace::parse_settings(text)?),
        _ => {}
    }
    write_atomic(&path, text.as_bytes()).map_err(|e| format!("{rel}: {e}"))
}

/// The path of an agent's or a workspace's file `rel`. One that isn't there starts as the least that
/// works; an event's skill starts as the one Docket uses now, to change from there.
pub fn ensure(store: &Store, owner: Owner, name: &str, rel: &str) -> Result<PathBuf, String> {
    let path = file(store, owner, name, rel)?;
    if !path.exists() {
        let event = rel.strip_prefix("skills/").and_then(|r| r.strip_suffix("/SKILL.md"));
        let text = match event.map(|name| crate::events::current_default(store, name)).transpose()?.flatten() {
            Some(skill) => skill,
            None if rel == SETTINGS => "{}\n".into(),
            None => String::new(),
        };
        write_atomic(&path, text.as_bytes()).map_err(|e| format!("{rel}: {e}"))?;
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_users_files_are_written_and_only_when_valid() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        crate::docket::tests::ready_docket(&store, "web");
        agent::ensure_defaults(&store).unwrap();
        let w = |rel: &str, text| write(&store, Owner::Workspace, "code", rel, text);
        w("skills/on-work-accepted/SKILL.md", Some("Push.")).unwrap();
        w("rules/style.md", Some("Tabs.")).unwrap();
        w("settings.json", Some(r#"{"permissions":{"allow":["Bash(npm test:*)"]}}"#)).unwrap();
        assert!(store.workspace_dir("code").join("skills/on-work-accepted/SKILL.md").is_file());
        w("rules/style.md", None).unwrap();
        for bad in ["workspace.json", "worktrees/x/a.rs", "rules", "../code/AGENTS.md", "rules/../workspace.json", "/etc/passwd", "", "skills/./../../x"] {
            assert!(w(bad, Some("x")).is_err(), "{bad}");
        }
        assert!(w("settings.json", Some("[1]")).unwrap_err().contains("JSON object"));
        assert!(w("AGENTS.md", None).is_err());
        std::os::unix::fs::symlink("/tmp", store.workspace_dir("code").join("rules/out")).unwrap();
        assert!(w("rules/out/x.md", Some("x")).unwrap_err().contains("link"));

        // Opening a file to edit makes it, and leaves one that's there alone.
        let open = |rel: &str| std::fs::read_to_string(ensure(&store, Owner::Workspace, "code", rel).unwrap()).unwrap();
        assert_eq!((open("rules/new.md"), open("skills/on-work-accepted/SKILL.md")), (String::new(), "Push.".into()));
        assert!(open("skills/on-plan-approved/SKILL.md").contains("ExitPlanMode"), "an event's skill starts as Docket's");
        assert!(ensure(&store, Owner::Workspace, "code", "workspace.json").is_err());

        let a = |rel: &str, text| write(&store, Owner::Agent, "build", rel, text);
        a("AGENTS.md", Some("---\nmodel: sonnet\n---\nBuild it.")).unwrap();
        assert_eq!(agent::load(&store, "build").unwrap().model.as_deref(), Some("sonnet"));
        assert!(a("AGENTS.md", Some("---\nmodle: sonnet\n---\n")).unwrap_err().contains("modle"));
        assert!(write(&store, Owner::Agent, "nope", "AGENTS.md", Some("x")).unwrap_err().contains("no agent"));
    }
}
