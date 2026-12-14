//! An item's flow: Item → Plan → Artifact.
//!
//! You read the item, press Build plan, shape `plan.md` with Claude, then press Implement: the plan
//! locks and Claude builds, keeping `artifact.md` as an account of what was built and why. You
//! steer both docs with comment threads.
//!
//! The docs live in the item's data folder (Claude's working directory). Docket's own state lives
//! in `items/<slug>/`, which item sessions can't edit:
//! - `flow.json`: the stage, when the plan locked, and per doc what you last saw and who wrote
//!   each line.
//! - `comments.json`: the threads. Only Docket writes it.
//! - `outbox/<session>/*.json`: submitted comments (and opening prompts) waiting for a session.
//!   Whoever delivers a batch first claims it by renaming it into `delivered/`, so each is
//!   delivered once. Docket then marks its messages delivered.
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

pub const PLAN: &str = "plan.md";
pub const ARTIFACT: &str = "artifact.md";
/// A pull request's review summary, in its folder `prs/<n>/` (see `sync`).
pub const REVIEW_DOC: &str = "review.md";
/// The build's changes in the item's worktrees, against their base branch: the Build step's
/// Changes, written by [`build_changes`]. Its threads go to the build session, like the Artifact's.
pub const BUILD_DIFF: &str = "build.diff";
pub const FLOW_FILE: &str = "flow.json";
pub const COMMENTS_FILE: &str = "comments.json";
pub const OUTBOX: &str = "outbox";
pub const DELIVERED: &str = "delivered";

/// One lock for every item's flow and comments: changes are small and rare, and the watcher, the
/// UI and MCP calls can all race on the same files.
static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    /// Reading the item. No item session yet.
    #[default]
    Read,
    /// Shaping the plan with the planning session.
    Plan,
    /// The plan is locked; the build session builds and keeps the Artifact.
    Build,
}

