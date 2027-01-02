//! App events, and the skills that handle them. The events, what each one carries, and the rest of
//! what can be customized are in [`docs/lifecycle.md`](../../docs/lifecycle.md).
//!
//! Docket does what's deterministic in code (the docs, comments, permission modes, the buttons).
//! What the session does next is the user's workflow, so each button that tells the item's session
//! something sends an *event*, and a skill `on-<event>/SKILL.md` says what to do with it.
//!
//! - **Where the skill is** ([`skill`]): the `skills/` of the item's workspace, else Docket's defaults,
//!   `~/.docket/.claude/skills/`. A workspace has only the ones the user changed.
//! - **Rendering.** Docket reads the skill and sends its body (front matter dropped) as the
//!   session's prompt, with `$ARGUMENTS` replaced by the event as JSON (its `item`, and the button's
//!   `data`), or the event appended when
//!   the skill doesn't use `$ARGUMENTS`. Comments sent with the button follow in the same batch.
//! - **Why not the Skill tool:** sending the text keeps a button one prompt, in any permission mode,
//!   plan mode included.
//! - **Defaults.** Docket ships a skill for each event ([`DEFAULT_SKILLS`]) and writes the missing
//!   ones when it needs them: one you deleted comes back, one you edited is left alone.
//!
//! Some default skills carry steps Docket relies on: `on-plan-approved` has the session call
//! `ExitPlanMode` again so it leaves plan mode (`plan_hook.py`). Keep those when you change them.
use crate::store::Store;
use std::io;
use std::path::Path;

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
/// Not a button: new review comments on the item's pull requests (`code.rs`, `prs.rs`).
pub const PR_COMMENTS: &str = "pr.comments";

/// Docket's default skills, as `(event, SKILL.md)`.
pub const DEFAULT_SKILLS: &[(&str, &str)] = &[
    (BRIEF_SUBMITTED, include_str!("../skills/on-brief-submitted/SKILL.md")),
    (PLAN_APPROVED, include_str!("../skills/on-plan-approved/SKILL.md")),
    (PLAN_CHANGES_REQUESTED, include_str!("../skills/on-plan-changes-requested/SKILL.md")),
    (WORK_CHANGES_REQUESTED, include_str!("../skills/on-work-changes-requested/SKILL.md")),
    (WORK_ACCEPTED, include_str!("../skills/on-work-accepted/SKILL.md")),
    (PR_COMMENTS, include_str!("../skills/on-pr-comments/SKILL.md")),
];

/// Earlier versions of the defaults, word for word, by skill name. A copy that still equals one was
/// never edited, so it follows the default.
const PREVIOUS_SKILLS: &[(&str, &str)] = &[
    ("on-brief-submitted", include_str!("../skills/previous/on-brief-submitted-1.md")),
    ("on-plan-approved", include_str!("../skills/previous/on-plan-approved-1.md")),
    ("on-work-accepted", include_str!("../skills/previous/on-work-accepted-1.md")),
    ("on-work-accepted", include_str!("../skills/previous/on-work-accepted-2.md")),
];

/// Whether `text`, the skill called `name`, is Docket's default, now or in an earlier version.
pub(crate) fn is_default(name: &str, text: &str) -> bool {
    DEFAULT_SKILLS.iter().any(|(e, t)| skill_name(e) == name && *t == text) || PREVIOUS_SKILLS.iter().any(|(n, t)| *n == name && *t == text)
}

/// Docket's default skills, inside its folder (and, before workspaces, inside each docket's).
pub const SKILLS: &str = ".claude/skills";

/// The skill that handles `event`: `plan.approved` → `on-plan-approved`.
pub fn skill_name(event: &str) -> String {
    format!("on-{}", event.replace(['.', '_'], "-"))
}

/// The skill that handles `event` for an item, as its text and whose it is: its workspace's, or
/// Docket's default.
pub fn skill(store: &Store, slug: &str, event: &str) -> Result<(String, &'static str), String> {
    let item = store.read_item(slug).ok().flatten();
    let ws = item.and_then(|i| crate::workspace::of_item(store, &i).ok().flatten());
    let rel = Path::new(&skill_name(event)).join("SKILL.md");
    let read = |p: &Path| std::fs::read_to_string(p).map_err(|e| format!("couldn't read {}: {e}", p.display()));
    if let Some(w) = ws {
        let own = store.workspace_dir(&w.name).join(crate::workspace::SKILLS).join(&rel);
        // One the user opened and never changed follows Docket's.
        if own.is_file() {
            let text = read(&own)?;
            if !is_default(&skill_name(event), &text) {
                return Ok((text, "the workspace's"));
            }
        }
    }
    let dir = store.root.join(SKILLS);
    ensure_skills(&dir).map_err(|e| format!("couldn't write the default skills: {e}"))?;
    Ok((read(&dir.join(&rel))?, "Docket's"))
}

