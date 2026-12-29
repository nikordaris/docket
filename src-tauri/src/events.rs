//! App events, and the docket skills that handle them.
//!
//! Docket does what's deterministic in code (the docs, comments, permission modes, the buttons).
//! What the session does next is the user's workflow, so each button that tells the item's session
//! something sends an *event*, and a skill in the docket's `.claude/skills/on-<event>/SKILL.md`
//! says what to do with it. Edit a docket's skill to change what a button does for its items (how
//! to open a pull request, what to check before building).
//!
//! - **Rendering.** Docket reads the skill and sends its body (front matter dropped) as the
//!   session's prompt, with `$ARGUMENTS` replaced by the event as JSON (its `item`, and the button's
//!   `data`), or the event appended when
//!   the skill doesn't use `$ARGUMENTS`. Comments sent with the button follow in the same batch.
//! - **Why not the Skill tool:** the session starts in the item's data folder, not the docket's,
//!   so it doesn't load the docket's skills, and reading them from there could ask for permission.
//!   Sending the text keeps a button one prompt, in any permission mode, plan mode included.
//! - **Defaults.** Docket ships a skill for each event ([`DEFAULT_SKILLS`]). A docket gets the
//!   missing ones when it's made, when the app starts, and before each event: a skill you
//!   deleted comes back, one you edited is left alone. An item in no docket uses Docket's own
//!   `~/.docket/.claude/skills/`.
//!
//! Some default skills carry steps Docket relies on: `on-plan-approved` has the session call
//! `ExitPlanMode` again so it leaves plan mode (`plan_hook.py`). Keep those when you edit them.
use crate::store::Store;
use std::io;
use std::path::{Path, PathBuf};

/// Submit brief: the brief starts the work, or changed.
pub const BRIEF_SUBMITTED: &str = "brief.submitted";
/// Approve, on the plan: build it.
pub const PLAN_APPROVED: &str = "plan.approved";
/// "No, keep planning": revise the plan from your comments.
pub const PLAN_CHANGES_REQUESTED: &str = "plan.changes_requested";
/// "No, keep building": change the work to match the item doc, your comments and edits.
pub const WORK_CHANGES_REQUESTED: &str = "work.changes_requested";
/// Accept, on the review: by default, publish the work (open or update its pull request).
pub const WORK_ACCEPTED: &str = "work.accepted";

/// The skills every docket gets, as `(event, SKILL.md)`.
pub const DEFAULT_SKILLS: &[(&str, &str)] = &[
    (BRIEF_SUBMITTED, include_str!("../skills/on-brief-submitted/SKILL.md")),
    (PLAN_APPROVED, include_str!("../skills/on-plan-approved/SKILL.md")),
    (PLAN_CHANGES_REQUESTED, include_str!("../skills/on-plan-changes-requested/SKILL.md")),
    (WORK_CHANGES_REQUESTED, include_str!("../skills/on-work-changes-requested/SKILL.md")),
    (WORK_ACCEPTED, include_str!("../skills/on-work-accepted/SKILL.md")),
];

/// The folder of skills, inside a docket's (or Docket's own) folder.
pub const SKILLS: &str = ".claude/skills";

/// The skill that handles `event`: `plan.approved` → `on-plan-approved`.
pub fn skill_name(event: &str) -> String {
    format!("on-{}", event.replace(['.', '_'], "-"))
}

/// The skills folder an item's events are handled from: its docket's, or Docket's own.
pub fn skills_dir(store: &Store, slug: &str) -> PathBuf {
    match store.read_item(slug).ok().flatten().and_then(|i| i.docket) {
        Some(b) => store.docket_dir(&b.name).join(SKILLS),
        None => store.root.join(SKILLS),
    }
}

/// Write the default skills missing from `dir`, leaving the others alone.
pub fn ensure_skills(dir: &Path) -> io::Result<()> {
    for (event, text) in DEFAULT_SKILLS {
        let f = dir.join(skill_name(event)).join("SKILL.md");
        if !f.exists() {
            std::fs::create_dir_all(f.parent().expect("has a parent"))?;
            crate::store::write_atomic(&f, text.as_bytes())?;
        }
    }
    Ok(())
}