/// Which of the item's Claude sessions: planning and build, and the review session for pull
/// requests that aren't yours (yours are reviewed with the build session, which can change them).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Plan,
    Build,
    Review,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Mode::Plan => "plan",
            Mode::Build => "build",
            Mode::Review => "review",
        }
    }

    pub fn parse(s: &str) -> Option<Mode> {
        match s {
            "plan" => Some(Mode::Plan),
            "build" => Some(Mode::Build),
            "review" => Some(Mode::Review),
            _ => None,
        }
    }

    /// The doc this session writes and whose threads it answers.
    pub fn doc(self) -> &'static str {
        match self {
            Mode::Plan => PLAN,
            Mode::Build => ARTIFACT,
            Mode::Review => REVIEW_DOC,
        }
    }

    /// The session that answers threads on `doc`.
    pub fn for_doc(doc: &str) -> Option<Mode> {
        match doc {
            PLAN => Some(Mode::Plan),
            ARTIFACT | BUILD_DIFF => Some(Mode::Build),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Author {
    You,
    Claude,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocState {
    /// The text when you last looked; what's changed since is highlighted.
    #[serde(default)]
    pub seen: String,
    /// Who wrote each line of `last`.
    #[serde(default)]
    pub authors: Vec<Author>,
    /// The text `authors` describes.
    #[serde(default)]
    pub last: String,
    /// Hash of the text Docket itself last wrote (your edits); any other change is Claude's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub own_write: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flow {
    #[serde(default)]
    pub stage: Stage,
    /// When Implement locked the plan (seconds since the epoch).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan_locked_at: Option<u64>,
    #[serde(default)]
    pub docs: BTreeMap<String, DocState>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MsgState {
    /// Written, waiting for Submit.
    Queued,
    /// Submitted, waiting in the outbox for the session.
    Submitted,
    /// The session has it (and everything Claude writes).
    Delivered,
    /// Posted to the source (a pull request review) by the session's skill; see [`mark_posted`].
    Posted,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub author: Author,
    pub body: String,
    pub at: u64,
    pub state: MsgState,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Comment,
    /// Claude asking about a real preference, with what it would pick.
    Question,
}

/// A line of a pull request's diff that a thread is on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineRef {
    pub path: String,
    /// `new` for added and unchanged lines, `old` for removed ones (GitHub's RIGHT and LEFT).
    pub side: String,
    pub line: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Thread {
    pub id: String,
    pub doc: String,
    /// The pull request, for threads on its review summary or changes (`prs/<n>/`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pr: Option<String>,
    /// For threads on the changes: the line. `quote` is its text, to find it again when the diff moves.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<LineRef>,
    /// Where the thread was posted to the source, once it was.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub posted: Option<String>,
    /// The text it's attached to, and the heading above it.
    pub quote: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heading: Option<String>,
    pub by: Author,
    #[serde(default)]
    pub kind: Kind,
    /// For questions: what Claude would pick, and why.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pick: Option<String>,
    #[serde(default)]
    pub resolved: bool,
    /// Plan threads left open at Implement: kept to read, closed to new messages.
    #[serde(default)]
    pub readonly: bool,
    pub messages: Vec<Message>,
}

impl Thread {
    pub fn open(&self) -> bool {
        !self.resolved && !self.readonly
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Comments {
    #[serde(default)]
    pub next: u64,
    #[serde(default)]
    pub threads: Vec<Thread>,
}

impl Comments {
    fn id(&mut self, prefix: &str) -> String {
        self.next += 1;
        format!("{prefix}{}", self.next)
    }

    fn thread_mut(&mut self, id: &str) -> Result<&mut Thread, String> {
        self.threads.iter_mut().find(|t| t.id == id).ok_or_else(|| format!("no thread `{id}`"))
    }
}

/// A batch for one session: an opening prompt, or submitted messages with their threads.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Batch {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prompt: Option<String>,
    #[serde(default)]
    pub threads: Vec<Thread>,
    /// The messages this batch delivers (the rest of each thread is context).
    #[serde(default)]
    pub message_ids: Vec<String>,
    /// An app event: the session runs the event's skill (see `events.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event: Option<crate::events::EventRef>,
}

/// What the UI shows for an item's flow.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowView {
    pub stage: Stage,
    pub plan_locked_at: Option<u64>,
    pub plan: Option<String>,
    pub artifact: Option<String>,
    pub docs: BTreeMap<String, DocView>,
    pub threads: Vec<Thread>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocView {
    pub seen: String,
    pub authors: Vec<Author>,
}

/// A new thread's first message.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewComment {
    pub doc: String,
    #[serde(default)]
    pub quote: String,
    #[serde(default)]
    pub heading: Option<String>,
    pub body: String,
    #[serde(default)]
    pub kind: Kind,
    #[serde(default)]
    pub pick: Option<String>,
    #[serde(default)]
    pub pr: Option<String>,
    #[serde(default)]
    pub line: Option<LineRef>,
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn hash(text: &str) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(text.as_bytes()))
}

/// The item's data folder, where the docs live: its folder in its docket, or Docket's own.
pub fn doc_dir(store: &Store, slug: &str) -> PathBuf {
    match store.read_item(slug).ok().flatten().and_then(|i| i.docket) {
        Some(b) if b.cwd.is_dir() => b.cwd,
        _ => store.item_dir(slug),
    }
}

pub fn outbox_dir(store: &Store, slug: &str, mode: Mode) -> PathBuf {
    store.item_dir(slug).join(OUTBOX).join(mode.as_str())
}

pub fn delivered_dir(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join(DELIVERED)
}

fn read_json<T: Default + for<'de> Deserialize<'de>>(p: &Path) -> T {
    std::fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_json<T: Serialize>(p: &Path, v: &T) -> io::Result<()> {
    write_atomic(p, &serde_json::to_vec_pretty(v).map_err(io::Error::other)?)
}

pub fn read(store: &Store, slug: &str) -> Flow {
    read_json(&store.item_dir(slug).join(FLOW_FILE))
}

pub fn read_comments(store: &Store, slug: &str) -> Comments {
    read_json(&store.item_dir(slug).join(COMMENTS_FILE))
}

fn write_flow(store: &Store, slug: &str, f: &Flow) -> Result<(), String> {
    write_json(&store.item_dir(slug).join(FLOW_FILE), f).map_err(|e| e.to_string())
}

fn write_comments(store: &Store, slug: &str, c: &Comments) -> Result<(), String> {
    write_json(&store.item_dir(slug).join(COMMENTS_FILE), c).map_err(|e| e.to_string())
}

fn read_doc(store: &Store, slug: &str, doc: &str) -> Option<String> {
    std::fs::read_to_string(doc_dir(store, slug).join(doc)).ok()
}

/// The text of a diff line: in file `path` (its new or old name), on side `new` (added and unchanged
/// lines, by new line number) or `old` (removed lines, by old line number).
pub fn diff_line(diff: &str, at: &LineRef) -> Option<String> {
    let (mut file, mut in_hunk, mut old, mut new) = (false, false, 0u32, 0u32);
    for l in diff.lines() {
        if let Some(rest) = l.strip_prefix("diff --git ") {
            file = rest.split(' ').any(|p| p.strip_prefix("a/").or_else(|| p.strip_prefix("b/")) == Some(at.path.as_str()));
            in_hunk = false;
            continue;
        }
        if !file {
            continue;
        }
        if let Some(h) = l.strip_prefix("@@ -") {
            // `@@ -<old>[,n] +<new>[,n] @@`
            let (o, n) = h.split_once(" +")?;
            old = o.split(',').next()?.parse().ok()?;
            new = n.split([',', ' ']).next()?.parse().ok()?;
            in_hunk = true;
            continue;
        }
        if !in_hunk {
            continue;
        }
        let (kind, text) = l.split_at(l.len().min(1));
        match kind {
            "+" => {
                if at.side == "new" && new == at.line {
                    return Some(text.into());
                }
                new += 1;
            }
            "-" => {
                if at.side == "old" && old == at.line {
                    return Some(text.into());
                }
                old += 1;
            }
            " " | "" => {
                if at.side == "new" && new == at.line {
                    return Some(text.into());
                }
                old += 1;
                new += 1;
            }
            _ => {}
        }
    }
    None
}

/// Whether `doc` is one of a pull request's commentable docs: its review summary or its changes.
pub fn is_pr_doc(doc: &str) -> bool {
    doc == REVIEW_DOC || doc == crate::sync::PR_DIFF
}

fn check_doc(doc: &str) -> Result<(), String> {
    match doc {
        PLAN | ARTIFACT | BUILD_DIFF => Ok(()),
        d if is_pr_doc(d) => Ok(()),
        _ => Err(format!("no doc `{doc}`: it's {PLAN}, {ARTIFACT}, {BUILD_DIFF}, or a pull request's {REVIEW_DOC} or {}", crate::sync::PR_DIFF)),
    }
}

/// Whether session `mode` may comment on doc `doc` (of pull request `pr`): its own doc; a pull
/// request's docs for the review session, and for the build session too when the pull request is
/// yours (Send to Claude has it answer your comments as it changes the code).
pub fn may_comment(store: &Store, slug: &str, mode: Mode, doc: &str, pr: Option<&str>) -> bool {
    match pr {
        Some(pr) if is_pr_doc(doc) => mode == Mode::Review || (mode == Mode::Build && mode_for_pr(store, slug, pr) == Mode::Build),
        _ => Mode::for_doc(doc) == Some(mode),
    }
}

pub fn view(store: &Store, slug: &str) -> FlowView {
    let _g = lock();
    let f = read(store, slug);
    let docs = f
        .docs
        .iter()
        .map(|(k, d)| (k.clone(), DocView { seen: d.seen.clone(), authors: d.authors.clone() }))
        .collect();
    FlowView {
        stage: f.stage,
        plan_locked_at: f.plan_locked_at,
        plan: read_doc(store, slug, PLAN),
        artifact: read_doc(store, slug, ARTIFACT),
        docs,
        threads: read_comments(store, slug).threads,
    }
}

/// Build plan: from Read to Plan, with the `plan.requested` event waiting in the planning session's outbox.
/// Pressing it again later changes nothing.
pub fn start_plan(store: &Store, slug: &str) -> Result<Stage, String> {
    let _g = lock();
    let mut f = read(store, slug);
    if f.stage == Stage::Read {
        f.stage = Stage::Plan;
        write_flow(store, slug, &f)?;
        crate::events::emit(store, slug, Mode::Plan, crate::events::PLAN_REQUESTED, serde_json::json!({}))?;
    }
    Ok(f.stage)
}

/// Why Implement wants a confirmation first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unsettled {
    pub open_threads: usize,
    pub unsent: usize,
}

/// Implement: lock the plan and move to Build. With open plan threads or unsent comments it
/// refuses, saying how many, unless `force`; then open threads become read-only and unsent
/// comments are dropped. Pressing it again later changes nothing.
pub fn implement(store: &Store, slug: &str, force: bool) -> Result<Result<(), Unsettled>, String> {
    let _g = lock();
    let mut f = read(store, slug);
    match f.stage {
        Stage::Build => return Ok(Ok(())),
        Stage::Read => return Err("build a plan first".into()),
        Stage::Plan => {}
    }
    if read_doc(store, slug, PLAN).is_none() {
        return Err(format!("there's no {PLAN} yet"));
    }
    let mut c = read_comments(store, slug);
    let plan_threads = || c.threads.iter().filter(|t| t.doc == PLAN);
    let unsettled = Unsettled {
        open_threads: plan_threads().filter(|t| t.open()).count(),
        unsent: plan_threads().flat_map(|t| &t.messages).filter(|m| m.state == MsgState::Queued).count(),
    };
    if (unsettled.open_threads > 0 || unsettled.unsent > 0) && !force {
        return Ok(Err(unsettled));
    }
    for t in c.threads.iter_mut().filter(|t| t.doc == PLAN) {
        t.messages.retain(|m| m.state != MsgState::Queued);
        if !t.resolved {
            t.readonly = true;
        }
    }
    c.threads.retain(|t| !t.messages.is_empty());
    write_comments(store, slug, &c)?;
    // Nothing left for the planning session to deliver about the plan.
    let _ = std::fs::remove_dir_all(outbox_dir(store, slug, Mode::Plan));
    f.stage = Stage::Build;
    f.plan_locked_at = Some(now());
    write_flow(store, slug, &f)?;
    crate::events::emit(store, slug, Mode::Build, crate::events::BUILD_REQUESTED, serde_json::json!({}))?;
    let plan = doc_dir(store, slug).join(PLAN);
    let _ = set_readonly(&plan);
    Ok(Ok(()))
}

fn set_readonly(p: &Path) -> io::Result<()> {
    let mut perm = std::fs::metadata(p)?.permissions();
    perm.set_readonly(true);
    std::fs::set_permissions(p, perm)
}

/// Save your edit of the plan. Only the plan, and only before it locks.
pub fn save_doc(store: &Store, slug: &str, doc: &str, text: &str) -> Result<(), String> {
    let _g = lock();
    let mut f = read(store, slug);
    if doc != PLAN {
        return Err(format!("only {PLAN} can be edited; comment on {ARTIFACT} instead"));
    }
    if f.stage != Stage::Plan {
        return Err(format!("{PLAN} is locked"));
    }
    let p = doc_dir(store, slug).join(PLAN);
    write_atomic(&p, text.as_bytes()).map_err(|e| e.to_string())?;
    let d = f.docs.entry(PLAN.into()).or_default();
    d.own_write = Some(hash(text));
    record(d, text);
    // What you just wrote isn't news to you.
    d.seen = text.to_string();
    write_flow(store, slug, &f)
}

/// You looked at `doc`: nothing in it is new any more.
pub fn mark_seen(store: &Store, slug: &str, doc: &str) -> Result<(), String> {
    check_doc(doc)?;
    let _g = lock();
    let mut f = read(store, slug);
    let text = read_doc(store, slug, doc).unwrap_or_default();
    let d = f.docs.entry(doc.into()).or_default();
    if d.seen == text {
        return Ok(());
    }
    d.seen = text;
    write_flow(store, slug, &f)
}

/// A doc changed on disk: credit the new lines to whoever wrote them. Returns whether anything
/// changed.
pub fn on_doc_changed(store: &Store, slug: &str, doc: &str) -> Result<bool, String> {
    check_doc(doc)?;
    let _g = lock();
    let mut f = read(store, slug);
    let text = read_doc(store, slug, doc).unwrap_or_default();
    let d = f.docs.entry(doc.into()).or_default();
    if d.last == text && d.authors.len() == lines(&text) {
        return Ok(false);
    }
    record(d, &text);
    write_flow(store, slug, &f)?;
    Ok(true)
}

fn lines(text: &str) -> usize {
    text.lines().count()
}

/// Move `d` to `text`: unchanged lines keep their author, new ones get whoever wrote `text`.
fn record(d: &mut DocState, text: &str) {
    let by = if d.own_write.as_deref() == Some(hash(text).as_str()) { Author::You } else { Author::Claude };
    d.authors = authors_after(&d.last, &d.authors, text, by);
    d.last = text.to_string();
}

/// Per-line authors of `new`, given `old` and its authors.
pub fn authors_after(old: &str, old_authors: &[Author], new: &str, by: Author) -> Vec<Author> {
    use similar::{DiffOp, TextDiff};
    let old_lines: Vec<&str> = old.lines().collect();
    let new_lines: Vec<&str> = new.lines().collect();
    let diff = TextDiff::from_slices(&old_lines, &new_lines);
    let mut out = Vec::with_capacity(new_lines.len());
    for op in diff.ops() {
        match *op {
            DiffOp::Equal { old_index, len, .. } => {
                out.extend((old_index..old_index + len).map(|i| old_authors.get(i).copied().unwrap_or(by)))
            }
            DiffOp::Insert { new_len, .. } | DiffOp::Replace { new_len, .. } => out.extend(std::iter::repeat_n(by, new_len)),
            DiffOp::Delete { .. } => {}
        }
    }
    out
}

/// Start a thread. Yours queue until Submit; Claude's are delivered as written. New threads go on
/// the doc of the current stage: the plan until it locks, then the Artifact.
pub fn add_comment(store: &Store, slug: &str, mut c: NewComment, author: Author) -> Result<Thread, String> {
    check_doc(&c.doc)?;
    // A diff line's text comes from the diff: it's what finds the line again when the diff moves.
    let diff_file = match (c.doc.as_str(), &c.pr) {
        (crate::sync::PR_DIFF, Some(pr)) => Some((pr_dir(store, slug, pr)?.join(crate::sync::PR_DIFF), format!("pull request {pr}'s changes"))),
        (BUILD_DIFF, _) => Some((doc_dir(store, slug).join(BUILD_DIFF), "the build's changes".to_string())),
        _ => None,
    };
    if let (Some((file, what)), Some(l)) = (&diff_file, &c.line) {
        let diff = std::fs::read_to_string(file).map_err(|_| format!("{what} aren't there yet"))?;
        let text = diff_line(&diff, l).ok_or_else(|| {
            format!("{} has no {} line {} in {what} (`new` counts added and unchanged lines in the new file, `old` removed ones in the old file)", l.path, l.side, l.line)
        })?;
        if !c.quote.trim().is_empty() && c.quote.trim() != text.trim() {
            return Err(format!("{} {} line {} is `{}`, not `{}`: check the line number", l.path, l.side, l.line, text.trim(), c.quote.trim()));
        }
        c.quote = text;
    } else if c.quote.trim().is_empty() {
        return Err("a comment needs the quoted text and a message".into());
    }
    if c.body.trim().is_empty() {
        return Err("a comment needs the quoted text and a message".into());
    }
    if c.kind == Kind::Question {
        if author != Author::Claude {
            return Err("only Claude asks questions; comment instead".into());
        }
        if c.pick.as_deref().is_none_or(|p| p.trim().is_empty()) {
            return Err("a question needs `pick`: what you would choose, and why".into());
        }
    }
    let on_pr = is_pr_doc(&c.doc);
    if on_pr {
        let pr = c.pr.as_deref().ok_or("a comment on a pull request's docs needs `pr`")?;
        pr_dir(store, slug, pr)?;
        if (c.doc == crate::sync::PR_DIFF) != c.line.is_some() {
            return Err(format!("comments on {} need `line`, and only those have one", crate::sync::PR_DIFF));
        }
    } else if c.doc == BUILD_DIFF {
        if c.pr.is_some() || c.line.is_none() {
            return Err(format!("comments on {BUILD_DIFF} need `line`, and no `pr`"));
        }
    } else if c.pr.is_some() || c.line.is_some() {
        return Err(format!("{} isn't a pull request's doc", c.doc));
    }
    let _g = lock();
    let stage = read(store, slug).stage;
    let ok = on_pr || match c.doc.as_str() {
        PLAN => stage == Stage::Plan,
        _ => stage == Stage::Build,
    };
    if !ok {
        return Err(match c.doc.as_str() {
            PLAN if stage == Stage::Build => format!("{PLAN} is locked; comment on {ARTIFACT}"),
            PLAN => "there's no plan yet".into(),
            _ => format!("there's no {ARTIFACT} until Implement"),
        });
    }
    let mut all = read_comments(store, slug);
    let thread = Thread {
        id: all.id("t"),
        doc: c.doc,
        pr: c.pr,
        line: c.line,
        posted: None,
        quote: c.quote,
        heading: c.heading.filter(|h| !h.trim().is_empty()),
        by: author,
        kind: c.kind,
        pick: c.pick.filter(|_| c.kind == Kind::Question),
        resolved: false,
        readonly: false,
        messages: vec![Message {
            id: all.id("m"),
            author,
            body: c.body,
            at: now(),
            state: if author == Author::You { MsgState::Queued } else { MsgState::Delivered },
        }],
    };
    all.threads.push(thread.clone());
    write_comments(store, slug, &all)?;
    Ok(thread)
}

/// Reply in a thread. Your reply reopens a resolved thread; Claude can't reply to one.
pub fn reply(store: &Store, slug: &str, thread: &str, body: &str, author: Author) -> Result<Thread, String> {
    if body.trim().is_empty() {
        return Err("a reply needs a message".into());
    }
    let _g = lock();
    let mut all = read_comments(store, slug);
    let id = all.id("m");
    let t = all.thread_mut(thread)?;
    if t.readonly {
        return Err(format!("thread `{thread}` is on the locked plan"));
    }
    if t.resolved {
        if author == Author::Claude {
            return Err(format!("thread `{thread}` is resolved"));
        }
        t.resolved = false;
    }
    t.messages.push(Message {
        id,
        author,
        body: body.to_string(),
        at: now(),
        state: if author == Author::You { MsgState::Queued } else { MsgState::Delivered },
    });
    let t = t.clone();
    write_comments(store, slug, &all)?;
    Ok(t)
}

/// Resolve a thread (yours alone to do; accepting Claude's answer or pick is the same).
///
/// Accepting Claude's pick on an open question you haven't replied to is an answer it's waiting
/// for, so it goes to the session at once (as a submitted message, like Submit sends): "go with
/// your pick". A reply of yours was the answer already.
pub fn resolve(store: &Store, slug: &str, thread: &str) -> Result<Thread, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let (mid, bid) = (all.id("m"), all.id("b"));
    let t = all.thread_mut(thread)?;
    if t.readonly {
        return Err(format!("thread `{thread}` is on the locked plan"));
    }
    let answer = t.kind == Kind::Question && !t.resolved && !t.messages.iter().any(|m| m.author == Author::You);
    t.resolved = true;
    if answer {
        t.messages.push(Message { id: mid.clone(), author: Author::You, body: ACCEPTED_PICK.into(), at: now(), state: MsgState::Submitted });
    }
    let t = t.clone();
    if answer && let Some(mode) = answering_mode(&t) {
        let b = Batch {
            id: format!("{}-{bid}", now()),
            prompt: Some(format!(
                "The user accepted your pick on your question in thread {} ({}): go with it, and pick that work back up. \
                 The thread is resolved; don't reply to it.",
                t.id, t.doc
            )),
            message_ids: vec![mid],
            ..Default::default()
        };
        enqueue(store, slug, mode, &b)?;
    }
    write_comments(store, slug, &all)?;
    Ok(t)
}

/// What accepting Claude's pick says in its thread.
pub const ACCEPTED_PICK: &str = "Accepted: go with your pick.";

/// The session that answers a thread: the doc's, or the review session for a pull request's docs.
fn answering_mode(t: &Thread) -> Option<Mode> {
    if is_pr_doc(&t.doc) { Some(Mode::Review) } else { Mode::for_doc(&t.doc) }
}

/// Delete one of your messages that hasn't been submitted; a thread left empty goes too.
pub fn discard(store: &Store, slug: &str, message: &str) -> Result<(), String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let found = all.threads.iter_mut().find_map(|t| t.messages.iter().position(|m| m.id == message).map(|i| (t, i)));
    let Some((t, i)) = found else { return Err(format!("no message `{message}`")) };
    if t.messages[i].state != MsgState::Queued {
        return Err("that message was already submitted".into());
    }
    t.messages.remove(i);
    all.threads.retain(|t| !t.messages.is_empty());
    write_comments(store, slug, &all)
}

/// Discard every unsent message in one place: pull request `pr`'s threads, or with none the plan's
/// and the Artifact's. Threads left with no messages go too. Returns how many messages went.
pub fn discard_unsent(store: &Store, slug: &str, pr: Option<&str>) -> Result<usize, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let mut n = 0;
    for t in all.threads.iter_mut() {
        let here = match pr {
            Some(pr) => is_pr_doc(&t.doc) && t.pr.as_deref() == Some(pr),
            None => !is_pr_doc(&t.doc),
        };
        if here {
            let before = t.messages.len();
            t.messages.retain(|m| m.state != MsgState::Queued);
            n += before - t.messages.len();
        }
    }
    if n > 0 {
        all.threads.retain(|t| !t.messages.is_empty());
        write_comments(store, slug, &all)?;
    }
    Ok(n)
}