/// The text of default skill `name` (`on-work-accepted`) as it is now, the user's edits of it
/// included; none if no event has it.
pub(crate) fn current_default(store: &Store, name: &str) -> Result<Option<String>, String> {
    let Some((_, text)) = DEFAULT_SKILLS.iter().find(|(e, _)| skill_name(e) == name) else { return Ok(None) };
    Ok(Some(std::fs::read_to_string(store.root.join(SKILLS).join(name).join("SKILL.md")).unwrap_or_else(|_| text.to_string())))
}

/// Write the default skills missing from `dir`, and bring ones nobody edited up to date.
pub fn ensure_skills(dir: &Path) -> io::Result<()> {
    for (event, text) in DEFAULT_SKILLS {
        let name = skill_name(event);
        let f = dir.join(&name).join("SKILL.md");
        let stale = std::fs::read_to_string(&f).is_ok_and(|was| was != *text && is_default(&name, &was));
        if stale || !f.exists() {
            std::fs::create_dir_all(f.parent().expect("has a parent"))?;
            crate::store::write_atomic(&f, text.as_bytes())?;
        }
    }
    Ok(())
}

/// The prompt that tells the item's session about `event`, rendered from its skill. `data` is the
/// event's details; the item goes in with them.
pub fn prompt(store: &Store, slug: &str, event: &str, data: serde_json::Value) -> Result<String, String> {
    let (text, whose) = skill(store, slug, event)?;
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
    Ok(format!("Docket event `{event}` ({whose} `{}` skill):\n\n{body}", skill_name(event)))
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
        let store = Store::new(t.path().join("docket"));
        crate::docket::tests::ready_docket(&store, "web");
        let mut i = sample_item(SLUG);
        i.docket = Some(crate::docket::tests::binding(&store, "web", SLUG));
        i.docket.as_mut().unwrap().dirs = vec!["/wt".into()];
        store.write_item(&i).unwrap();
        (t, store)
    }

    #[test]
    fn an_event_is_dockets_skill_with_the_event_in_it() {
        let (_t, store) = setup();
        let p = prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({ "closes": "Closes acme/api#12" })).unwrap();
        assert!(p.starts_with("Docket event `work.accepted` (Docket's `on-work-accepted` skill)"), "{p}");
        assert!(p.contains("pull request") && !p.contains("name: on-work-accepted"), "the body, not the front matter: {p}");
        assert!(p.contains("\"closes\": \"Closes acme/api#12\"") && p.contains("\"/wt\""), "{p}");
        // Docket's own can be edited, and comes back when it's deleted.
        let f = store.root.join(SKILLS).join("on-work-accepted/SKILL.md");
        std::fs::write(&f, "Stop.").unwrap();
        assert!(prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap().contains("Stop."));
        std::fs::remove_file(&f).unwrap();
        assert!(prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap().contains("pull request"));
    }

    #[test]
    fn a_workspaces_skill_is_what_the_session_gets() {
        let (_t, store) = setup();
        let dir = store.workspace_dir("code").join("skills/on-work-accepted");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), "---\nname: on-work-accepted\n---\nPublish as the repo's CONTRIBUTING.md says. $ARGUMENTS\n").unwrap();
        let p = prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap();
        assert!(p.starts_with("Docket event `work.accepted` (the workspace's `on-work-accepted` skill)"), "{p}");
        assert!(p.contains("CONTRIBUTING.md says. The event:\n\n```json\n{") && p.matches("The event:").count() == 1, "{p}");
        std::fs::write(dir.join("SKILL.md"), include_str!("../skills/on-work-accepted/SKILL.md")).unwrap();
        assert!(prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap().contains("(Docket's"), "unedited");
        // The others are still Docket's.
        assert!(prompt(&store, SLUG, PLAN_APPROVED, serde_json::json!({})).unwrap().contains("(Docket's `on-plan-approved` skill)"));
    }

    #[test]
    fn publishing_and_review_comments_never_merge() {
        let (_t, store) = setup();
        for event in [WORK_ACCEPTED, PR_COMMENTS] {
            let p = prompt(&store, SLUG, event, serde_json::json!({})).unwrap().to_lowercase();
            for line in p.lines().filter(|l| l.contains("merg")) {
                assert!(line.contains("don't merge") || line.contains("never merges") || line.contains("leave merging"), "{event}: {line}");
            }
        }
        let accepted = prompt(&store, SLUG, WORK_ACCEPTED, serde_json::json!({})).unwrap();
        assert!(accepted.contains("report_prs") && accepted.contains("acceptance criteria"), "{accepted}");
        let comments = prompt(&store, SLUG, PR_COMMENTS, serde_json::json!({})).unwrap();
        assert!(comments.contains("reply_pr_comment") && comments.contains("in_reply_to"), "{comments}");
    }

    #[test]
    fn every_default_skill_is_named_for_its_event() {
        for (event, text) in DEFAULT_SKILLS {
            assert!(text.starts_with(&format!("---\nname: {}\n", skill_name(event))), "{event}");
        }
    }
}
