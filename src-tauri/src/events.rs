//! App events, and the docket skills that handle them.
//!
//! Docket does what's deterministic in code (sync, rendering, comments, buttons). What happens next
//! is the user's workflow, so Docket sends an *event* to one of the item's Claude sessions, and a
//! skill in the docket's `.claude/skills/on-<type>/` decides what to do. The event invokes its skill
//! by name: an idle session gets the slash command `/on-<type> <event file>` typed in, and a working
//! one is told by its hooks to run that skill. Claude never has to recognise an event.
//!
//! - An event's data is a JSON file in the item's data folder (`events/<id>.json`), passed to the
//!   skill as its argument.
//! - No skill, no event: an event whose skill doesn't exist isn't sent, so events the user doesn't
//!   handle cost nothing.
//! - Docket ships default skills for the events it can't do without (the buttons). Each docket gets
//!   them in its `.claude/skills/`, to edit; one that's deleted comes back.
use crate::flow::{self, Batch, Mode};
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};

/// Build plan: the planning session drafts the plan.
pub const PLAN_REQUESTED: &str = "plan.requested";
/// Implement: the build session builds the locked plan.
pub const BUILD_REQUESTED: &str = "build.requested";
/// Publish, on Build: the build session publishes the work (for a git workspace, opens its pull request, which takes the item to Review).
pub const PUBLISH_REQUESTED: &str = "publish.requested";
/// Summarize, on Review: write a pull request's review summary.
pub const REVIEW_REQUESTED: &str = "review.requested";
/// Submit, on a pull request's comments: post them as a review, or have the session answer them.
pub const COMMENTS_SUBMITTED: &str = "comments.submitted";
/// What sync saw change in an item's pull requests. No default skills: the user adds them.
pub const PR_OPENED: &str = "pr.opened";
pub const PR_UPDATED: &str = "pr.updated";
pub const PR_REVIEW_CHANGED: &str = "pr.review_changed";
pub const PR_CHECKS_CHANGED: &str = "pr.checks_changed";
pub const PR_MERGED: &str = "pr.merged";
pub const PR_CLOSED: &str = "pr.closed";
pub const ITEM_CLOSED_AT_SOURCE: &str = "item.closed_at_source";
/// You set the item done (it's your task list: Docket never does). No default skill.
pub const ITEM_DONE: &str = "item.done";

/// The skills every docket gets, as `(event type, SKILL.md)`.
pub const DEFAULT_SKILLS: &[(&str, &str)] = &[
    (PLAN_REQUESTED, include_str!("../skills/on-plan-requested/SKILL.md")),
    (BUILD_REQUESTED, include_str!("../skills/on-build-requested/SKILL.md")),
    (PUBLISH_REQUESTED, include_str!("../skills/on-publish-requested/SKILL.md")),
    (REVIEW_REQUESTED, include_str!("../skills/on-review-requested/SKILL.md")),
    (COMMENTS_SUBMITTED, include_str!("../skills/on-comments-submitted/SKILL.md")),
];

/// The folder of skills, inside a docket's (or Docket's own) folder.
pub const SKILLS: &str = ".claude/skills";
/// Where an item's event files go, in its data folder.
pub const EVENTS: &str = "events";
/// What docket prompts were called before skills, and what they're renamed to once migrated.
const OLD_PROMPTS: &str = "prompts";
const MIGRATED_PROMPTS: &str = "prompts.old";

/// The skill that handles events of `kind`: `plan.requested` → `on-plan-requested`.
pub fn skill_name(kind: &str) -> String {
    format!("on-{}", kind.replace(['.', '_'], "-"))
}

/// Where the event, and the skill it invokes, travel in a session's outbox.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventRef {
    #[serde(rename = "type")]
    pub kind: String,
    pub skill: String,
    /// The event's JSON file.
    pub path: PathBuf,
    /// The pull request it's about, if any: a newer event of the same type for the same PR replaces
    /// one still waiting.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pr: Option<String>,
    /// The skill's SKILL.md, for a session that didn't load it (started before it existed, or in
    /// another folder).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skill_file: Option<PathBuf>,
}