/// Submit every queued message: one outbox batch per session that answers them. Returns how
/// many messages went out.
pub fn submit(store: &Store, slug: &str) -> Result<usize, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let mut batches: BTreeMap<&'static str, Batch> = BTreeMap::new();
    let mut n = 0;
    let stamp = now();
    for t in all.threads.iter_mut() {
        let ids: Vec<String> = t.messages.iter().filter(|m| m.state == MsgState::Queued).map(|m| m.id.clone()).collect();
        if ids.is_empty() {
            continue;
        }
        let Some(mode) = Mode::for_doc(&t.doc) else { continue };
        for m in t.messages.iter_mut().filter(|m| m.state == MsgState::Queued) {
            m.state = MsgState::Submitted;
        }
        n += ids.len();
        let b = batches.entry(mode.as_str()).or_default();
        b.threads.push(t.clone());
        b.message_ids.extend(ids);
    }
    if n == 0 {
        return Ok(0);
    }
    for (mode, mut b) in batches {
        b.id = format!("{stamp}-{}", all.id("b"));
        let mode = Mode::parse(mode).unwrap();
        enqueue(store, slug, mode, &b)?;
    }
    write_comments(store, slug, &all)?;
    Ok(n)
}

/// What you do with a pull request's comments in the Submit dialog. Reviewers comment, approve,
/// request changes, or ask the review session; authors send them to the build session (to change
/// the code) or post them as a comment (GitHub doesn't let you approve your own pull request).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewAction {
    Comment,
    Approve,
    RequestChanges,
    AskAgent,
    SendToAgent,
    CommentOnPr,
}

