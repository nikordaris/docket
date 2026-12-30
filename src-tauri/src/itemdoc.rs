//! The item doc: one versioned Markdown doc per item, `doc.md` in the item's data folder.
//!
//! The user and the item's session share it once the plan is approved: it's the record of the work, beside
//! the plan (`plan.md`) that came before it. It's free-form Markdown for people and AI to read; Docket
//! doesn't parse it. Anything the app needs as data (status, criteria, evidence) comes through
//! Docket's MCP tools instead.
//!
//! # History
//!
//! Every change is a version: a commit in a bare git repo in Docket's state,
//! `items/<slug>/history.git`, whose work tree is the data folder and which tracks only three
//! files: `doc.md`, the plan (`plan.md`) and the brief (`brief.md`). Each commit holds one
//! of them, and each one's history is its own (`git log -- <file>`, [`versions`]).
//! Each commit's author is who made the change ([`Author`]: `You` or `Claude`), so `git blame`
//! says who wrote each line. Reverting restores an old version's text as a new version; history
//! is never rewritten. git runs with no user or system config, so signing or hooks the user set up
//! never apply.
//!
//! # Who writes it
//!
//! The item doc and the plan are written the same way ([`write_file`], [`edit_file`]):
//!
//! - **You:** the app's editor, a restore ([`restore_file`]), Start over, which removes every
//!   doc but the brief as versions ([`clear`]), or any other editor. The app watches the files and
//!   records a change it didn't make as yours ([`record_external`]).
//! - **Claude:** only through the MCP tools `write_doc` and `edit_doc` (`doc: "plan"` for the
//!   plan). Item sessions can't edit the files or the history directly (`hooks.rs` locks both).
//!
//! Writes and the watcher take one lock, so a change is recorded under the right author even when
//! the watcher sees the file before its commit.
//!
//! # The brief
//!
//! `brief.md` is the user's doc for starting the item's work: intent and context. It starts as
//! the source's copy of the item (`item.md`, see [`ensure_brief`]), and the user edits it from
//! there. Submitting it (`flow::submit_brief`) is what sends it to the session. Only you write it:
//! the app's editor ([`write_brief`]) or any other editor, which the watcher records as yours. No
//! session edits it (`hooks.rs`), and no MCP tool writes it.
//!
//! # One way
//!
//! The steps go Brief → Plan → Review, and each doc is read-only once the next step starts
//! ([`check_writable`]): the brief once there's a plan, the plan once you approve it. Every later
//! round happens on the item doc. Start over ([`clear`], `flow::reset`) is the only way back.
//!
//! # The plan
//!
//! `plan.md` is the session's plan for the item's work, in Markdown: approach, criteria, decisions.
//! The session presents it in Claude's plan mode after researching the brief (`plan_hook.py` saves
//! it here, as a version by Claude), and the user edits it and comments on it (its threads are in
//! `flow.rs`) until they approve it. The approval is `flow::Flow::mode`, not in this file.
//!
//! # Migration
//!
//! Items from before had `plan.md` and `artifact.md`. [`ensure`] moves them into `doc.md` once,
//! plan then Artifact, word for word, so comment threads on either still find their text; their
//! threads move to `doc.md` (see `flow::migrate`). Only an item with no history yet is moved: the
//! `plan.md` of today is written through the history, so it's never taken for an old one.
use crate::flow::Author;
use crate::store::{write_atomic, Store};
use crate::tools::Tools;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

/// The item doc's file name, in the item's data folder.
pub const DOC: &str = "doc.md";
/// The brief's file name, beside the item doc.
pub const BRIEF: &str = "brief.md";
/// The plan's file name, beside the item doc.
pub const PLAN: &str = "plan.md";
/// Where `plan_hook.py` leaves the plan Claude presented, beside `plan.md`, for
/// [`record_external`] to record as Claude's version of the plan.
pub const PRESENTED: &str = ".presented-plan.md";

/// Whether `file` is one of the docs this history keeps.
pub fn check_file(file: &str) -> Result<(), String> {
    if [DOC, BRIEF, PLAN].contains(&file) {
        Ok(())
    } else {
        Err(format!("no doc `{file}`: {DOC}, {BRIEF} or {PLAN}"))
    }
}
/// The doc's history, in Docket's item folder.
pub const HISTORY: &str = "history.git";
/// What items had before the item doc.
const OLD_DOCS: [&str; 2] = ["plan.md", "artifact.md"];