/// The prompt that tells the item's session about `event`, rendered from its skill. `data` is the
/// event's details; the item goes in with them.
pub fn prompt(store: &Store, slug: &str, event: &str, data: serde_json::Value) -> Result<String, String> {
    let dir = skills_dir(store, slug);
    ensure_skills(&dir).map_err(|e| format!("couldn't write the default skills: {e}"))?;
    let file = dir.join(skill_name(event)).join("SKILL.md");
    let text = std::fs::read_to_string(&file).map_err(|e| format!("couldn't read {}: {e}", file.display()))?;
    let item = store.read_item(slug).ok().flatten();
    let tags = item.as_ref().map(|i| i.effective_tags()).unwrap_or_default();
    let ev = serde_json::json!({
        "type": event,
        "item": item.as_ref().map(|i| serde_json::json!({
            "id": i.id, "title": i.title, "source": i.source, "url": tags.get("url"), "tags": tags,
            "dirs": i.docket.as_ref().map(|d| d.dirs.clone()).unwrap_or_default(),
        })),
        "data": data,
    });
    let json = serde_json::to_string_pretty(&ev).expect("serializable");
    let body = strip_front_matter(&text).trim();
    let body = if body.contains("$ARGUMENTS") {
        body.replace("$ARGUMENTS", &format!("The event:\n\n```json\n{json}\n```"))
    } else {
        format!("{body}\n\nThe event:\n\n```json\n{json}\n```")
    };
    Ok(format!("Docket event `{event}` (the docket's `{}` skill):\n\n{body}", skill_name(event)))
}

fn strip_front_matter(s: &str) -> &str {
    s.strip_prefix("---\n").and_then(|r| r.find("\n---\n").map(|i| &r[i + 5..])).unwrap_or(s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::docket::tests::sample_item;

    const SLUG: &str = "manual-aaaaaaaaaaaa";

    fn setup() -> (tempfile::TempDir, Store) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let mut i = sample_item(SLUG);
        i.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd: store.docket_item_dir("web", SLUG), dirs: vec!["/wt".into()] });
        store.write_item(&i).unwrap();
        (t, store)
    }

    #[test]
    fn an_event_is_its_docket_skill_with_the_event_in_it() {
        let (_t, store) = setup();
        let p = prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({ "closes": "Closes acme/api#12" })).unwrap();
        assert!(p.starts_with("Docket event `work.accepted` (the docket's `on-work-accepted` skill)"), "{p}");
        assert!(p.contains("pull request") && !p.contains("name: on-work-accepted"), "the body, not the front matter: {p}");
        assert!(p.contains("\"closes\": \"Closes acme/api#12\"") && p.contains("\"/wt\""), "{p}");
        let f = store.docket_dir("web").join(SKILLS).join("on-work-accepted/SKILL.md");
        assert!(f.is_file(), "the docket got the default to edit");
    }

    #[test]
    fn your_edit_of_a_skill_is_what_the_session_gets() {
        let (_t, store) = setup();
        let dir = store.docket_dir("web").join(SKILLS).join("on-work-accepted");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), "---\nname: on-work-accepted\n---\nJust push. Details: $ARGUMENTS\n").unwrap();
        let p = prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap();
        assert!(p.contains("Just push. Details: The event:\n\n```json\n{") && p.matches("The event:").count() == 1, "{p}");
        // Deleted skills come back; edited ones stay.
        std::fs::remove_dir_all(store.docket_dir("web").join(SKILLS).join("on-plan-approved")).ok();
        ensure_skills(&store.docket_dir("web").join(SKILLS)).unwrap();
        assert!(store.docket_dir("web").join(SKILLS).join("on-plan-approved/SKILL.md").is_file());
        assert!(std::fs::read_to_string(dir.join("SKILL.md")).unwrap().contains("Just push"));
    }

    #[test]
    fn every_default_skill_is_named_for_its_event() {
        for (event, text) in DEFAULT_SKILLS {
            assert!(text.starts_with(&format!("---\nname: {}\n", skill_name(event))), "{event}");
        }
    }
}