impl EventRef {
    /// What the session is told, typed in when it's idle or through its hooks when it's working.
    /// Not the skill's slash command: a session that hasn't loaded the skill would answer "Unknown
    /// command" and the event would be lost. Matches `comments_hook.py`.
    pub fn instruction(&self) -> String {
        let mut s = format!(
            "Docket event `{}`: invoke the `{}` skill now (Skill tool) with args `{}`.",
            self.kind,
            self.skill,
            self.path.display()
        );
        if let Some(f) = &self.skill_file {
            s.push_str(&format!(" If you don't have that skill, read {} and follow it, with that path as its arguments.", f.display()));
        }
        s
    }
}

/// The skills folder an item's events are handled from: its docket's, or Docket's own for an item
/// in no docket.
pub fn skills_dir(store: &Store, slug: &str) -> PathBuf {
    match store.read_item(slug).ok().flatten().and_then(|i| i.docket) {
        Some(b) => store.docket_dir(&b.name).join(SKILLS),
        None => store.root.join(SKILLS),
    }
}

/// Whether there's a skill for events of `kind` in `dir`.
pub fn has_skill(dir: &Path, kind: &str) -> bool {
    dir.join(skill_name(kind)).join("SKILL.md").is_file()
}

/// Give `base` (a docket's folder) the default skills: missing ones are written, edited ones are
/// left alone. The first time, prompts the user edited in `prompts/` (from before skills) become
/// the matching skills, and `prompts/` is renamed `prompts.old/`.
pub fn ensure_skills(base: &Path) -> io::Result<()> {
    let dir = base.join(SKILLS);
    std::fs::create_dir_all(&dir)?;
    let old = base.join(OLD_PROMPTS);
    for (kind, text) in DEFAULT_SKILLS {
        let p = dir.join(skill_name(kind)).join("SKILL.md");
        if p.exists() {
            continue;
        }
        let file = match *kind {
            PLAN_REQUESTED => "plan.md",
            BUILD_REQUESTED => "build.md",
            _ => "",
        };
        let custom = std::fs::read_to_string(old.join(file)).ok().map(|t| strip_comments(&t)).map(|t| t.trim().to_string());
        let body = match custom {
            // The user's own wording, in place of the default's.
            Some(c) if !c.is_empty() && !text.contains(&c) => with_body(text, &c),
            _ => text.to_string(),
        };
        std::fs::create_dir_all(p.parent().unwrap())?;
        write_atomic(&p, body.as_bytes())?;
    }
    if old.is_dir() && !base.join(MIGRATED_PROMPTS).exists() {
        std::fs::rename(&old, base.join(MIGRATED_PROMPTS))?;
    }
    Ok(())
}

/// A default skill with its instructions (everything between the frontmatter and the closing line
/// about the event's file) replaced by `body`.
fn with_body(skill: &str, body: &str) -> String {
    let (front, rest) = match skill.strip_prefix("---\n").and_then(|r| r.split_once("\n---\n")) {
        Some((f, r)) => (format!("---\n{f}\n---\n"), r),
        None => (String::new(), skill),
    };
    let tail = rest.lines().rev().find(|l| l.contains("$ARGUMENTS")).unwrap_or("");
    format!("{front}\n{body}\n\n{tail}\n")
}