impl ReviewAction {
    /// Whether the skill posts it to the source (otherwise the session answers the threads).
    pub fn posts(self) -> bool {
        !matches!(self, ReviewAction::AskAgent | ReviewAction::SendToAgent)
    }

    fn for_author(self) -> bool {
        matches!(self, ReviewAction::SendToAgent | ReviewAction::CommentOnPr)
    }

    /// The session that handles it: the build session when it may change the code (yours, sent to
    /// Claude), else the Review step's review session.
    pub fn mode(self) -> Mode {
        if self == ReviewAction::SendToAgent { Mode::Build } else { Mode::Review }
    }
}

/// Submit a pull request's queued comments with an action: one `comments.submitted` event for the
/// session that handles it (see [`ReviewAction::mode`]), whose skill posts them or answers them. Approving and requesting changes
/// work with no comments; the others need some, or a `body`. Returns how many messages went out.
pub fn submit_review(store: &Store, slug: &str, pr: &str, action: ReviewAction, body: Option<String>) -> Result<usize, String> {
    let dir = pr_dir(store, slug, pr)?;
    let info = item_pr(store, slug, pr).ok_or_else(|| format!("the item has no pull request `{pr}`"))?;
    let author = info.get("role").and_then(|r| r.as_str()) == Some("author");
    if author != action.for_author() {
        return Err(if author { "that's for reviewers; you wrote this pull request".into() } else { "that's for the pull request's author".into() });
    }
    let body = body.filter(|b| !b.trim().is_empty());
    let mode = action.mode();
    let _g = lock();
    let mut all = read_comments(store, slug);
    let mut ids = vec![];
    let mut threads = vec![];
    for t in all.threads.iter().filter(|t| t.pr.as_deref() == Some(pr) && is_pr_doc(&t.doc)) {
        let new: Vec<&Message> = t.messages.iter().filter(|m| m.state == MsgState::Queued).collect();
        if new.is_empty() {
            continue;
        }
        ids.extend(new.iter().map(|m| m.id.clone()));
        threads.push(serde_json::json!({
            "id": t.id,
            "doc": t.doc,
            "path": t.line.as_ref().map(|l| &l.path),
            "side": t.line.as_ref().map(|l| if l.side == "old" { "LEFT" } else { "RIGHT" }),
            "line": t.line.as_ref().map(|l| l.line),
            "heading": t.heading,
            "quote": t.quote,
            "messages": t.messages.iter().map(|m| serde_json::json!({ "id": m.id, "author": m.author, "body": m.body, "new": m.state == MsgState::Queued })).collect::<Vec<_>>(),
        }));
    }
    if ids.is_empty() && body.is_none() && !matches!(action, ReviewAction::Approve | ReviewAction::RequestChanges) {
        return Err("nothing to submit: add a comment or a message".into());
    }
    let data = serde_json::json!({
        "action": action,
        "posts": action.posts(),
        "body": body,
        "pr": info,
        "threads": threads,
        "review": dir.join(REVIEW_DOC),
        "diff": dir.join(crate::sync::PR_DIFF),
    });
    let kind = crate::events::COMMENTS_SUBMITTED;
    if crate::events::emit_batch(store, slug, mode, kind, Some(pr), data, ids.clone())?.is_none() {
        return Err(format!("there's no `{}` skill in this docket to handle it", crate::events::skill_name(kind)));
    }
    for m in all.threads.iter_mut().flat_map(|t| t.messages.iter_mut()).filter(|m| ids.contains(&m.id)) {
        m.state = MsgState::Submitted;
    }
    write_comments(store, slug, &all)?;
    Ok(ids.len())
}

/// Record that a skill posted threads to the source (`url`: the review or comment): your messages in
/// them become posted.
pub fn mark_posted(store: &Store, slug: &str, thread_ids: &[String], url: &str) -> Result<Vec<Thread>, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let mut out = vec![];
    for id in thread_ids {
        let t = all.thread_mut(id)?;
        if t.pr.is_none() {
            return Err(format!("thread `{id}` isn't on a pull request"));
        }
        t.posted = Some(url.to_string());
        for m in t.messages.iter_mut().filter(|m| m.author == Author::You && matches!(m.state, MsgState::Submitted | MsgState::Delivered)) {
            m.state = MsgState::Posted;
        }
        out.push(t.clone());
    }
    write_comments(store, slug, &all)?;
    Ok(out)
}

/// Put a batch in a session's outbox.
pub fn enqueue(store: &Store, slug: &str, mode: Mode, b: &Batch) -> Result<(), String> {
    let dir = outbox_dir(store, slug, mode);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_json(&dir.join(format!("{}.json", b.id)), b).map_err(|e| e.to_string())
}

/// Queue an opening prompt for a session (Build plan, Implement).
pub fn enqueue_prompt(store: &Store, slug: &str, mode: Mode, prompt: String) -> Result<(), String> {
    let b = Batch { id: format!("{}-p{}", now(), mode.as_str()), prompt: Some(prompt), ..Default::default() };
    enqueue(store, slug, mode, &b)
}

/// Delete the batches waiting in a session's outbox that `stale` picks (and their event files).
pub fn drop_waiting(store: &Store, slug: &str, mode: Mode, stale: impl Fn(&Batch) -> bool) {
    for e in std::fs::read_dir(outbox_dir(store, slug, mode)).into_iter().flatten().flatten() {
        let b: Batch = read_json(&e.path());
        if stale(&b) && std::fs::remove_file(e.path()).is_ok() {
            if let Some(ev) = &b.event {
                let _ = std::fs::remove_file(&ev.path);
            }
        }
    }
}

/// One of the item's pull requests, as its source lists it in `payload.prs`.
pub fn item_pr(store: &Store, slug: &str, pr: &str) -> Option<serde_json::Value> {
    let item = store.read_item(slug).ok().flatten()?;
    item.payload.get("prs")?.as_array()?.iter().find(|p| p.get("number").map(|n| n.to_string().trim_matches('"') == pr).unwrap_or(false)).cloned()
}

/// The session that works on pull request `pr`'s code: the build session for yours (it can change
/// them), the review session for anyone else's. Where news of the pull request goes; the Review step
/// itself always talks to the review session.
pub fn mode_for_pr(store: &Store, slug: &str, pr: &str) -> Mode {
    match item_pr(store, slug, pr).and_then(|p| p.get("role").and_then(|r| r.as_str()).map(str::to_string)).as_deref() {
        Some("author") => Mode::Build,
        _ => Mode::Review,
    }
}

/// A pull request's folder in the item's data folder: `prs/<n>/`.
pub fn pr_dir(store: &Store, slug: &str, pr: &str) -> Result<PathBuf, String> {
    if pr.is_empty() || !pr.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(format!("no pull request `{pr}`"));
    }
    Ok(doc_dir(store, slug).join(crate::sync::PRS).join(pr))
}

/// What the Build and Review steps show for a pull request.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrDocs {
    pub description: Option<String>,
    pub diff: Option<String>,
    pub review: Option<String>,
}

pub fn pr_docs(store: &Store, slug: &str, pr: &str) -> Result<PrDocs, String> {
    let dir = pr_dir(store, slug, pr)?;
    let read = |f: &str| std::fs::read_to_string(dir.join(f)).ok();
    Ok(PrDocs { description: read(crate::sync::PR_DOC), diff: read(crate::sync::PR_DIFF), review: read(REVIEW_DOC) })
}

/// The Build step's Changes: what the build changed in each of the item's git worktrees against
/// the base it branched from (`origin/HEAD`, else main or master), committed or not, new files
/// included. Written to [`BUILD_DIFF`] in the item's folder, where its threads find their lines,
/// and returned. Paths are prefixed with the worktree's name when the item has more than one.
pub fn build_changes(store: &Store, tools: &crate::tools::Tools, slug: &str) -> Result<String, String> {
    let item = store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let dirs = item.docket.as_ref().map(|d| d.dirs.clone()).unwrap_or_default();
    let git = |dir: &Path, args: &[&str]| -> Option<String> {
        let out = tools.cmd("git").arg("-C").arg(dir).args(args).output().ok()?;
        // `diff --no-index` exits 1 when the files differ.
        (out.status.success() || args.contains(&"--no-index")).then(|| String::from_utf8_lossy(&out.stdout).into_owned())
    };
    let mut diff = String::new();
    for dir in dirs.iter().filter(|d| git(d, &["rev-parse", "--is-inside-work-tree"]).is_some_and(|o| o.trim() == "true")) {
        let base = ["refs/remotes/origin/HEAD", "origin/main", "origin/master", "main", "master"]
            .iter()
            .find_map(|b| git(dir, &["merge-base", "HEAD", b]))
            .map(|b| b.trim().to_string())
            .ok_or_else(|| format!("{} has no main or master branch to compare with", dir.display()))?;
        let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let (src, dst) = if dirs.len() > 1 { (format!("--src-prefix=a/{name}/"), format!("--dst-prefix=b/{name}/")) } else { ("--src-prefix=a/".into(), "--dst-prefix=b/".into()) };
        let opts = ["--no-color", "--no-ext-diff", src.as_str(), dst.as_str()];
        diff += &git(dir, &[&["diff"][..], &opts, &[base.as_str(), "--"]].concat()).ok_or_else(|| format!("git diff failed in {}", dir.display()))?;
        for f in git(dir, &["ls-files", "--others", "--exclude-standard", "-z"]).unwrap_or_default().split('\0').filter(|f| !f.is_empty()) {
            diff += &git(dir, &[&["diff"][..], &opts, &["--no-index", "--", "/dev/null", f]].concat()).unwrap_or_default();
        }
    }
    crate::store::write_atomic(&doc_dir(store, slug).join(BUILD_DIFF), diff.as_bytes()).map_err(|e| e.to_string())?;
    Ok(diff)
}