static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// One version of the doc.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    pub author: Author,
    /// Seconds since the epoch.
    pub at: u64,
    pub summary: String,
}

fn author_name(a: Author) -> &'static str {
    match a {
        Author::You => "You",
        Author::Claude => "Claude",
    }
}

fn author_of(name: &str) -> Author {
    if name == "You" {
        Author::You
    } else {
        Author::Claude
    }
}

/// The doc's path: in the item's data folder.
pub fn path(store: &Store, slug: &str) -> PathBuf {
    file_path(store, slug, DOC)
}

/// The path of one of the docs (`DOC`, `PLAN` or `BRIEF`).
pub fn file_path(store: &Store, slug: &str, file: &str) -> PathBuf {
    crate::flow::doc_dir(store, slug).join(file)
}

pub fn history_dir(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join(HISTORY)
}

/// git on the doc's history, with the data folder as its work tree and no user or system config.
fn git(tools: &Tools, store: &Store, slug: &str) -> Command {
    let mut c = tools.cmd("git");
    c.arg(format!("--git-dir={}", history_dir(store, slug).display()))
        .arg(format!("--work-tree={}", crate::flow::doc_dir(store, slug).display()))
        .args(["-c", "user.name=Docket", "-c", "user.email=docket@localhost", "-c", "commit.gpgsign=false"])
        .args(["-c", "core.hooksPath=/dev/null", "-c", "core.autocrlf=false"])
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE");
    c
}