/// The text without `<!-- … -->` comments.
fn strip_comments(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(i) = rest.find("<!--") {
        out.push_str(&rest[..i]);
        match rest[i..].find("-->") {
            Some(j) => rest = &rest[i + j + 3..],
            None => return out,
        }
    }
    out.push_str(rest);
    out
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Send event `kind` to the item's `mode` session: write its data to the item's `events/` and put
/// it in the session's outbox. Returns `None`, sending nothing, when no skill handles it. The default
/// skills are restored first, so the buttons always have theirs.
pub fn emit(store: &Store, slug: &str, mode: Mode, kind: &str, data: serde_json::Value) -> Result<Option<EventRef>, String> {
    emit_for(store, slug, mode, kind, None, data)
}

/// [`emit`] for an event about pull request `pr`. One still waiting in the outbox for the same
/// type and PR is replaced, so a session that wasn't running gets the latest of each, not a backlog.
pub fn emit_for(store: &Store, slug: &str, mode: Mode, kind: &str, pr: Option<&str>, data: serde_json::Value) -> Result<Option<EventRef>, String> {
    let ev = emit_batch(store, slug, mode, kind, pr, data, vec![])?;
    Ok(ev)
}

/// [`emit_for`], delivering your messages `message_ids` with it (they're marked delivered when the
/// session gets the event). Such events never replace one another; others replace the one still
/// waiting for the same type and pull request.
pub fn emit_batch(
    store: &Store,
    slug: &str,
    mode: Mode,
    kind: &str,
    pr: Option<&str>,
    data: serde_json::Value,
    message_ids: Vec<String>,
) -> Result<Option<EventRef>, String> {
    let skills = skills_dir(store, slug);
    if let Some(base) = skills.parent().and_then(Path::parent) {
        ensure_skills(base).map_err(|e| e.to_string())?;
    }
    if !has_skill(&skills, kind) {
        return Ok(None);
    }
    let id = format!("{}-{}", now(), uuid_ish());
    let dir = flow::doc_dir(store, slug).join(EVENTS);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{id}.json"));
    let event = serde_json::json!({ "type": kind, "item": slug, "mode": mode.as_str(), "pr": pr, "at": now(), "data": data });
    write_atomic(&path, &serde_json::to_vec_pretty(&event).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let skill_file = Some(skills.join(skill_name(kind)).join("SKILL.md"));
    let ev = EventRef { kind: kind.to_string(), skill: skill_name(kind), path, pr: pr.map(str::to_string), skill_file };
    if pr.is_some() && message_ids.is_empty() {
        flow::drop_waiting(store, slug, mode, |b| b.event.as_ref().is_some_and(|e| e.kind == ev.kind && e.pr == ev.pr));
    }
    let b = Batch { id: format!("{id}-e{}", mode.as_str()), event: Some(ev.clone()), message_ids, ..Default::default() };
    flow::enqueue(store, slug, mode, &b)?;
    Ok(Some(ev))
}

/// The `pr.*` events between two `payload.prs` lists: `(type, PR number, the PR now)`. A PR that's
/// new is `pr.opened`; one that changed state, review or checks gets that event; one that changed
/// otherwise (new commits, comments) is `pr.updated`.
pub fn pr_changes(old: &serde_json::Value, new: &serde_json::Value) -> Vec<(&'static str, String, serde_json::Value)> {
    let list = |v: &serde_json::Value| -> Vec<serde_json::Value> { v.get("prs").and_then(|p| p.as_array()).cloned().unwrap_or_default() };
    let num = |p: &serde_json::Value| p.get("number").map(|n| n.to_string().trim_matches('"').to_string()).unwrap_or_default();
    let field = |p: &serde_json::Value, k: &str| p.get(k).cloned().unwrap_or(serde_json::Value::Null);
    let before = list(old);
    let mut out = vec![];
    for p in list(new) {
        let n = num(&p);
        if n.is_empty() {
            continue;
        }
        let Some(o) = before.iter().find(|o| num(o) == n) else {
            out.push((PR_OPENED, n, p));
            continue;
        };
        let mut changed = false;
        if field(&p, "state") != field(o, "state") {
            changed = true;
            match field(&p, "state").as_str() {
                Some("merged") => out.push((PR_MERGED, n.clone(), p.clone())),
                Some("closed") => out.push((PR_CLOSED, n.clone(), p.clone())),
                _ => changed = false,
            }
        }
        if field(&p, "review") != field(o, "review") {
            changed = true;
            out.push((PR_REVIEW_CHANGED, n.clone(), p.clone()));
        }
        if field(&p, "checks") != field(o, "checks") {
            changed = true;
            out.push((PR_CHECKS_CHANGED, n.clone(), p.clone()));
        }
        if !changed && field(&p, "updatedAt") != field(o, "updatedAt") {
            out.push((PR_UPDATED, n, p));
        }
    }
    out
}

/// A short random suffix, so two events in the same second get their own files.
fn uuid_ish() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let n = N.fetch_add(1, Ordering::Relaxed);
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(0);
    format!("{:x}{:x}", t, n)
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
        let cwd = store.docket_item_dir("web", SLUG);
        std::fs::create_dir_all(&cwd).unwrap();
        i.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd, dirs: vec![] });
        store.write_item(&i).unwrap();
        (t, store)
    }

    #[test]
    fn skill_names_follow_event_types() {
        assert_eq!(skill_name("plan.requested"), "on-plan-requested");
        assert_eq!(skill_name("pr.checks_changed"), "on-pr-checks-changed");
        for (kind, text) in DEFAULT_SKILLS {
            assert!(text.contains(&format!("name: {}\n", skill_name(kind))), "{kind}");
            assert!(text.contains("$ARGUMENTS"), "{kind} gets the event file");
        }
    }

    #[test]
    fn events_invoke_their_skill_by_name() {
        let ev = EventRef {
            kind: "plan.requested".into(),
            skill: "on-plan-requested".into(),
            path: "/d/events/1.json".into(),
            pr: None,
            skill_file: Some("/w/.claude/skills/on-plan-requested/SKILL.md".into()),
        };
        let text = ev.instruction();
        assert!(text.contains("invoke the `on-plan-requested` skill") && text.contains("/d/events/1.json"), "{text}");
        assert!(text.contains("read /w/.claude/skills/on-plan-requested/SKILL.md and follow it"), "a session without the skill still runs it: {text}");
    }

    #[test]
    fn emit_writes_the_event_and_queues_it_for_the_session() {
        let (_t, store) = setup();
        let ev = emit(&store, SLUG, Mode::Plan, PLAN_REQUESTED, serde_json::json!({ "x": 1 })).unwrap().unwrap();
        assert!(ev.path.starts_with(flow::doc_dir(&store, SLUG).join(EVENTS)));
        let data: serde_json::Value = serde_json::from_slice(&std::fs::read(&ev.path).unwrap()).unwrap();
        assert_eq!((data["type"].as_str(), data["data"]["x"].as_i64()), (Some(PLAN_REQUESTED), Some(1)));
        let b = flow::claim(&store, SLUG, Mode::Plan).unwrap();
        assert_eq!(b.event, Some(ev));
        // The docket got its default skills on the way.
        assert!(has_skill(&store.docket_dir("web").join(SKILLS), BUILD_REQUESTED));
    }

    #[test]
    fn no_skill_no_event() {
        let (_t, store) = setup();
        assert_eq!(emit(&store, SLUG, Mode::Build, "pr.merged", serde_json::json!({})).unwrap(), None);
        assert!(!flow::has_outbox(&store, SLUG, Mode::Build));
        // Adding the skill turns the event on.
        let dir = store.docket_dir("web").join(SKILLS).join("on-pr-merged");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), "---\nname: on-pr-merged\n---\nTidy up.\n").unwrap();
        assert!(emit(&store, SLUG, Mode::Build, "pr.merged", serde_json::json!({})).unwrap().is_some());
        assert!(flow::has_outbox(&store, SLUG, Mode::Build));
    }

    #[test]
    fn pr_changes_name_what_changed() {
        use serde_json::json;
        let pr = |n: u64, state: &str, review: &str, checks: &str, at: &str| json!({ "number": n, "state": state, "review": review, "checks": checks, "updatedAt": at });
        let old = json!({ "prs": [pr(1, "open", "pending", "pending", "a"), pr(2, "open", "pending", "", "a"), pr(3, "open", "pending", "", "a")] });
        let new = json!({ "prs": [pr(1, "open", "approved", "failing", "b"), pr(2, "merged", "pending", "", "b"), pr(3, "open", "pending", "", "b"), pr(4, "draft", "pending", "", "b")] });
        let got: Vec<(&str, String)> = pr_changes(&old, &new).into_iter().map(|(k, n, _)| (k, n)).collect();
        assert_eq!(
            got,
            vec![
                (PR_REVIEW_CHANGED, "1".into()),
                (PR_CHECKS_CHANGED, "1".into()),
                (PR_MERGED, "2".into()),
                (PR_UPDATED, "3".into()),
                (PR_OPENED, "4".into()),
            ]
        );
        assert!(pr_changes(&new, &new).is_empty());
        assert!(pr_changes(&json!(null), &json!({})).is_empty());
    }

    #[test]
    fn a_newer_event_for_the_same_pr_replaces_one_still_waiting() {
        let (_t, store) = setup();
        let dir = store.docket_dir("web").join(SKILLS).join("on-pr-checks-changed");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), "x").unwrap();
        let a = emit_for(&store, SLUG, Mode::Build, PR_CHECKS_CHANGED, Some("1"), serde_json::json!({ "checks": "pending" })).unwrap().unwrap();
        emit_for(&store, SLUG, Mode::Build, PR_CHECKS_CHANGED, Some("2"), serde_json::json!({})).unwrap();
        let c = emit_for(&store, SLUG, Mode::Build, PR_CHECKS_CHANGED, Some("1"), serde_json::json!({ "checks": "failing" })).unwrap().unwrap();
        assert!(!a.path.exists(), "the stale event's file goes too");
        let mut got = vec![];
        while let Some(b) = flow::claim(&store, SLUG, Mode::Build) {
            got.push(b.event.unwrap());
        }
        assert_eq!(got.iter().map(|e| e.pr.clone().unwrap()).collect::<Vec<_>>(), vec!["2", "1"]);
        assert_eq!(got[1], c);
    }

    #[test]
    fn defaults_are_restored_but_edits_kept() {
        let t = tempfile::tempdir().unwrap();
        let base = t.path();
        ensure_skills(base).unwrap();
        let p = base.join(SKILLS).join("on-plan-requested/SKILL.md");
        assert_eq!(std::fs::read_to_string(&p).unwrap(), DEFAULT_SKILLS[0].1);
        std::fs::write(&p, "mine").unwrap();
        ensure_skills(base).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "mine");
        std::fs::remove_file(&p).unwrap();
        ensure_skills(base).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), DEFAULT_SKILLS[0].1);
    }

    #[test]
    fn edited_prompts_become_skills_once() {
        let t = tempfile::tempdir().unwrap();
        let base = t.path();
        let old = base.join("prompts");
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("plan.md"), "<!-- a note -->\nPlan it my way.").unwrap();
        // An untouched default (comments and all) migrates as the default.
        let default_build = DEFAULT_SKILLS[1].1.lines().find(|l| l.starts_with("The user pressed Implement")).unwrap();
        std::fs::write(old.join("build.md"), format!("<!-- note -->\n\n{default_build}\n")).unwrap();
        ensure_skills(base).unwrap();
        let plan = std::fs::read_to_string(base.join(SKILLS).join("on-plan-requested/SKILL.md")).unwrap();
        assert!(plan.starts_with("---\nname: on-plan-requested\n"), "{plan}");
        assert!(plan.contains("Plan it my way.") && !plan.contains("The user pressed Build plan") && plan.contains("$ARGUMENTS"), "{plan}");
        assert!(!plan.contains("a note"));
        assert_eq!(std::fs::read_to_string(base.join(SKILLS).join("on-build-requested/SKILL.md")).unwrap(), DEFAULT_SKILLS[1].1);
        assert!(!old.exists() && base.join("prompts.old/plan.md").exists(), "prompts/ is set aside");
    }
}