/// Publish, on the Build step: ask the build session to publish the work, as the docket's
/// `on-publish-requested` skill says (by default: push, and open the pull request or update the one
/// already open, with the line that files it under the item, `Closes <repo>#<issue>` for a GitHub
/// issue). The item's pull request takes it to Review. Only while building.
pub fn publish(store: &Store, slug: &str) -> Result<(), String> {
    if read(store, slug).stage != Stage::Build {
        return Err("Publish is for an item that's being built: press Implement first".into());
    }
    let item = store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let closes = match (item.tags.get("repo"), item.tags.get("issue")) {
        (Some(repo), Some(n)) => format!("Closes {repo}#{n}"),
        _ => String::new(),
    };
    let data = serde_json::json!({
        "item": { "id": item.id, "title": item.title, "url": item.tags.get("url"), "tags": item.tags },
        "closes": closes,
        "artifact": doc_dir(store, slug).join(ARTIFACT),
        "worktrees": item.docket.as_ref().map(|d| d.dirs.clone()).unwrap_or_default(),
        "prs": item.payload.get("prs").cloned().unwrap_or(serde_json::json!([])),
    });
    match crate::events::emit(store, slug, Mode::Build, crate::events::PUBLISH_REQUESTED, data)? {
        Some(_) => Ok(()),
        None => Err(format!("there's no `{}` skill in this docket", crate::events::skill_name(crate::events::PUBLISH_REQUESTED))),
    }
}

/// Review, on the Review step: ask the review session to review `pr` (yours too: a fresh look):
/// comments on lines of its changes, and a summary for a person to read. Returns that session, for
/// the app to open.
pub fn request_review(store: &Store, slug: &str, pr: &str) -> Result<Mode, String> {
    let dir = pr_dir(store, slug, pr)?;
    let info = item_pr(store, slug, pr).ok_or_else(|| format!("the item has no pull request `{pr}`"))?;
    let mode = Mode::Review;
    let data = serde_json::json!({
        "pr": info,
        "description": dir.join(crate::sync::PR_DOC),
        "diff": dir.join(crate::sync::PR_DIFF),
        "review": dir.join(REVIEW_DOC),
    });
    crate::events::emit_for(store, slug, mode, crate::events::REVIEW_REQUESTED, Some(pr), data)?;
    Ok(mode)
}

/// You set the item done: tell its sessions with `item.done` (when the docket has a skill for it), so
/// a skill can tidy up (release a worktree, close the issue…). It goes to the build session when
/// anything was built (here, or a pull request of yours), else the session you worked in; it waits
/// there until that session next runs.
pub fn item_done(store: &Store, slug: &str) -> Result<Option<crate::events::EventRef>, String> {
    let item = store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let prs = item.payload.get("prs").cloned().unwrap_or(serde_json::json!([]));
    let yours = prs.as_array().is_some_and(|a| a.iter().any(|p| p.get("role").and_then(|r| r.as_str()) == Some("author")));
    let mode = match read(store, slug).stage {
        Stage::Build => Mode::Build,
        _ if yours => Mode::Build,
        Stage::Plan => Mode::Plan,
        _ if prs.as_array().is_some_and(|a| !a.is_empty()) => Mode::Review,
        _ => return Ok(None),
    };
    let data = serde_json::json!({ "title": item.title, "id": item.id, "source": item.source, "prs": prs, "docs": doc_dir(store, slug) });
    crate::events::emit_for(store, slug, mode, crate::events::ITEM_DONE, None, data)
}