fn run(mut c: Command) -> Result<String, String> {
    let out = c.output().map_err(|e| format!("git: {e}"))?;
    if !out.status.success() {
        return Err(format!("git: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The doc's text, if it has one.
pub fn read(store: &Store, slug: &str) -> Option<String> {
    read_file(store, slug, DOC)
}

/// One of the docs' text, if it has one.
pub fn read_file(store: &Store, slug: &str, file: &str) -> Option<String> {
    std::fs::read_to_string(file_path(store, slug, file)).ok()
}

/// Make the history if it's missing, and move an older item's plan and Artifact into the doc.
/// Cheap once done; call it before using the doc.
pub fn ensure(tools: &Tools, store: &Store, slug: &str) -> Result<(), String> {
    let _g = lock();
    ensure_locked(tools, store, slug)
}

fn ensure_locked(tools: &Tools, store: &Store, slug: &str) -> Result<(), String> {
    let h = history_dir(store, slug);
    if !h.join("HEAD").exists() {
        std::fs::create_dir_all(store.item_dir(slug)).map_err(|e| e.to_string())?;
        let mut c = tools.cmd("git");
        c.args(["init", "-q", "--bare"]).arg(&h).env("GIT_CONFIG_GLOBAL", "/dev/null").env("GIT_CONFIG_NOSYSTEM", "1");
        run(c)?;
    }
    let dir = crate::flow::doc_dir(store, slug);
    let doc = dir.join(DOC);
    let olds: Vec<(&str, String)> =
        OLD_DOCS.iter().filter_map(|n| std::fs::read_to_string(dir.join(n)).ok().map(|t| (*n, t))).collect();
    if !doc.exists() && !olds.is_empty() && head(tools, store, slug).is_none() {
        let text = olds.iter().map(|(_, t)| t.trim_end().to_string()).collect::<Vec<_>>().join("\n\n") + "\n";
        write_atomic(&doc, text.as_bytes()).map_err(|e| e.to_string())?;
        let names = olds.iter().map(|(n, _)| *n).collect::<Vec<_>>().join(" and ");
        commit(tools, store, slug, Author::Claude, &format!("Moved {names} into the item doc"))?;
        crate::flow::migrate(store, slug, &text)?;
        for (n, _) in &olds {
            let _ = std::fs::remove_file(dir.join(n));
        }
    } else if doc.exists() && head(tools, store, slug).is_none() {
        // A doc from before its history: its first version.
        commit(tools, store, slug, Author::You, "Started the item doc")?;
    }
    Ok(())
}

/// The latest version's id, if there is one.
fn head(tools: &Tools, store: &Store, slug: &str) -> Option<String> {
    let mut c = git(tools, store, slug);
    c.args(["rev-parse", "--verify", "-q", "HEAD"]);
    run(c).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

/// Record the doc as it is on disk as a version by `author`. No change, no version.
fn commit(tools: &Tools, store: &Store, slug: &str, author: Author, summary: &str) -> Result<Option<Version>, String> {
    commit_file(tools, store, slug, DOC, author, summary)
}

/// Record `file` (the doc or the brief) as it is on disk as a version by `author`.
fn commit_file(tools: &Tools, store: &Store, slug: &str, file: &str, author: Author, summary: &str) -> Result<Option<Version>, String> {
    let mut add = git(tools, store, slug);
    add.args(["add", "-A", "--", file]);
    run(add)?;
    let mut changed = git(tools, store, slug);
    changed.args(["diff", "--cached", "--quiet"]);
    let has_head = head(tools, store, slug).is_some();
    if has_head && changed.status().map(|s| s.success()).unwrap_or(false) {
        return Ok(None);
    }
    let summary = if summary.trim().is_empty() { "Changed the doc" } else { summary.trim() };
    let mut c = git(tools, store, slug);
    c.args(["commit", "-q", "--allow-empty-message"])
        .arg(format!("--author={} <{}@docket>", author_name(author), author_name(author).to_lowercase()))
        .args(["-m", summary]);
    run(c)?;
    Ok(log(tools, store, slug, file)?.into_iter().next())
}

/// Write the doc as `author` and record it as a version. Returns the version, or `None` when the
/// text didn't change.
pub fn write(tools: &Tools, store: &Store, slug: &str, text: &str, author: Author, summary: &str) -> Result<Option<Version>, String> {
    write_file(tools, store, slug, DOC, text, author, summary)
}

/// Write the item doc or the plan (`file`) as `author`, as a version.
pub fn write_file(tools: &Tools, store: &Store, slug: &str, file: &str, text: &str, author: Author, summary: &str) -> Result<Option<Version>, String> {
    check_shared(file)?;
    check_writable(store, slug, file)?;
    let _g = lock();
    ensure_locked(tools, store, slug)?;
    write_atomic(&file_path(store, slug, file), text.as_bytes()).map_err(|e| e.to_string())?;
    commit_file(tools, store, slug, file, author, summary)
}

/// The item's steps go one way, Brief → Plan → Review, and each step's doc is read-only once the
/// next one starts: the brief once there's a plan, the plan once you approve it. From then on the
/// work changes through the item doc. Only Start over goes back.
pub fn check_writable(store: &Store, slug: &str, file: &str) -> Result<(), String> {
    let approved = crate::flow::read(store, slug).mode.is_some();
    match file {
        BRIEF if approved || file_path(store, slug, PLAN).exists() => {
            Err("the plan was made from this brief, so it's read-only now. Start over to change it".into())
        }
        PLAN if approved => Err("you approved this plan, so it's read-only now: change the work through the item doc on Review, or start over".into()),
        _ => Ok(()),
    }
}

/// The docs the user and Claude both write: the item doc and the plan.
fn check_shared(file: &str) -> Result<(), String> {
    if [DOC, PLAN].contains(&file) {
        Ok(())
    } else {
        Err(format!("`{file}` isn't the item doc or the plan"))
    }
}

/// Start the item over: remove every doc in its history but the brief, each as a version by you.
/// Going by what the history tracks, not a list of names, means a doc an older Docket kept goes too.
/// Their history stays: any earlier version can be restored.
pub fn clear(tools: &Tools, store: &Store, slug: &str) -> Result<(), String> {
    let _g = lock();
    ensure_locked(tools, store, slug)?;
    let mut files = vec![DOC.to_string()];
    if head(tools, store, slug).is_some() {
        let mut c = git(tools, store, slug);
        c.args(["ls-files"]);
        files.extend(run(c)?.lines().map(str::to_string).filter(|f| f != DOC));
    }
    for file in files.iter().filter(|f| f.as_str() != BRIEF) {
        let p = crate::flow::doc_dir(store, slug).join(file);
        if !p.exists() {
            continue;
        }
        std::fs::remove_file(&p).map_err(|e| e.to_string())?;
        if head(tools, store, slug).is_some() {
            commit_file(tools, store, slug, file, Author::You, "Started the item over")?;
        }
    }
    Ok(())
}

/// Replace `old` with `new` in the doc, as Claude. `old` must appear exactly once unless `all`.
pub fn edit(tools: &Tools, store: &Store, slug: &str, old: &str, new: &str, all: bool, summary: &str) -> Result<Option<Version>, String> {
    edit_file(tools, store, slug, DOC, old, new, all, summary)
}

/// [`edit`] for the item doc or the plan (`file`).
#[allow(clippy::too_many_arguments)]
pub fn edit_file(tools: &Tools, store: &Store, slug: &str, file: &str, old: &str, new: &str, all: bool, summary: &str) -> Result<Option<Version>, String> {
    check_shared(file)?;
    check_writable(store, slug, file)?;
    let _g = lock();
    ensure_locked(tools, store, slug)?;
    let text = read_file(store, slug, file).unwrap_or_default();
    let next = replaced(&text, old, new, all)?;
    write_atomic(&file_path(store, slug, file), next.as_bytes()).map_err(|e| e.to_string())?;
    commit_file(tools, store, slug, file, Author::Claude, summary)
}

/// `text` with `old` replaced by `new`: `old` must appear exactly once unless `all`.
pub fn replaced(text: &str, old: &str, new: &str, all: bool) -> Result<String, String> {
    if old.is_empty() {
        return Err("`old` is empty: use write_doc to replace the whole doc".into());
    }
    let n = text.matches(old).count();
    if n == 0 {
        return Err("`old` isn't in the doc; read it again with read_doc".into());
    }
    if n > 1 && !all {
        return Err(format!("`old` is in the doc {n} times; give more context, or set `all`"));
    }
    Ok(if all { text.replace(old, new) } else { text.replacen(old, new, 1) })
}

/// The file changed on disk: if it isn't the latest version, it was someone outside Docket's own
/// writes, which is you (sessions can't edit it). A plan Claude presented ([`PRESENTED`]) is
/// Claude's. Returns whether a version was recorded.
pub fn record_external(tools: &Tools, store: &Store, slug: &str) -> Result<bool, String> {
    let _g = lock();
    if !history_dir(store, slug).join("HEAD").exists() {
        return Ok(false);
    }
    let doc = path(store, slug).exists() && commit(tools, store, slug, Author::You, "Edited the doc")?.is_some();
    let presented = file_path(store, slug, PLAN).with_file_name(PRESENTED);
    let mut claude = false;
    if let Ok(text) = std::fs::read_to_string(&presented) {
        write_atomic(&file_path(store, slug, PLAN), text.as_bytes()).map_err(|e| e.to_string())?;
        claude = commit_file(tools, store, slug, PLAN, Author::Claude, "Presented the plan")?.is_some();
        let _ = std::fs::remove_file(&presented);
    }
    let plan = file_path(store, slug, PLAN).exists() && commit_file(tools, store, slug, PLAN, Author::You, "Edited the plan")?.is_some();
    let brief = brief_path(store, slug).exists() && commit_file(tools, store, slug, BRIEF, Author::You, "Edited the brief")?.is_some();
    Ok(doc || claude || plan || brief)
}

/// Every version, newest first.
pub fn history(tools: &Tools, store: &Store, slug: &str) -> Result<Vec<Version>, String> {
    let _g = lock();
    if !history_dir(store, slug).join("HEAD").exists() {
        return Ok(vec![]);
    }
    history_locked(tools, store, slug)
}

fn history_locked(tools: &Tools, store: &Store, slug: &str) -> Result<Vec<Version>, String> {
    log(tools, store, slug, DOC)
}

/// The versions of `file`, newest first.
fn log(tools: &Tools, store: &Store, slug: &str, file: &str) -> Result<Vec<Version>, String> {
    if head(tools, store, slug).is_none() {
        return Ok(vec![]);
    }
    let mut c = git(tools, store, slug);
    c.args(["log", "--format=%H%x1f%an%x1f%at%x1f%s", "--", file]);
    Ok(run(c)?
        .lines()
        .filter_map(|l| {
            let mut f = l.split('\u{1f}');
            Some(Version {
                id: f.next()?.to_string(),
                author: author_of(f.next()?),
                at: f.next()?.parse().ok()?,
                summary: f.next().unwrap_or("").to_string(),
            })
        })
        .collect())
}

fn check_id(id: &str) -> Result<(), String> {
    if id.len() >= 7 && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(format!("no version `{id}`"))
    }
}

/// The doc's text at version `id`.
pub fn at(tools: &Tools, store: &Store, slug: &str, id: &str) -> Result<String, String> {
    file_at(tools, store, slug, DOC, id)
}

/// `file`'s text at version `id`.
pub fn file_at(tools: &Tools, store: &Store, slug: &str, file: &str, id: &str) -> Result<String, String> {
    check_file(file)?;
    check_id(id)?;
    let _g = lock();
    let mut c = git(tools, store, slug);
    c.args(["show", &format!("{id}:{file}")]);
    run(c).map_err(|_| format!("no version `{id}` of {file}"))
}

/// Your edits to the item doc since Claude last wrote it: the doc as Claude last wrote it, and as it
/// is now. `None` when the latest version isn't yours, or Claude never wrote it.
pub fn your_edits(tools: &Tools, store: &Store, slug: &str) -> Option<(String, String)> {
    let all = versions(tools, store, slug, DOC).ok()?;
    if all.first()?.author != Author::You {
        return None;
    }
    let claude = all.iter().find(|v| v.author == Author::Claude)?;
    let before = file_at(tools, store, slug, DOC, &claude.id).ok()?;
    let now = read(store, slug)?;
    (before != now).then_some((before, now))
}

/// Every version of `file`, newest first.
pub fn versions(tools: &Tools, store: &Store, slug: &str, file: &str) -> Result<Vec<Version>, String> {
    check_file(file)?;
    let _g = lock();
    if !history_dir(store, slug).join("HEAD").exists() {
        return Ok(vec![]);
    }
    log(tools, store, slug, file)
}

/// Restore version `id` as a new version by you. History stays as it was.
pub fn restore(tools: &Tools, store: &Store, slug: &str, id: &str) -> Result<Option<Version>, String> {
    restore_file(tools, store, slug, DOC, id)
}

/// [`restore`] for the item doc or the plan (`file`).
pub fn restore_file(tools: &Tools, store: &Store, slug: &str, file: &str, id: &str) -> Result<Option<Version>, String> {
    let text = file_at(tools, store, slug, file, id)?;
    write_file(tools, store, slug, file, &text, Author::You, &format!("Restored version {}", &id[..7]))
}

/// Who wrote each line of the latest version.
pub fn authors(tools: &Tools, store: &Store, slug: &str) -> Vec<Author> {
    authors_of(tools, store, slug, DOC)
}

/// Who wrote each line of `file`'s latest version.
pub fn authors_of(tools: &Tools, store: &Store, slug: &str, file: &str) -> Vec<Author> {
    let _g = lock();
    if !file_path(store, slug, file).exists() {
        return vec![];
    }
    if head(tools, store, slug).is_none() {
        return vec![];
    }
    let mut c = git(tools, store, slug);
    c.args(["blame", "--line-porcelain", "HEAD", "--", file]);
    run(c)
        .map(|out| out.lines().filter_map(|l| l.strip_prefix("author ")).map(author_of).collect())
        .unwrap_or_default()
}

/// The brief's path: beside the doc.
pub fn brief_path(store: &Store, slug: &str) -> PathBuf {
    crate::flow::doc_dir(store, slug).join(BRIEF)
}

/// The brief's text, if it has one.
pub fn read_brief(store: &Store, slug: &str) -> Option<String> {
    std::fs::read_to_string(brief_path(store, slug)).ok()
}

/// Start the brief from the source's copy of the item (`item.md`) when it has none, as your
/// version. An item with no copy starts from its title.
pub fn ensure_brief(tools: &Tools, store: &Store, slug: &str) -> Result<(), String> {
    let _g = lock();
    ensure_locked(tools, store, slug)?;
    let p = brief_path(store, slug);
    if p.exists() {
        return Ok(());
    }
    let copy = std::fs::read_to_string(store.item_dir(slug).join(crate::store::SOURCE_COPY)).unwrap_or_default();
    let text = if copy.trim().is_empty() {
        let title = store.read_item(slug).ok().flatten().map(|i| i.title).unwrap_or_default();
        format!("# {title}\n")
    } else {
        copy
    };
    write_atomic(&p, text.as_bytes()).map_err(|e| e.to_string())?;
    commit_file(tools, store, slug, BRIEF, Author::You, "Started the brief from the item")?;
    Ok(())
}

/// Write the brief as you, as a version. `None` when the text didn't change.
pub fn write_brief(tools: &Tools, store: &Store, slug: &str, text: &str) -> Result<Option<Version>, String> {
    check_writable(store, slug, BRIEF)?;
    let _g = lock();
    ensure_locked(tools, store, slug)?;
    write_atomic(&brief_path(store, slug), text.as_bytes()).map_err(|e| e.to_string())?;
    commit_file(tools, store, slug, BRIEF, Author::You, "Edited the brief")
}

/// Every version of the brief, newest first.
pub fn brief_history(tools: &Tools, store: &Store, slug: &str) -> Result<Vec<Version>, String> {
    versions(tools, store, slug, BRIEF)
}

/// Whether `p` is an item doc's history (for the watcher, which ignores it).
pub fn in_history(p: &Path) -> bool {
    p.components().any(|c| c.as_os_str() == HISTORY)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(t: &tempfile::TempDir) -> (Store, &'static str) {
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-0123456789ab";
        store.write_item(&crate::docket::tests::sample_item(slug)).unwrap();
        (store, slug)
    }

    #[test]
    fn every_change_is_a_version_by_its_author() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        let v1 = write(&tools, &store, slug, "# Plan\n\nUse a queue.\n", Author::Claude, "Wrote the plan").unwrap().unwrap();
        assert_eq!((v1.author, v1.summary.as_str()), (Author::Claude, "Wrote the plan"));
        assert!(write(&tools, &store, slug, "# Plan\n\nUse a queue.\n", Author::You, "same").unwrap().is_none(), "no change, no version");
        edit(&tools, &store, slug, "a queue", "a stack", false, "").unwrap().unwrap();
        assert_eq!(read(&store, slug).unwrap(), "# Plan\n\nUse a stack.\n");
        let h = history(&tools, &store, slug).unwrap();
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].summary, "Changed the doc");
        assert_eq!(at(&tools, &store, slug, &h[1].id).unwrap(), "# Plan\n\nUse a queue.\n");

        // You edit it elsewhere; the watcher records that as yours, and blame credits the line.
        std::fs::write(path(&store, slug), "# Plan\n\nUse a stack.\nAnd test it.\n").unwrap();
        assert!(record_external(&tools, &store, slug).unwrap());
        assert!(!record_external(&tools, &store, slug).unwrap(), "already recorded");
        assert_eq!(authors(&tools, &store, slug), [Author::Claude, Author::Claude, Author::Claude, Author::You]);
    }

    #[test]
    fn your_edits_are_what_changed_since_claude_last_wrote_the_doc() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        write(&tools, &store, slug, "# Built\n\nA queue.\n", Author::Claude, "Built it").unwrap();
        assert_eq!(your_edits(&tools, &store, slug), None, "Claude wrote it last");
        write(&tools, &store, slug, "# Built\n\nA queue, with retries.\n", Author::You, "Edited").unwrap();
        assert_eq!(your_edits(&tools, &store, slug), Some(("# Built\n\nA queue.\n".into(), "# Built\n\nA queue, with retries.\n".into())));
        write(&tools, &store, slug, "# Built\n\nA queue, with retries.\n\nAdded retries.\n", Author::Claude, "Fixed").unwrap();
        assert_eq!(your_edits(&tools, &store, slug), None, "Claude took them in");
    }

    #[test]
    fn the_brief_starts_from_the_item_and_has_its_own_history() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        std::fs::write(store.item_dir(slug).join(crate::store::SOURCE_COPY), "# Fix login\n\nUsers get logged out.\n").unwrap();
        ensure_brief(&tools, &store, slug).unwrap();
        assert_eq!(read_brief(&store, slug).unwrap(), "# Fix login\n\nUsers get logged out.\n");
        ensure_brief(&tools, &store, slug).unwrap();
        let v = write_brief(&tools, &store, slug, "# Fix login\n\nKeep sessions for a week.\n").unwrap().unwrap();
        assert_eq!(v.author, Author::You);
        assert!(write_brief(&tools, &store, slug, "# Fix login\n\nKeep sessions for a week.\n").unwrap().is_none());
        write(&tools, &store, slug, "# Plan\n", Author::Claude, "Wrote the plan").unwrap().unwrap();
        let b: Vec<_> = brief_history(&tools, &store, slug).unwrap().into_iter().map(|v| v.summary).collect();
        assert_eq!(b, ["Edited the brief", "Started the brief from the item"]);
        let d: Vec<_> = history(&tools, &store, slug).unwrap().into_iter().map(|v| v.summary).collect();
        assert_eq!(d, ["Wrote the plan"], "the doc's history has no brief versions");
        assert_eq!(authors(&tools, &store, slug), [Author::Claude]);

        // Edited elsewhere: recorded as yours, like the doc.
        std::fs::write(brief_path(&store, slug), "# Fix login\n\nA month.\n").unwrap();
        assert!(record_external(&tools, &store, slug).unwrap());
        assert_eq!(brief_history(&tools, &store, slug).unwrap().len(), 3);
    }

    #[test]
    fn a_plan_claude_presented_is_recorded_as_claudes() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        write(&tools, &store, slug, "# Notes\n", Author::Claude, "Wrote the doc").unwrap();
        let presented = file_path(&store, slug, PLAN).with_file_name(PRESENTED);
        std::fs::write(&presented, "# Plan\n\nDo it.\n").unwrap();
        assert!(record_external(&tools, &store, slug).unwrap());
        assert!(!presented.exists(), "taken");
        assert_eq!(std::fs::read_to_string(file_path(&store, slug, PLAN)).unwrap(), "# Plan\n\nDo it.\n");
        let v = versions(&tools, &store, slug, PLAN).unwrap();
        assert_eq!((v[0].author, v[0].summary.as_str()), (Author::Claude, "Presented the plan"));
        // Then you edit it: yours.
        std::fs::write(file_path(&store, slug, PLAN), "# Plan\n\nDo it well.\n").unwrap();
        assert!(record_external(&tools, &store, slug).unwrap());
        assert_eq!(versions(&tools, &store, slug, PLAN).unwrap()[0].author, Author::You);
    }

    #[test]
    fn an_item_with_no_copy_starts_its_brief_from_its_title() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        ensure_brief(&Tools::current(), &store, slug).unwrap();
        let title = store.read_item(slug).unwrap().unwrap().title;
        assert_eq!(read_brief(&store, slug).unwrap(), format!("# {title}\n"));
    }

    #[test]
    fn each_step_is_read_only_once_the_next_starts_until_start_over() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        write_brief(&tools, &store, slug, "# Brief\n").unwrap();
        write_file(&tools, &store, slug, PLAN, "# Plan\n", Author::Claude, "").unwrap();
        assert!(write_brief(&tools, &store, slug, "# Other\n").unwrap_err().contains("Start over"), "a plan: the brief is done");
        write_file(&tools, &store, slug, PLAN, "# Plan, refined\n", Author::You, "").unwrap();
        crate::flow::approve(&store, slug, crate::flow::Approval::AcceptEdits).unwrap();
        assert!(write_file(&tools, &store, slug, PLAN, "# Plan 3\n", Author::Claude, "").unwrap_err().contains("read-only"));
        assert!(edit_file(&tools, &store, slug, PLAN, "Plan", "Plot", false, "").unwrap_err().contains("read-only"));
        write(&tools, &store, slug, "# Built\n", Author::Claude, "").unwrap();
        write(&tools, &store, slug, "# Built, more\n", Author::You, "").unwrap();
        // Start over goes back to the brief.
        clear(&tools, &store, slug).unwrap();
        crate::flow::reset(&store, slug).unwrap();
        write_brief(&tools, &store, slug, "# Again\n").unwrap();
    }

    #[test]
    fn clearing_removes_every_doc_but_the_brief_and_keeps_their_history() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        clear(&tools, &store, slug).unwrap();
        assert!(history(&tools, &store, slug).unwrap().is_empty(), "no doc, nothing to do");
        write_brief(&tools, &store, slug, "# Brief\n").unwrap();
        let v1 = write(&tools, &store, slug, "# Notes\n", Author::Claude, "Wrote the doc").unwrap().unwrap();
        let p1 = write_file(&tools, &store, slug, PLAN, "# Plan\n", Author::Claude, "Wrote the plan").unwrap().unwrap();
        // A doc an older Docket kept (the plan's record, plan.json) goes too.
        std::fs::write(crate::flow::doc_dir(&store, slug).join("plan.json"), "[]\n").unwrap();
        commit_file(&tools, &store, slug, "plan.json", Author::Claude, "Version 1").unwrap();
        clear(&tools, &store, slug).unwrap();
        assert!(!crate::flow::doc_dir(&store, slug).join("plan.json").exists());
        assert_eq!(read_brief(&store, slug).unwrap(), "# Brief\n", "the brief stays");
        let (h, ph) = (history(&tools, &store, slug).unwrap(), versions(&tools, &store, slug, PLAN).unwrap());
        assert_eq!((h[0].author, h[0].summary.as_str()), (Author::You, "Started the item over"));
        assert_eq!(ph[0].summary, "Started the item over");
        assert!(read(&store, slug).is_none() && read_file(&store, slug, PLAN).is_none());
        assert_eq!(at(&tools, &store, slug, &v1.id).unwrap(), "# Notes\n");
        assert_eq!(file_at(&tools, &store, slug, PLAN, &p1.id).unwrap(), "# Plan\n");
        write(&tools, &store, slug, "# Again\n", Author::Claude, "").unwrap().unwrap();
        assert_eq!(history(&tools, &store, slug).unwrap().len(), 3);
    }

    #[test]
    fn the_plan_is_a_doc_of_its_own_that_both_sides_write() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        let v1 = write_file(&tools, &store, slug, PLAN, "# Plan\n\nUse a queue.\n", Author::Claude, "Wrote the plan").unwrap().unwrap();
        edit_file(&tools, &store, slug, PLAN, "a queue", "a stack", false, "Stack").unwrap();
        assert_eq!(read_file(&store, slug, PLAN).unwrap(), "# Plan\n\nUse a stack.\n");
        assert!(read(&store, slug).is_none() && history(&tools, &store, slug).unwrap().is_empty(), "the item doc has none of it");
        std::fs::write(file_path(&store, slug, PLAN), "# Plan\n\nUse a stack.\nAnd retries.\n").unwrap();
        assert!(record_external(&tools, &store, slug).unwrap());
        assert_eq!(authors_of(&tools, &store, slug, PLAN), [Author::Claude, Author::Claude, Author::Claude, Author::You]);
        restore_file(&tools, &store, slug, PLAN, &v1.id).unwrap();
        let h = versions(&tools, &store, slug, PLAN).unwrap();
        assert_eq!(h.iter().map(|v| v.author).collect::<Vec<_>>(), [Author::You, Author::You, Author::Claude, Author::Claude]);
        assert!(write_file(&tools, &store, slug, BRIEF, "x", Author::Claude, "").is_err(), "only you write the brief");
        // A plan.md written through the history is no older item's plan: it stays.
        ensure(&tools, &store, slug).unwrap();
        assert!(read_file(&store, slug, PLAN).is_some() && read(&store, slug).is_none());
    }

    #[test]
    fn edits_need_a_unique_passage() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        write(&tools, &store, slug, "a a b\n", Author::You, "").unwrap();
        assert!(edit(&tools, &store, slug, "a", "c", false, "").unwrap_err().contains("2 times"));
        assert!(edit(&tools, &store, slug, "z", "c", false, "").unwrap_err().contains("isn't in the doc"));
        edit(&tools, &store, slug, "a", "c", true, "").unwrap();
        assert_eq!(read(&store, slug).unwrap(), "c c b\n");
    }

    #[test]
    fn restoring_adds_a_version_and_keeps_history() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        let first = write(&tools, &store, slug, "one\n", Author::Claude, "first").unwrap().unwrap();
        write(&tools, &store, slug, "two\n", Author::You, "second").unwrap();
        let back = restore(&tools, &store, slug, &first.id).unwrap().unwrap();
        assert_eq!(read(&store, slug).unwrap(), "one\n");
        assert_eq!(back.author, Author::You);
        assert_eq!(back.summary, format!("Restored version {}", &first.id[..7]));
        let h = history(&tools, &store, slug).unwrap();
        assert_eq!(h.iter().map(|v| v.summary.as_str()).collect::<Vec<_>>()[1..], ["second", "first"]);
        assert!(at(&tools, &store, slug, "nothex").is_err());
        assert!(restore(&tools, &store, slug, "0123456789abcdef").is_err());
    }

    #[test]
    fn the_plan_and_artifact_move_into_the_doc_once() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        let dir = store.item_dir(slug);
        std::fs::write(dir.join("plan.md"), "# Plan\n\nDo X.\n").unwrap();
        std::fs::write(dir.join("artifact.md"), "# Artifact\n\nDid X.\n").unwrap();
        ensure(&tools, &store, slug).unwrap();
        assert_eq!(read(&store, slug).unwrap(), "# Plan\n\nDo X.\n\n# Artifact\n\nDid X.\n");
        assert!(!dir.join("plan.md").exists() && !dir.join("artifact.md").exists());
        let h = history(&tools, &store, slug).unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].summary, "Moved plan.md and artifact.md into the item doc");

        // Done once: a plan.md that shows up later is left alone.
        std::fs::write(dir.join("plan.md"), "stray").unwrap();
        ensure(&tools, &store, slug).unwrap();
        assert!(dir.join("plan.md").exists());
        assert_eq!(history(&tools, &store, slug).unwrap().len(), 1);
    }

    #[test]
    fn a_doc_from_before_its_history_becomes_the_first_version() {
        let t = tempfile::tempdir().unwrap();
        let (store, slug) = item(&t);
        let tools = Tools::current();
        std::fs::write(path(&store, slug), "mine\n").unwrap();
        ensure(&tools, &store, slug).unwrap();
        let h = history(&tools, &store, slug).unwrap();
        assert_eq!((h.len(), h[0].author), (1, Author::You));
    }
}