/// Claim the oldest batch in a session's outbox: move it to `delivered/` and return it. `None` if
/// it's empty or someone else claimed it first. The hook scripts do the same in Python.
pub fn claim(store: &Store, slug: &str, mode: Mode) -> Option<Batch> {
    let dir = outbox_dir(store, slug, mode);
    let mut names: Vec<PathBuf> = std::fs::read_dir(&dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .collect();
    names.sort();
    let done = delivered_dir(store, slug);
    std::fs::create_dir_all(&done).ok()?;
    for p in names {
        let to = done.join(p.file_name()?);
        if std::fs::rename(&p, &to).is_ok() {
            return std::fs::read(&to).ok().and_then(|b| serde_json::from_slice(&b).ok());
        }
    }
    None
}

/// Whether a session has anything waiting.
pub fn has_outbox(store: &Store, slug: &str, mode: Mode) -> bool {
    std::fs::read_dir(outbox_dir(store, slug, mode))
        .map(|rd| rd.flatten().any(|e| e.path().extension().is_some_and(|x| x == "json")))
        .unwrap_or(false)
}

/// Mark the messages of every batch in `delivered/` delivered, then clear it out. Returns whether
/// any message changed.
pub fn settle_delivered(store: &Store, slug: &str) -> Result<bool, String> {
    let _g = lock();
    let dir = delivered_dir(store, slug);
    let Ok(rd) = std::fs::read_dir(&dir) else { return Ok(false) };
    let files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect();
    if files.is_empty() {
        return Ok(false);
    }
    let mut all = read_comments(store, slug);
    let mut changed = false;
    for p in &files {
        let b: Batch = read_json(p);
        for t in all.threads.iter_mut() {
            for m in t.messages.iter_mut() {
                if m.state == MsgState::Submitted && b.message_ids.contains(&m.id) {
                    m.state = MsgState::Delivered;
                    changed = true;
                }
            }
        }
    }
    if changed {
        write_comments(store, slug, &all)?;
    }
    for p in files {
        let _ = std::fs::remove_file(p);
    }
    Ok(changed)
}

/// A batch as text for Claude: the opening prompt, or each thread with its new messages marked.
pub fn render_batch(b: &Batch, dir: &Path) -> String {
    let mut out = String::new();
    if let Some(e) = &b.event {
        out.push_str(&e.instruction());
        out.push('\n');
    }
    if let Some(p) = &b.prompt {
        out.push_str(p);
        out.push('\n');
    }
    if !b.threads.is_empty() {
        out.push_str(
            "The user submitted comments on Docket's docs. Reply to each thread with the docket `reply_comment` \
             tool (thread id below). Change the doc or the code only if you agree, or the user asks.\n",
        );
    }
    for t in &b.threads {
        out.push_str(&format!("\nThread {} on {}", t.id, dir.join(&t.doc).display()));
        if let Some(h) = &t.heading {
            out.push_str(&format!(", under \"{h}\""));
        }
        out.push_str(":\n");
        for l in t.quote.lines() {
            out.push_str(&format!("> {l}\n"));
        }
        if let Some(p) = &t.pick {
            out.push_str(&format!("(Your question; you would pick: {p})\n"));
        }
        for m in &t.messages {
            let who = match m.author {
                Author::You => "User",
                Author::Claude => "You",
            };
            let new = if b.message_ids.contains(&m.id) { " [new]" } else { "" };
            out.push_str(&format!("{who}{new}: {}\n", m.body));
        }
    }
    out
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

    fn write(store: &Store, doc: &str, text: &str) {
        let p = doc_dir(store, SLUG).join(doc);
        if let Ok(m) = std::fs::metadata(&p) {
            let mut perm = m.permissions();
            #[allow(clippy::permissions_set_readonly_false)]
            perm.set_readonly(false);
            std::fs::set_permissions(&p, perm).unwrap();
        }
        std::fs::write(p, text).unwrap();
    }

    fn comment(doc: &str, body: &str) -> NewComment {
        NewComment { doc: doc.into(), quote: "Use middleware".into(), heading: Some("Approach".into()), body: body.into(), ..Default::default() }
    }

    #[test]
    fn stages_only_move_forward() {
        let (_t, store) = setup();
        assert_eq!(read(&store, SLUG).stage, Stage::Read);
        assert!(implement(&store, SLUG, true).unwrap_err().contains("plan first"));
        assert_eq!(start_plan(&store, SLUG).unwrap(), Stage::Plan);
        assert!(implement(&store, SLUG, true).unwrap_err().contains("no plan.md"));
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, false).unwrap().unwrap();
        assert_eq!(read(&store, SLUG).stage, Stage::Build);
        assert!(read(&store, SLUG).plan_locked_at.is_some());
        // Pressing either button again changes nothing.
        assert_eq!(start_plan(&store, SLUG).unwrap(), Stage::Build);
        implement(&store, SLUG, false).unwrap().unwrap();
        assert_eq!(read(&store, SLUG).stage, Stage::Build);
    }

    #[test]
    fn implement_asks_first_about_open_threads_then_locks_the_plan() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\n## Approach\nUse middleware\n");
        let open = add_comment(&store, SLUG, comment(PLAN, "why?"), Author::You).unwrap();
        submit(&store, SLUG).unwrap();
        let draft = add_comment(&store, SLUG, comment(PLAN, "never sent"), Author::You).unwrap();
        assert_eq!(implement(&store, SLUG, false).unwrap(), Err(Unsettled { open_threads: 2, unsent: 1 }));
        assert_eq!(read(&store, SLUG).stage, Stage::Plan, "nothing changed");

        implement(&store, SLUG, true).unwrap().unwrap();
        let c = read_comments(&store, SLUG);
        let t = c.threads.iter().find(|t| t.id == open.id).unwrap();
        assert!(t.readonly && !t.open());
        assert!(!c.threads.iter().any(|t| t.id == draft.id), "an unsent thread is dropped");
        assert!(!has_outbox(&store, SLUG, Mode::Plan), "nothing left to deliver to the planner");
        assert!(reply(&store, SLUG, &open.id, "more", Author::You).unwrap_err().contains("locked"));
        assert!(save_doc(&store, SLUG, PLAN, "x").unwrap_err().contains("locked"));
        assert!(add_comment(&store, SLUG, comment(PLAN, "x"), Author::You).unwrap_err().contains("locked"));
        let perm = std::fs::metadata(doc_dir(&store, SLUG).join(PLAN)).unwrap().permissions();
        assert!(perm.readonly(), "plan.md is read-only on disk too");
    }

    #[test]
    fn only_the_plan_is_editable() {
        let (_t, store) = setup();
        assert!(save_doc(&store, SLUG, PLAN, "x").unwrap_err().contains("locked"), "not before Build plan");
        start_plan(&store, SLUG).unwrap();
        assert!(save_doc(&store, SLUG, ARTIFACT, "x").unwrap_err().contains("comment on artifact.md"));
        save_doc(&store, SLUG, PLAN, "# Mine\n").unwrap();
        assert_eq!(std::fs::read_to_string(doc_dir(&store, SLUG).join(PLAN)).unwrap(), "# Mine\n");
        assert_eq!(view(&store, SLUG).plan.as_deref(), Some("# Mine\n"));
    }

    #[test]
    fn changes_docket_did_not_write_are_claudes() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\nA\nB\n");
        assert!(on_doc_changed(&store, SLUG, PLAN).unwrap());
        assert!(!on_doc_changed(&store, SLUG, PLAN).unwrap(), "no change, no write");
        let authors = |s: &Store| read(s, SLUG).docs[PLAN].authors.clone();
        assert_eq!(authors(&store), vec![Author::Claude; 3]);

        save_doc(&store, SLUG, PLAN, "# Plan\nA\nmine\nB\n").unwrap();
        assert_eq!(authors(&store), [Author::Claude, Author::Claude, Author::You, Author::Claude]);
        // The watcher seeing Docket's own write changes nothing.
        assert!(!on_doc_changed(&store, SLUG, PLAN).unwrap());

        write(&store, PLAN, "# Plan\nA\nmine\nB2\n");
        on_doc_changed(&store, SLUG, PLAN).unwrap();
        assert_eq!(authors(&store), [Author::Claude, Author::Claude, Author::You, Author::Claude]);
        write(&store, PLAN, "# Plan\nmine\n");
        on_doc_changed(&store, SLUG, PLAN).unwrap();
        assert_eq!(authors(&store), [Author::Claude, Author::You], "deleted lines take their authors with them");
    }

    #[test]
    fn seen_follows_what_you_looked_at() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "v1\n");
        mark_seen(&store, SLUG, PLAN).unwrap();
        write(&store, PLAN, "v2\n");
        assert_eq!(view(&store, SLUG).docs[PLAN].seen, "v1\n");
        mark_seen(&store, SLUG, PLAN).unwrap();
        assert_eq!(view(&store, SLUG).docs[PLAN].seen, "v2\n");
        assert!(mark_seen(&store, SLUG, "doc.md").is_err());
    }

    #[test]
    fn threads_queue_until_submit_and_go_to_the_docs_session() {
        let (_t, store) = setup();
        assert!(add_comment(&store, SLUG, comment(PLAN, "x"), Author::You).unwrap_err().contains("no plan yet"));
        start_plan(&store, SLUG).unwrap();
        assert!(add_comment(&store, SLUG, comment(ARTIFACT, "x"), Author::You).unwrap_err().contains("until Implement"));
        let t = add_comment(&store, SLUG, comment(PLAN, "use middleware instead"), Author::You).unwrap();
        assert_eq!(t.messages[0].state, MsgState::Queued);
        reply(&store, SLUG, &t.id, "and log it", Author::You).unwrap();
        // Only Build plan's event is waiting; comments wait for Submit.
        let opening = claim(&store, SLUG, Mode::Plan).unwrap();
        assert!(opening.event.unwrap().kind == crate::events::PLAN_REQUESTED && opening.threads.is_empty());
        assert!(!has_outbox(&store, SLUG, Mode::Plan), "nothing sent before Submit");

        assert_eq!(submit(&store, SLUG).unwrap(), 2);
        assert_eq!(submit(&store, SLUG).unwrap(), 0, "nothing new to submit");
        assert!(has_outbox(&store, SLUG, Mode::Plan));
        assert!(!has_outbox(&store, SLUG, Mode::Build));
        let all = read_comments(&store, SLUG);
        assert!(all.threads[0].messages.iter().all(|m| m.state == MsgState::Submitted));

        // Claimed once, then settled as delivered.
        let b = claim(&store, SLUG, Mode::Plan).unwrap();
        assert_eq!(b.message_ids.len(), 2);
        assert!(claim(&store, SLUG, Mode::Plan).is_none());
        let text = render_batch(&b, &doc_dir(&store, SLUG));
        assert!(text.contains(&format!("Thread {}", t.id)) && text.contains("reply_comment"), "{text}");
        assert!(text.contains("> Use middleware") && text.contains("User [new]: use middleware instead"), "{text}");
        assert!(settle_delivered(&store, SLUG).unwrap());
        let all = read_comments(&store, SLUG);
        assert!(all.threads[0].messages.iter().all(|m| m.state == MsgState::Delivered));
        assert!(!settle_delivered(&store, SLUG).unwrap());
    }

    #[test]
    fn claude_replies_and_asks_but_only_you_resolve() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, true).unwrap().unwrap();
        while claim(&store, SLUG, Mode::Build).is_some() {}
        let q = NewComment { kind: Kind::Question, ..comment(ARTIFACT, "Which redirect?") };
        assert!(add_comment(&store, SLUG, q.clone(), Author::Claude).unwrap_err().contains("pick"));
        assert!(add_comment(&store, SLUG, q.clone(), Author::You).unwrap_err().contains("only Claude"));
        let q = add_comment(&store, SLUG, NewComment { pick: Some("302, it's temporary".into()), ..q }, Author::Claude).unwrap();
        assert_eq!((q.kind, q.messages[0].state), (Kind::Question, MsgState::Delivered));
        reply(&store, SLUG, &q.id, "301", Author::You).unwrap();
        reply(&store, SLUG, &q.id, "ok, 301", Author::Claude).unwrap();
        let t = resolve(&store, SLUG, &q.id).unwrap();
        assert!(t.resolved);
        assert!(reply(&store, SLUG, &q.id, "more", Author::Claude).unwrap_err().contains("resolved"));
        assert!(!reply(&store, SLUG, &q.id, "reopen", Author::You).unwrap().resolved);
        assert!(!has_outbox(&store, SLUG, Mode::Build), "your reply was the answer; accepting after it sends nothing more");
    }

    #[test]
    fn accepting_a_pick_tells_the_session_to_go_with_it() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, true).unwrap().unwrap();
        while claim(&store, SLUG, Mode::Build).is_some() {}
        let q = NewComment { kind: Kind::Question, pick: Some("7 days".into()), ..comment(ARTIFACT, "How long?") };
        let q = add_comment(&store, SLUG, q, Author::Claude).unwrap();
        let t = resolve(&store, SLUG, &q.id).unwrap();
        let m = t.messages.last().unwrap();
        assert_eq!((t.resolved, m.author, m.body.as_str(), m.state), (true, Author::You, ACCEPTED_PICK, MsgState::Submitted));
        let b = claim(&store, SLUG, Mode::Build).expect("sent to the build session");
        assert!(b.prompt.as_deref().unwrap().contains(&q.id), "{b:?}");
        assert_eq!(b.message_ids, vec![m.id.clone()]);
        settle_delivered(&store, SLUG).unwrap();
        assert_eq!(read_comments(&store, SLUG).threads[0].messages.last().unwrap().state, MsgState::Delivered);
        // Once is enough: resolving again sends nothing.
        resolve(&store, SLUG, &q.id).unwrap();
        assert!(!has_outbox(&store, SLUG, Mode::Build));
    }

    #[test]
    fn unsent_messages_can_be_discarded() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        let t = add_comment(&store, SLUG, comment(PLAN, "oops"), Author::You).unwrap();
        discard(&store, SLUG, &t.messages[0].id).unwrap();
        assert!(read_comments(&store, SLUG).threads.is_empty());
        let t = add_comment(&store, SLUG, comment(PLAN, "keep"), Author::You).unwrap();
        submit(&store, SLUG).unwrap();
        assert!(discard(&store, SLUG, &t.messages[0].id).unwrap_err().contains("already submitted"));
    }

    #[test]
    fn each_button_sends_its_sessions_event_once() {
        let (_t, store) = setup();
        start_plan(&store, SLUG).unwrap();
        start_plan(&store, SLUG).unwrap();
        let e = claim(&store, SLUG, Mode::Plan).unwrap().event.unwrap();
        assert_eq!((e.kind.as_str(), e.skill.as_str()), (crate::events::PLAN_REQUESTED, "on-plan-requested"));
        assert!(claim(&store, SLUG, Mode::Plan).is_none(), "once");
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, false).unwrap().unwrap();
        implement(&store, SLUG, false).unwrap().unwrap();
        let e = claim(&store, SLUG, Mode::Build).unwrap().event.unwrap();
        assert_eq!(e.kind, crate::events::BUILD_REQUESTED);
        assert!(claim(&store, SLUG, Mode::Build).is_none(), "once");
        // A working session's hooks are told to run the skill.
        let b = Batch { id: "x".into(), event: Some(e.clone()), ..Default::default() };
        assert_eq!(render_batch(&b, Path::new("/d")), format!("{}\n", e.instruction()));
    }

    #[test]
    fn the_builds_changes_are_diffed_against_main_and_their_threads_go_to_the_build_session() {
        let (t, store) = setup();
        let repo = t.path().join("wt");
        std::fs::create_dir_all(&repo).unwrap();
        let git = |args: &[&str]| {
            let ok = std::process::Command::new("git").arg("-C").arg(&repo).args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]).args(args).status().unwrap().success();
            assert!(ok, "git {args:?}");
        };
        git(&["init", "-q", "-b", "main"]);
        std::fs::write(repo.join("a.txt"), "one\ntwo\n").unwrap();
        git(&["add", "."]);
        git(&["commit", "-qm", "base"]);
        git(&["checkout", "-qb", "issue-1"]);
        std::fs::write(repo.join("a.txt"), "one\nTWO\n").unwrap();
        git(&["commit", "-qam", "built"]);
        std::fs::write(repo.join("a.txt"), "one\nTWO\nthree\n").unwrap();
        std::fs::write(repo.join("new.txt"), "fresh\n").unwrap();
        let mut i = store.read_item(SLUG).unwrap().unwrap();
        i.docket.as_mut().unwrap().dirs = vec![repo.clone()];
        store.write_item(&i).unwrap();

        let diff = build_changes(&store, &crate::tools::Tools::current(), SLUG).unwrap();
        for want in ["+++ b/a.txt", "-two", "+TWO", "+three", "+++ b/new.txt", "+fresh"] {
            assert!(diff.contains(want), "{want}: {diff}");
        }
        assert_eq!(std::fs::read_to_string(doc_dir(&store, SLUG).join(BUILD_DIFF)).unwrap(), diff);

        let on = |line| NewComment {
            doc: BUILD_DIFF.into(),
            quote: String::new(),
            body: "why caps?".into(),
            line: Some(LineRef { path: "a.txt".into(), side: "new".into(), line }),
            ..Default::default()
        };
        assert!(add_comment(&store, SLUG, on(2), Author::You).unwrap_err().contains("Implement"), "only while building");
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, true).unwrap().unwrap();
        while claim(&store, SLUG, Mode::Build).is_some() {}
        let th = add_comment(&store, SLUG, on(2), Author::You).unwrap();
        assert_eq!(th.quote, "TWO");
        assert!(add_comment(&store, SLUG, NewComment { line: None, ..on(2) }, Author::You).is_err(), "needs its line");
        assert!(may_comment(&store, SLUG, Mode::Build, BUILD_DIFF, None));
        assert_eq!(submit(&store, SLUG).unwrap(), 1);
        assert_eq!(claim(&store, SLUG, Mode::Build).unwrap().threads[0].id, th.id);
    }

    #[test]
    fn publish_asks_the_build_session_with_the_line_that_closes_the_issue() {
        let (_t, store) = setup();
        assert!(publish(&store, SLUG).unwrap_err().contains("Implement"), "not before building");
        let mut i = store.read_item(SLUG).unwrap().unwrap();
        i.tags.insert("repo".into(), "acme/api".into());
        i.tags.insert("issue".into(), "12".into());
        store.write_item(&i).unwrap();
        start_plan(&store, SLUG).unwrap();
        write(&store, PLAN, "# Plan\n");
        implement(&store, SLUG, true).unwrap().unwrap();
        while claim(&store, SLUG, Mode::Build).is_some() {}
        publish(&store, SLUG).unwrap();
        let e = claim(&store, SLUG, Mode::Build).unwrap().event.unwrap();
        assert_eq!((e.kind.as_str(), e.skill.as_str()), (crate::events::PUBLISH_REQUESTED, "on-publish-requested"));
        let ev: serde_json::Value = serde_json::from_slice(&std::fs::read(&e.path).unwrap()).unwrap();
        assert_eq!(ev["data"]["closes"], "Closes acme/api#12");
        assert_eq!(ev["data"]["prs"], serde_json::json!([]), "what Docket knows, for the skill's check for an open one");
        assert!(ev["data"]["artifact"].as_str().unwrap().ends_with(ARTIFACT));
    }

    #[test]
    fn prompts_wait_in_the_outbox() {
        let (_t, store) = setup();
        enqueue_prompt(&store, SLUG, Mode::Build, "Build it.".into()).unwrap();
        assert!(has_outbox(&store, SLUG, Mode::Build) && !has_outbox(&store, SLUG, Mode::Plan));
        let b = claim(&store, SLUG, Mode::Build).unwrap();
        assert_eq!(render_batch(&b, Path::new("/d")), "Build it.\n");
    }


    #[test]
    fn review_asks_the_review_session() {
        let (_t, store) = setup();
        let mut i = store.read_item(SLUG).unwrap().unwrap();
        i.payload = serde_json::json!({ "prs": [{ "number": 7, "role": "author" }, { "number": 8, "role": "reviewer" }] });
        store.write_item(&i).unwrap();
        assert_eq!(request_review(&store, SLUG, "7").unwrap(), Mode::Review, "yours too: the Review step's session");
        assert_eq!(request_review(&store, SLUG, "8").unwrap(), Mode::Review, "someone else's: the review session");
        assert_eq!(claim(&store, SLUG, Mode::Review).unwrap().event.unwrap().pr.as_deref(), Some("7"));
        let e = claim(&store, SLUG, Mode::Review).unwrap().event.unwrap();
        assert_eq!((e.kind.as_str(), e.pr.as_deref()), (crate::events::REVIEW_REQUESTED, Some("8")));
        let data: serde_json::Value = serde_json::from_slice(&std::fs::read(&e.path).unwrap()).unwrap();
        assert!(data["data"]["review"].as_str().unwrap().ends_with("prs/8/review.md"));
        assert!(request_review(&store, SLUG, "9").unwrap_err().contains("no pull request"));
        assert!(request_review(&store, SLUG, "../x").is_err());
        // What the steps show.
        std::fs::create_dir_all(doc_dir(&store, SLUG).join("prs/8")).unwrap();
        std::fs::write(doc_dir(&store, SLUG).join("prs/8/changes.diff"), "diff").unwrap();
        assert_eq!(pr_docs(&store, SLUG, "8").unwrap(), PrDocs { description: None, diff: Some("diff".into()), review: None });
    }

    const DIFF: &str = "diff --git a/src/a.rs b/src/a.rs\n--- a/src/a.rs\n+++ b/src/a.rs\n@@ -10,3 +10,3 @@\n fn main() {\n-    old();\n \n+let x = 1;\n";

    fn with_prs(store: &Store) {
        let mut i = store.read_item(SLUG).unwrap().unwrap();
        i.payload = serde_json::json!({ "prs": [{ "number": 7, "role": "author" }, { "number": 8, "role": "reviewer" }] });
        store.write_item(&i).unwrap();
        for pr in ["7", "8"] {
            let d = pr_dir(store, SLUG, pr).unwrap();
            std::fs::create_dir_all(&d).unwrap();
            std::fs::write(d.join(crate::sync::PR_DIFF), DIFF).unwrap();
        }
    }

    #[test]
    fn diff_lines_are_found_by_side_and_number() {
        let at = |side: &str, line| LineRef { path: "src/a.rs".into(), side: side.into(), line };
        assert_eq!(diff_line(DIFF, &at("new", 10)).as_deref(), Some("fn main() {"));
        assert_eq!(diff_line(DIFF, &at("old", 11)).as_deref(), Some("    old();"));
        assert_eq!(diff_line(DIFF, &at("new", 11)).as_deref(), Some(""));
        assert_eq!(diff_line(DIFF, &at("new", 12)).as_deref(), Some("let x = 1;"));
        assert_eq!(diff_line(DIFF, &at("new", 13)), None);
        assert_eq!(diff_line(DIFF, &LineRef { path: "b.rs".into(), ..at("new", 10) }), None);
    }

    #[test]
    fn a_diff_comment_takes_its_lines_text_from_the_diff() {
        let (_t, store) = setup();
        with_prs(&store);
        let t = add_comment(&store, SLUG, NewComment { quote: String::new(), ..on_line("8", "risky") }, Author::Claude).unwrap();
        assert_eq!(t.quote, "let x = 1;");
        let wrong = NewComment { line: Some(LineRef { path: "src/a.rs".into(), side: "new".into(), line: 10 }), ..on_line("8", "x") };
        assert!(add_comment(&store, SLUG, wrong, Author::Claude).unwrap_err().contains("is `fn main() {`"));
        let gone = NewComment { line: Some(LineRef { path: "src/a.rs".into(), side: "old".into(), line: 99 }), ..on_line("8", "x") };
        assert!(add_comment(&store, SLUG, gone, Author::Claude).unwrap_err().contains("no old line 99"));
    }

    fn on_line(pr: &str, body: &str) -> NewComment {
        NewComment {
            doc: crate::sync::PR_DIFF.into(),
            quote: "let x = 1;".into(),
            body: body.into(),
            pr: Some(pr.into()),
            line: Some(LineRef { path: "src/a.rs".into(), side: "new".into(), line: 12 }),
            ..Default::default()
        }
    }

    #[test]
    fn pull_request_threads_need_their_pr_and_go_to_its_session() {
        let (_t, store) = setup();
        with_prs(&store);
        // At any stage: an import is still at Read.
        let t = add_comment(&store, SLUG, on_line("8", "why?"), Author::You).unwrap();
        let answers = |t: &Thread, m| may_comment(&store, SLUG, m, &t.doc, t.pr.as_deref());
        assert!(answers(&t, Mode::Review));
        assert!(!answers(&t, Mode::Build), "someone else's: not the build session");
        let s = add_comment(&store, SLUG, NewComment { doc: REVIEW_DOC.into(), pr: Some("7".into()), ..comment(REVIEW_DOC, "risky?") }, Author::You).unwrap();
        assert!(answers(&s, Mode::Review), "yours: the Review step's session");
        assert!(answers(&s, Mode::Build), "and the build session, when you send it your comments");
        assert!(!answers(&s, Mode::Plan));
        assert!(add_comment(&store, SLUG, NewComment { pr: None, ..on_line("8", "x") }, Author::You).unwrap_err().contains("needs `pr`"));
        assert!(add_comment(&store, SLUG, NewComment { line: None, ..on_line("8", "x") }, Author::You).unwrap_err().contains("line"));
        assert!(add_comment(&store, SLUG, NewComment { pr: Some("../x".into()), ..on_line("8", "x") }, Author::You).is_err());
        assert!(add_comment(&store, SLUG, NewComment { pr: Some("8".into()), ..comment(PLAN, "x") }, Author::You).is_err());
        // Plain Submit leaves them for the Submit dialog.
        assert_eq!(submit(&store, SLUG).unwrap(), 0);
    }

    #[test]
    fn submitting_a_review_sends_one_event_with_its_threads() {
        let (_t, store) = setup();
        with_prs(&store);
        let t = add_comment(&store, SLUG, on_line("8", "why?"), Author::You).unwrap();
        add_comment(&store, SLUG, on_line("7", "other pr"), Author::You).unwrap();
        assert!(submit_review(&store, SLUG, "8", ReviewAction::SendToAgent, None).unwrap_err().contains("author"));
        assert!(submit_review(&store, SLUG, "7", ReviewAction::Approve, None).unwrap_err().contains("reviewers"));
        assert_eq!(submit_review(&store, SLUG, "8", ReviewAction::Comment, Some("Nice".into())).unwrap(), 1, "only #8's");
        let b = claim(&store, SLUG, Mode::Review).unwrap();
        let e = b.event.clone().unwrap();
        assert_eq!((e.kind.as_str(), e.pr.as_deref()), (crate::events::COMMENTS_SUBMITTED, Some("8")));
        assert_eq!(b.message_ids, vec![t.messages[0].id.clone()]);
        let ev: serde_json::Value = serde_json::from_slice(&std::fs::read(&e.path).unwrap()).unwrap();
        let d = &ev["data"];
        assert_eq!((d["action"].as_str(), d["posts"].as_bool(), d["body"].as_str()), (Some("comment"), Some(true), Some("Nice")));
        let th = &d["threads"][0];
        assert_eq!((th["path"].as_str(), th["side"].as_str(), th["line"].as_u64()), (Some("src/a.rs"), Some("RIGHT"), Some(12)));
        assert_eq!(th["messages"][0]["new"], true);
        // Submitted, then delivered with the event, then posted by the skill.
        let state = |store: &Store| read_comments(store, SLUG).threads[0].messages[0].state;
        assert_eq!(state(&store), MsgState::Submitted);
        settle_delivered(&store, SLUG).unwrap();
        assert_eq!(state(&store), MsgState::Delivered);
        let posted = mark_posted(&store, SLUG, &[t.id.clone()], "https://github.com/o/r/pull/8#pullrequestreview-1").unwrap();
        assert_eq!(posted[0].posted.as_deref(), Some("https://github.com/o/r/pull/8#pullrequestreview-1"));
        assert_eq!(state(&store), MsgState::Posted);
        // Nothing queued: approve still goes, a comment needs something to say.
        assert!(submit_review(&store, SLUG, "8", ReviewAction::Comment, None).unwrap_err().contains("nothing"));
        assert_eq!(submit_review(&store, SLUG, "8", ReviewAction::Approve, None).unwrap(), 0);
        // Two submits both wait; neither replaces the other.
        add_comment(&store, SLUG, on_line("8", "again"), Author::You).unwrap();
        submit_review(&store, SLUG, "8", ReviewAction::AskAgent, None).unwrap();
        assert_eq!(std::fs::read_dir(outbox_dir(&store, SLUG, Mode::Review)).unwrap().count(), 2);
        assert!(mark_posted(&store, SLUG, &["nope".into()], "u").is_err());
        // Yours, sent to Claude: the build session, which can change the code.
        add_comment(&store, SLUG, on_line("7", "fix it"), Author::You).unwrap();
        submit_review(&store, SLUG, "7", ReviewAction::SendToAgent, None).unwrap();
        assert_eq!(claim(&store, SLUG, Mode::Build).unwrap().event.unwrap().pr.as_deref(), Some("7"));
    }

    #[test]
    fn unsent_messages_are_discarded_all_at_once_per_pull_request_or_flow_docs() {
        let (_t, store) = setup();
        with_prs(&store);
        start_plan(&store, SLUG).unwrap();
        let sent = add_comment(&store, SLUG, on_line("8", "sent"), Author::You).unwrap();
        submit_review(&store, SLUG, "8", ReviewAction::AskAgent, None).unwrap();
        add_comment(&store, SLUG, on_line("8", "one"), Author::You).unwrap();
        reply(&store, SLUG, &sent.id, "and more", Author::You).unwrap();
        add_comment(&store, SLUG, on_line("8", "two"), Author::You).unwrap();
        add_comment(&store, SLUG, on_line("7", "other pr"), Author::You).unwrap();
        add_comment(&store, SLUG, comment(PLAN, "plan"), Author::You).unwrap();
        assert_eq!(discard_unsent(&store, SLUG, Some("8")).unwrap(), 3);
        let left = read_comments(&store, SLUG).threads;
        assert_eq!(left.len(), 3, "the sent thread stays, with its sent message; #7's and the plan's are untouched");
        assert_eq!(left.iter().find(|t| t.id == sent.id).unwrap().messages.len(), 1);
        assert_eq!(discard_unsent(&store, SLUG, None).unwrap(), 1);
        assert_eq!(discard_unsent(&store, SLUG, None).unwrap(), 0);
        assert_eq!(read_comments(&store, SLUG).threads.len(), 2);
    }

    #[test]
    fn item_done_goes_to_the_session_that_did_the_work_when_theres_a_skill() {
        let (_t, store) = setup();
        let skill = crate::events::skills_dir(&store, SLUG).join("on-item-done");
        assert_eq!(item_done(&store, SLUG).unwrap(), None, "never worked on: no session");
        with_prs(&store);
        assert_eq!(item_done(&store, SLUG).unwrap(), None, "no skill: nothing sent");
        std::fs::create_dir_all(&skill).unwrap();
        std::fs::write(skill.join("SKILL.md"), "---\nname: on-item-done\n---\nTidy up.\n").unwrap();
        let e = item_done(&store, SLUG).unwrap().unwrap();
        assert_eq!(e.kind, crate::events::ITEM_DONE);
        assert!(claim(&store, SLUG, Mode::Build).is_some(), "a PR of yours: the build session");
    }
}
