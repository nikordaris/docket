//! An item's work with its Claude session: the comment threads on the item doc and the plan, what
//! you've seen of each, and getting comments and the opening prompt to the session.
//!
//! The docs themselves (`doc.md`, `plan.md`, and their history) are `itemdoc.rs`. Docket's own state lives in
//! `items/<slug>/`, which the item's session can't edit:
//! - `flow.json`: whether the session was started, what of each doc you last saw, the brief as
//!   you last submitted it, the permission mode you approved the plan with, and for the review,
//!   the item doc as you accepted it and as it was when you last chose "No, keep building".
//! - `comments.json`: the threads. Only Docket writes it.
//! - `outbox/*.json`: submitted comments (and the opening prompt) waiting for the session.
//!   Whoever delivers a batch first claims it by renaming it into `delivered/`, so each is
//!   delivered once. Docket then marks its messages delivered.
//!
//! # The session
//!
//! Each item has one Claude session, running the agent its workspace assigns. It starts in Claude's plan
//! mode: it researches and writes the plan, and presents it with `ExitPlanMode`, which Docket's hook
//! turns into the item's Plan doc (`plan.md`, see `hooks.rs`) instead of Claude's dialog. You comment
//! on it, and approve it with one of Claude's own choices ([`Approval`]): the session then runs in
//! that permission mode ([`approve`], `app::submit_plan`) and builds the plan, keeping the item doc.
//! Until then [`Flow::mode`] is `None` and the session plans. Submitting the
//! brief (`brief.md`, see `itemdoc.rs`) starts the work ([`submit_brief`]): it opens the session
//! and queues the whole brief as its opening prompt. Submitting again sends a running session only
//! what changed since the last submit, as a diff. Opening a session that has gone (Open session, or
//! attaching) sends no opening prompt: it picks up from the docs, and gets whatever is still
//! waiting in the outbox. Ending the session keeps the item where it is (brief, plan, approval,
//! review). Start over (`session::start_over`) is the way back to the start: it forgets the
//! threads, the outbox and what you submitted ([`reset`]). [`start`] with its short [`OPENING`] is the same start without a brief.
//!
//! # Review
//!
//! Once Claude stops building, you review the item doc: [`accept`] accepts the work as the doc says
//! it is (it stays accepted while the doc stays that text), and [`keep_building`] sends your
//! comments and your edits to the doc (since Claude last wrote it, `itemdoc::your_edits`): the doc
//! is the state you want, so the session changes the code to match. Accept also tells the session,
//! which by default publishes the work (opens or updates its pull request).
//!
//! # Progress
//!
//! [`progress`] says where an item's work stands from its files alone (started, brief submitted,
//! plan presented, approved, item doc, accepted), without git, so the side panel can read it for
//! every item (`app::item_progress`). The frontend derives the attention status from it, the
//! sessions' states and where the item's code stands (`code.rs`, read separately because it needs git
//! and GitHub) (`src/lib/attention.ts`); [`attention`] and [`step`] are the same rules in Rust,
//! for the orchestrator's tools. The two must agree: their tests share cases.
//!
//! # Buttons send events
//!
//! What each button tells the session (Submit brief, approving the plan, "No, keep planning",
//! Accept, "No, keep building") is an event rendered from its workspace's skill for it, or Docket's
//! default, so a workspace can change what happens; see `events.rs`. Docket's own state changes (the mode, what you
//! accepted) happen here, in code, whatever the skill says.
//!
//! # Comments
//!
//! You comment on passages of the item doc or the plan (`plan.md`); each thread names its doc.
//! Comments queue until Submit, which writes one batch
//! to `outbox/`; see `delivery.rs` for how batches reach the session. Claude replies with
//! `reply_comment` and asks with `add_comment`; only you resolve a thread. Resolving a thread whose
//! last word is Claude's (Accept, or Accept pick on a question) is your answer, so it queues a prompt
//! telling the session; resolving after your own message tells it nothing.
//!
//! # Older layouts
//!
//! Items had a planning and a build session, with `plan.md` and `artifact.md`, stages, and a plan
//! that locked at Implement. `itemdoc::ensure` moves the docs into `doc.md` and calls [`migrate`],
//! which points their threads at it and moves batches left in `outbox/plan` and `outbox/build` into
//! `outbox/`. Threads made read-only when a plan locked stay read-only. An item that had a stage
//! past reading counts as started.
use crate::itemdoc::{BRIEF, DOC, PLAN};
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

pub const FLOW_FILE: &str = "flow.json";
pub const COMMENTS_FILE: &str = "comments.json";
pub const OUTBOX: &str = "outbox";
pub const DELIVERED: &str = "delivered";
/// Where each of the two old sessions had its outbox (`outbox/<name>/`).
const OLD_OUTBOXES: [&str; 2] = ["plan", "build"];

/// One lock for every item's flow and comments: changes are small and rare, and the watcher, the
/// UI and MCP calls can all race on the same files. Never call into `itemdoc` while holding it:
/// `itemdoc` calls [`migrate`] under its own lock.
static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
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
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flow {
    /// Start has queued the session's opening prompt.
    #[serde(default)]
    pub started: bool,
    #[serde(default)]
    pub docs: BTreeMap<String, DocState>,
    /// The brief as you last submitted it; what changed since goes to the session at the next submit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brief: Option<String>,
    /// The Claude permission mode you approved the plan with (`acceptEdits` or `default`); `None`
    /// while the session plans (Claude's `plan` mode).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    /// The item doc as you accepted it: the work is accepted while the doc stays this text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accepted: Option<String>,
    /// The item doc as it was when you last chose "No, keep building": your edits up to it were sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub review_sent: Option<String>,
    /// The stage items had before (`read`, `plan` or `build`); read once, never written.
    #[serde(default, skip_serializing)]
    stage: Option<String>,
}

impl Flow {
    /// Whether the work has begun. Ending the session doesn't undo that; Start over does. A brief
    /// you submitted or a plan you approved counts too, for items whose session was ended back when
    /// ending it went back to the start.
    pub(crate) fn started(&self) -> bool {
        self.started || self.brief.is_some() || self.mode.is_some() || self.stage.as_deref().is_some_and(|s| s != "read")
    }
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

fn doc_name() -> String {
    DOC.to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Thread {
    pub id: String,
    /// The item doc or the plan (`plan.md`). Threads of older items that named the plan or the
    /// Artifact were moved to the item doc by [`migrate`], before today's plan existed.
    #[serde(default = "doc_name")]
    pub doc: String,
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
    /// Left open on a plan when it locked, in older items: kept to read, closed to new messages.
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

/// A batch for the session: an opening prompt, or submitted messages with their threads.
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
}

/// What the UI shows for an item's doc and its threads.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowView {
    pub started: bool,
    /// The item doc's text, if it has one.
    pub doc: Option<String>,
    /// What of it you last saw.
    pub seen: Option<String>,
    /// Who wrote each line of it.
    pub authors: Vec<Author>,
    pub threads: Vec<Thread>,
    /// The brief's text, and the text you last submitted.
    pub brief: Option<String>,
    pub brief_submitted: Option<String>,
    /// The plan's text (`plan.md`), what of it you last saw, and who wrote each line.
    pub plan: Option<String>,
    pub plan_seen: Option<String>,
    pub plan_authors: Vec<Author>,
    /// The permission mode you approved the plan with; `None` while the session plans.
    pub mode: Option<String>,
    /// You accepted the work as the item doc is now.
    pub accepted: bool,
    /// You edited the item doc since Claude last wrote it, and haven't sent those edits.
    pub doc_edited: bool,
}

/// How you approve the plan: Claude's own choices when a plan is ready, in its words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Approval {
    /// "Yes, auto-accept edits": `acceptEdits`, keeping the session's context.
    AcceptEdits,
    /// "Yes, manually approve edits": `default`, keeping the context.
    ManualEdits,
    /// "Yes, clear context and auto-accept edits": `acceptEdits` in a new session that starts
    /// from the plan.
    ClearAcceptEdits,
}

impl Approval {
    /// The permission mode the session runs in after this approval.
    pub fn mode(self) -> &'static str {
        match self {
            Approval::AcceptEdits | Approval::ClearAcceptEdits => "acceptEdits",
            Approval::ManualEdits => "default",
        }
    }
    /// Whether the same session builds it (or a new one, from the plan alone).
    pub fn keeps_context(self) -> bool {
        self != Approval::ClearAcceptEdits
    }
}

/// Once you approve the plan, it and its threads are read-only (`itemdoc::check_writable`).
fn check_plan_open(store: &Store, slug: &str, doc: &str) -> Result<(), String> {
    if doc == PLAN && read(store, slug).mode.is_some() {
        return Err("you approved the plan, so it's read-only now: comment on the item doc on Review instead".into());
    }
    Ok(())
}

/// You approved the plan: the session runs in `a`'s mode from now on. Approving is once: the plan is
/// read-only after it, and only Start over goes back.
pub fn approve(store: &Store, slug: &str, a: Approval) -> Result<(), String> {
    if crate::itemdoc::read_file(store, slug, PLAN).is_none() {
        return Err("there's no plan to approve yet".into());
    }
    let _g = lock();
    let mut f = read(store, slug);
    if f.mode.is_some() {
        return Err("you already approved the plan".into());
    }
    f.mode = Some(a.mode().to_string());
    write_flow(store, slug, &f)
}

/// What the session is told after your approval: the `plan.approved` event (see `events.rs`).
/// When it's the same session (`same_session`), it's still in plan mode: calling ExitPlanMode again goes
/// through (`plan_hook.py` answers Claude's approval with your mode). Otherwise it's a new
/// session already in your mode.
pub fn approved_prompt(store: &Store, slug: &str, a: Approval, same_session: bool) -> Result<String, String> {
    let dir = doc_dir(store, slug);
    let edits = if a.mode() == "acceptEdits" { "auto-accepted" } else { "manually approved" };
    let data = serde_json::json!({
        "plan": dir.join(PLAN), "doc": dir.join(DOC), "mode": a.mode(), "edits": edits, "sameSession": same_session,
    });
    crate::events::prompt(store, slug, crate::events::PLAN_APPROVED, data)
}

/// "No, keep planning": send your queued comments, which say what to change, with the
/// `plan.changes_requested` event. Returns how many went; refuses when none is queued.
pub fn keep_planning(store: &Store, slug: &str) -> Result<usize, String> {
    check_plan_open(store, slug, PLAN)?;
    if !has_queued(store, slug) {
        return Err("comment on the plan first, to say what to change".into());
    }
    let data = serde_json::json!({ "plan": doc_dir(store, slug).join(PLAN) });
    let prompt = crate::events::prompt(store, slug, crate::events::PLAN_CHANGES_REQUESTED, data)?;
    submit_with(store, slug, Some(&prompt))
}

/// Whether you have comments or replies waiting for Submit.
fn has_queued(store: &Store, slug: &str) -> bool {
    let _g = lock();
    read_comments(store, slug).threads.iter().any(|t| t.messages.iter().any(|m| m.state == MsgState::Queued))
}

/// A new thread's first message.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewComment {
    #[serde(default = "doc_name")]
    pub doc: String,
    pub quote: String,
    #[serde(default)]
    pub heading: Option<String>,
    pub body: String,
    #[serde(default)]
    pub kind: Kind,
    #[serde(default)]
    pub pick: Option<String>,
}

impl Default for NewComment {
    fn default() -> Self {
        NewComment { doc: doc_name(), quote: String::new(), heading: None, body: String::new(), kind: Kind::default(), pick: None }
    }
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// The item's data folder, where the item doc lives: its folder in its docket, or Docket's own.
pub fn doc_dir(store: &Store, slug: &str) -> PathBuf {
    match store.read_item(slug).ok().flatten().and_then(|i| i.docket) {
        Some(b) if b.cwd.is_dir() => b.cwd,
        _ => store.item_dir(slug),
    }
}

pub fn outbox_dir(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join(OUTBOX)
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

fn check_doc(doc: &str) -> Result<(), String> {
    if doc == DOC || doc == PLAN {
        Ok(())
    } else {
        Err(format!("no doc `{doc}`: threads are on {DOC} or {PLAN}"))
    }
}

/// What to call one of the docs threads are on, to the user and to Claude.
pub fn doc_label(doc: &str) -> &'static str {
    if doc == PLAN {
        "the plan"
    } else {
        "the item doc"
    }
}

/// The doc, what you've seen of it, who wrote each line, and the threads. `doc` and `authors`
/// come from `itemdoc` (read them first: see [`LOCK`]); so do `plan` and `plan_authors`, which
/// the caller fills in.
pub fn view(store: &Store, slug: &str, doc: Option<String>, authors: Vec<crate::flow::Author>, brief: Option<String>) -> FlowView {
    let _g = lock();
    let f = read(store, slug);
    let doc_now = doc.clone();
    FlowView {
        started: f.started(),
        seen: f.docs.get(DOC).map(|d| d.seen.clone()),
        plan_seen: f.docs.get(PLAN).map(|d| d.seen.clone()),
        plan: None,
        plan_authors: vec![],
        doc,
        authors,
        threads: read_comments(store, slug).threads,
        brief,
        brief_submitted: f.brief,
        mode: f.mode,
        accepted: f.accepted.is_some() && f.accepted == doc_now,
        doc_edited: false,
    }
}

/// Where an item's work stands, by its docs alone: what the attention status needs for every
/// item in the list (`app::item_progress`, `src/lib/attention.ts`). Cheap: file reads, no git.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// The work has begun (see `Flow::started`).
    pub started: bool,
    /// You submitted a brief.
    pub brief_submitted: bool,
    /// Claude presented a plan (`plan.md`).
    pub plan: bool,
    /// There's an item doc (`doc.md`).
    pub doc: bool,
    /// You approved the plan.
    pub approved: bool,
    /// You accepted the work, and the item doc is still the text you accepted.
    pub accepted: bool,
}

pub fn progress(store: &Store, slug: &str) -> Progress {
    // Read the docs before taking the lock (see [`LOCK`]).
    let doc = crate::itemdoc::read(store, slug);
    let plan = crate::itemdoc::read_file(store, slug, PLAN).is_some();
    let _g = lock();
    let f = read(store, slug);
    Progress {
        started: f.started(),
        brief_submitted: f.brief.is_some(),
        plan,
        approved: f.mode.is_some(),
        accepted: f.accepted.is_some() && f.accepted == doc,
        doc: doc.is_some(),
    }
}

/// The step an item is at, from its docs: Review once you approved the plan (or for an item whose
/// session kept the item doc before there were plans), Plan once there's a plan, else Brief. The
/// twin of `stage` in `src/lib/flow.ts`: keep them in step.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Step {
    Brief,
    Plan,
    Review,
}

pub fn step(p: &Progress) -> Step {
    if p.approved || (!p.plan && p.doc) {
        Step::Review
    } else if p.plan {
        Step::Plan
    } else {
        Step::Brief
    }
}

/// An item's attention status: what it needs from you. The twin of `attention` in
/// `src/lib/attention.ts`, which says the rules; keep them in step.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Attention {
    Running,
    NeedsYou,
    Blocked,
    Verify,
    Done,
}

/// [`Attention`] from the item's status, its [`Progress`], the states of its sessions (every
/// session with its slug) and where its code stands (`code.rs`). `None` before the work starts.
pub fn attention(status: crate::store::Status, p: &Progress, sessions: &[crate::delivery::AgentState], code: Option<&crate::code::CodeState>) -> Option<Attention> {
    use crate::store::Status;
    if matches!(status, Status::Done | Status::Declined) {
        return Some(Attention::Done);
    }
    if !(p.started || p.brief_submitted || p.plan || p.doc) {
        return None;
    }
    if sessions.iter().any(|s| s.status == "blocked") {
        return Some(Attention::NeedsYou);
    }
    if sessions.iter().any(|s| s.status == "working") {
        return Some(Attention::Running);
    }
    if p.plan && !p.approved {
        return Some(Attention::NeedsYou);
    }
    if code.is_some_and(|c| !crate::code::reasons(c, p.accepted, false).is_empty()) {
        return Some(Attention::NeedsYou);
    }
    if p.accepted {
        return Some(Attention::Blocked);
    }
    let review_open = p.approved || (!p.plan && p.doc);
    Some(if review_open && p.doc { Attention::Verify } else { Attention::NeedsYou })
}

/// Whether your edits to the item doc (`now`) were already sent with "No, keep building".
pub fn review_sent(store: &Store, slug: &str, now: &str) -> bool {
    let _g = lock();
    read(store, slug).review_sent.as_deref() == Some(now)
}

/// "Accept": you accept the work as the item doc (`text`) says it is now, and the session gets the
/// `work.accepted` event, whose default skill publishes it: pushes, and opens the pull request or
/// updates the one already open, with the line that files it under the item (`Closes
/// <repo>#<issue>` for a GitHub issue). `prs` is what the session reported (`prs.rs`).
pub fn accept(store: &Store, slug: &str, text: &str) -> Result<(), String> {
    if read(store, slug).mode.is_none() {
        return Err("approve the plan first: there's nothing built to accept yet".into());
    }
    let item =store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let tags = item.effective_tags();
    let closes = match (tags.get("repo"), tags.get("issue")) {
        (Some(repo), Some(n)) => format!("Closes {repo}#{n}"),
        _ => String::new(),
    };
    let dir = doc_dir(store, slug);
    let data = serde_json::json!({
        "doc": dir.join(DOC),
        "plan": dir.join(PLAN),
        "closes": closes,
        "prs": crate::prs::as_data(store, slug),
    });
    let prompt = crate::events::prompt(store, slug, crate::events::WORK_ACCEPTED, data)?;
    let _g = lock();
    let mut f = read(store, slug);
    f.accepted = Some(text.to_string());
    write_flow(store, slug, &f)?;
    enqueue_prompt(store, slug, prompt)
}

/// "No, keep building": send your queued comments, and your edits to the item doc (`edits`: the doc
/// as Claude last wrote it, and now), in one batch led by the `work.changes_requested` event: the
/// doc is the state you want, so the session changes the code to match. Returns how many comments
/// went; refuses when there's neither a comment nor an edit to send.
pub fn keep_building(store: &Store, slug: &str, edits: Option<(String, String)>) -> Result<usize, String> {
    if edits.is_none() && !has_queued(store, slug) {
        return Err("comment on the doc or edit it first, to say what to change".into());
    }
    let diff = edits.as_ref().map(|(before, now)| {
        similar::TextDiff::from_lines(before.as_str(), now.as_str())
            .unified_diff()
            .context_radius(2)
            .header("item doc (as you wrote it)", "item doc (as the user wants it)")
            .to_string()
    });
    let data = serde_json::json!({ "doc": doc_dir(store, slug).join(DOC), "diff": diff });
    let prompt = crate::events::prompt(store, slug, crate::events::WORK_CHANGES_REQUESTED, data)?;
    let n = submit_with(store, slug, Some(&prompt))?;
    if n == 0 {
        enqueue_prompt(store, slug, prompt)?;
    }
    if let Some((_, now)) = edits {
        let _g = lock();
        let mut f = read(store, slug);
        f.review_sent = Some(now);
        write_flow(store, slug, &f)?;
    }
    Ok(n)
}

/// Start: queue the session's opening prompt, the first time only. Returns whether it queued it.
pub fn start(store: &Store, slug: &str) -> Result<bool, String> {
    let _g = lock();
    let mut f = read(store, slug);
    if f.started() {
        return Ok(false);
    }
    f.started = true;
    write_flow(store, slug, &f)?;
    enqueue_prompt(store, slug, opening_prompt(store, slug))?;
    Ok(true)
}

/// What Start sends the session. What to do is in its instructions and session context; this only
/// starts it.
pub const OPENING: &str = "The user started work on this item. Read the item and the item doc, and plan the work.";

pub fn opening_prompt(_store: &Store, _slug: &str) -> String {
    OPENING.to_string()
}

/// Submit the brief (`text`, as saved in `brief.md`) to the item's session. A session that hasn't
/// started, or never had a brief, gets the whole brief as its opening prompt and starts work; a
/// running one gets what changed since the last submit. Returns whether anything was queued: a
/// running session that already has this text gets nothing.
pub fn submit_brief(store: &Store, slug: &str, text: &str) -> Result<bool, String> {
    let _g = lock();
    let mut f = read(store, slug);
    let diff = match (&f.brief, f.started()) {
        (Some(old), true) if old == text => return Ok(false),
        (Some(old), true) => {
            Some(similar::TextDiff::from_lines(old.as_str(), text).unified_diff().context_radius(2).header("brief (before)", "brief (now)").to_string())
        }
        _ => None,
    };
    let data = serde_json::json!({ "brief": doc_dir(store, slug).join(BRIEF), "diff": diff });
    let prompt = crate::events::prompt(store, slug, crate::events::BRIEF_SUBMITTED, data)?;
    f.started = true;
    f.brief = Some(text.to_string());
    write_flow(store, slug, &f)?;
    enqueue_prompt(store, slug, prompt)?;
    Ok(true)
}

/// The item starts over (`session::start_over`): its threads, what you saw of the doc, and every
/// batch, delivered or not, are gone. Start shows again.
pub fn reset(store: &Store, slug: &str) -> Result<(), String> {
    let _g = lock();
    let dir = store.item_dir(slug);
    for f in [FLOW_FILE, COMMENTS_FILE] {
        match std::fs::remove_file(dir.join(f)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    for d in [OUTBOX, DELIVERED] {
        match std::fs::remove_dir_all(dir.join(d)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

/// You looked at the doc: nothing in it is new any more. `text` is what you saw.
pub fn mark_seen(store: &Store, slug: &str, text: &str) -> Result<(), String> {
    mark_seen_doc(store, slug, DOC, text)
}

/// [`mark_seen`] for the item doc or the plan.
pub fn mark_seen_doc(store: &Store, slug: &str, doc: &str, text: &str) -> Result<(), String> {
    check_doc(doc)?;
    let _g = lock();
    let mut f = read(store, slug);
    let d = f.docs.entry(doc.into()).or_default();
    if d.seen == text {
        return Ok(());
    }
    d.seen = text.to_string();
    write_flow(store, slug, &f)
}

/// An older item's plan and Artifact became `doc.md` (whose text is `text`): point their threads
/// at it, move waiting batches into the one outbox, and take what you'd seen as seen.
pub fn migrate(store: &Store, slug: &str, text: &str) -> Result<(), String> {
    let _g = lock();
    let mut c = read_comments(store, slug);
    if c.threads.iter().any(|t| t.doc != DOC) {
        for t in c.threads.iter_mut() {
            t.doc = DOC.into();
        }
        write_comments(store, slug, &c)?;
    }
    let out = outbox_dir(store, slug);
    for old in OLD_OUTBOXES {
        let dir = out.join(old);
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let _ = std::fs::rename(e.path(), out.join(e.file_name()));
        }
        let _ = std::fs::remove_dir(&dir);
    }
    let mut f = read(store, slug);
    f.started = f.started();
    f.docs.retain(|k, _| k == DOC);
    f.docs.entry(DOC.into()).or_default().seen = text.to_string();
    write_flow(store, slug, &f)
}

/// Start a thread on the item doc. Yours queue until Submit; Claude's are delivered as written.
pub fn add_comment(store: &Store, slug: &str, c: NewComment, author: Author) -> Result<Thread, String> {
    check_doc(&c.doc)?;
    if c.quote.trim().is_empty() || c.body.trim().is_empty() {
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
    if !doc_dir(store, slug).join(&c.doc).exists() {
        return Err(format!("there's no {} yet", doc_label(&c.doc).trim_start_matches("the ")));
    }
    check_plan_open(store, slug, &c.doc)?;
    let _g = lock();
    let mut all = read_comments(store, slug);
    let thread = Thread {
        id: all.id("t"),
        doc: c.doc,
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
        return Err(format!("thread `{thread}` is read-only: it was on the plan when it locked"));
    }
    if t.doc == PLAN && read(store, slug).mode.is_some() {
        return Err(format!("thread `{thread}` is read-only: it's on the plan, which you approved"));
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
pub fn resolve(store: &Store, slug: &str, thread: &str) -> Result<Thread, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let t = all.thread_mut(thread)?;
    if t.readonly {
        return Err(format!("thread `{thread}` is read-only: it was on the plan when it locked"));
    }
    if t.doc == PLAN && read(store, slug).mode.is_some() {
        return Err(format!("thread `{thread}` is read-only: it's on the plan, which you approved"));
    }
    let accepted = !t.resolved && t.messages.last().is_some_and(|m| m.author == Author::Claude);
    t.resolved = true;
    let t = t.clone();
    write_comments(store, slug, &all)?;
    if accepted {
        enqueue_prompt(store, slug, accepted_prompt(&t))?;
    }
    Ok(t)
}

/// What the session is told when you accept its pick or its answer on a thread.
fn accepted_prompt(t: &Thread) -> String {
    let what = match (&t.kind, &t.pick) {
        (Kind::Question, Some(p)) => format!("accepted your pick on your question (thread {}) on {}: {p}", t.id, doc_label(&t.doc)),
        _ => format!("accepted your answer on thread {} on {} and resolved it", t.id, doc_label(&t.doc)),
    };
    format!(
        "The user {what}\nGo with it: make the change in the doc it's on if you haven't yet, tell any agent whose work it \
         affects, and carry on with the work that waited on it."
    )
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

/// Submit every queued message as one batch for the session. Returns how many went out.
pub fn submit(store: &Store, slug: &str) -> Result<usize, String> {
    submit_with(store, slug, None)
}

/// Submit every queued comment and reply in one batch that leads with `prompt`. Sends nothing, and
/// returns 0, when nothing is queued.
pub fn submit_with(store: &Store, slug: &str, prompt: Option<&str>) -> Result<usize, String> {
    let _g = lock();
    let mut all = read_comments(store, slug);
    let mut b = Batch::default();
    for t in all.threads.iter_mut() {
        let ids: Vec<String> = t.messages.iter().filter(|m| m.state == MsgState::Queued).map(|m| m.id.clone()).collect();
        if ids.is_empty() {
            continue;
        }
        for m in t.messages.iter_mut().filter(|m| m.state == MsgState::Queued) {
            m.state = MsgState::Submitted;
        }
        b.threads.push(t.clone());
        b.message_ids.extend(ids);
    }
    let n = b.message_ids.len();
    if n == 0 {
        return Ok(0);
    }
    b.id = format!("{}-{}", now(), all.id("b"));
    b.prompt = prompt.map(str::to_string);
    enqueue(store, slug, &b)?;
    write_comments(store, slug, &all)?;
    Ok(n)
}

/// Put a batch in the item's outbox.
pub fn enqueue(store: &Store, slug: &str, b: &Batch) -> Result<(), String> {
    let dir = outbox_dir(store, slug);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_json(&dir.join(format!("{}.json", b.id)), b).map_err(|e| e.to_string())
}

/// Queue an opening prompt for the session.
pub fn enqueue_prompt(store: &Store, slug: &str, prompt: String) -> Result<(), String> {
    let b = Batch { id: format!("{}-p", now()), prompt: Some(prompt), ..Default::default() };
    enqueue(store, slug, &b)
}

/// Claim the oldest batch in the item's outbox: move it to `delivered/` and return it. `None` if
/// it's empty or someone else claimed it first. The hook scripts do the same in Python.
pub fn claim(store: &Store, slug: &str) -> Option<Batch> {
    let dir = outbox_dir(store, slug);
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

/// Whether the session has anything waiting.
pub fn has_outbox(store: &Store, slug: &str) -> bool {
    std::fs::read_dir(outbox_dir(store, slug))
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
    if let Some(p) = &b.prompt {
        out.push_str(p);
        out.push('\n');
    }
    if !b.threads.is_empty() {
        out.push_str(
            "The user submitted comments on the item doc or the plan. Reply to each thread with the docket `reply_comment` \
             tool (thread id below). Change the doc it's on (with edit_doc or write_doc; `doc: \"plan\"` for the plan) or the \
             code only if you agree, or the user asks.\n",
        );
    }
    for t in &b.threads {
        out.push_str(&format!("\nThread {} on {} ({})", t.id, doc_label(&t.doc), dir.join(&t.doc).display()));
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

/// The text without `<!-- … -->` comments (notes for whoever edits the prompt, not for Claude).
pub(crate) fn strip_comments(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(i) = rest.find("<!--") {
        out.push_str(&rest[..i]);
        match rest[i..].find("-->") {
            Some(j) => rest = &rest[i + j + 3..],
            None => return out, // unclosed: drop the rest, as Markdown would hide it
        }
    }
    out.push_str(rest);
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
        std::fs::write(doc_dir(&store, SLUG).join(DOC), "# Plan\n\n## Approach\n\nUse middleware.\n").unwrap();
        (t, store)
    }

    fn comment(body: &str) -> NewComment {
        NewComment { quote: "Use middleware".into(), heading: Some("Approach".into()), body: body.into(), ..Default::default() }
    }

    #[test]
    fn the_approved_plan_and_its_threads_are_read_only() {
        let (_t, store) = setup();
        std::fs::write(doc_dir(&store, SLUG).join(PLAN), "# Plan\n\n## Approach\n\nUse middleware.\n").unwrap();
        let t = add_comment(&store, SLUG, NewComment { doc: PLAN.into(), ..comment("why?") }, Author::You).unwrap();
        approve(&store, SLUG, Approval::AcceptEdits).unwrap();
        assert!(approve(&store, SLUG, Approval::ManualEdits).unwrap_err().contains("already"), "approving is once");
        assert!(add_comment(&store, SLUG, NewComment { doc: PLAN.into(), ..comment("x") }, Author::You).unwrap_err().contains("read-only"));
        assert!(reply(&store, SLUG, &t.id, "more", Author::You).unwrap_err().contains("read-only"));
        assert!(keep_planning(&store, SLUG).unwrap_err().contains("read-only"));
        add_comment(&store, SLUG, comment("the item doc is open"), Author::You).unwrap();
    }

    #[test]
    fn approving_needs_a_plan_and_accepting_needs_an_approved_one() {
        let (_t, store) = setup();
        assert!(approve(&store, SLUG, Approval::AcceptEdits).unwrap_err().contains("no plan"));
        assert!(accept(&store, SLUG, "# Plan\n").unwrap_err().contains("approve the plan first"));
        assert_eq!(read(&store, SLUG), Flow::default(), "refusing changes nothing");
        assert!(!has_outbox(&store, SLUG));
        std::fs::write(doc_dir(&store, SLUG).join(PLAN), "# Plan\n").unwrap();
        approve(&store, SLUG, Approval::AcceptEdits).unwrap();
        accept(&store, SLUG, "# Plan\n").unwrap();
    }

    /// The same cases as `src/lib/attention.test.ts`.
    #[test]
    fn attention_and_step_match_the_side_panel() {
        use crate::delivery::AgentState;
        use crate::store::Status::*;
        let none = Progress::default();
        let briefed = Progress { started: true, brief_submitted: true, ..none.clone() };
        let planned = Progress { plan: true, ..briefed.clone() };
        let built = Progress { approved: true, doc: true, ..planned.clone() };
        let accepted = Progress { accepted: true, ..built.clone() };
        let st = |status: &str| AgentState { agent: "dk-a".into(), slug: Some("a".into()), status: status.into(), ..Default::default() };
        let a = |s, p: &Progress, ss: &[AgentState]| attention(s, p, ss, None);
        assert_eq!(a(Triage, &none, &[]), None);
        assert_eq!(a(Done, &built, &[st("blocked")]), Some(Attention::Done));
        assert_eq!(a(Declined, &none, &[]), Some(Attention::Done));
        assert_eq!(a(InProgress, &accepted, &[st("blocked")]), Some(Attention::NeedsYou));
        assert_eq!(a(InProgress, &built, &[st("working"), st("blocked")]), Some(Attention::NeedsYou));
        for p in [&briefed, &planned, &accepted] {
            assert_eq!(a(InProgress, p, &[st("working")]), Some(Attention::Running));
        }
        assert_eq!(a(InProgress, &planned, &[st("idle")]), Some(Attention::NeedsYou));
        assert_eq!(a(InProgress, &built, &[st("idle")]), Some(Attention::Verify));
        assert_eq!(a(InProgress, &Progress { doc: true, ..briefed.clone() }, &[]), Some(Attention::Verify));
        assert_eq!(a(InProgress, &accepted, &[st("idle")]), Some(Attention::Blocked));
        assert_eq!(a(InProgress, &accepted, &[]), Some(Attention::Blocked));
        assert_eq!(a(InProgress, &briefed, &[]), Some(Attention::NeedsYou));
        assert_eq!(a(InProgress, &Progress { approved: true, ..planned.clone() }, &[st("idle")]), Some(Attention::NeedsYou));

        // Code that needs you (`code::reasons`), after a waiting dialog, a running session and the plan.
        use crate::code::{Ci, CodeState, Pr};
        let failing = CodeState { prs: vec![Pr { number: 4, state: "open".into(), ci: Ci { state: "failing".into(), failing: vec![] }, ..Default::default() }], ..Default::default() };
        let quiet = CodeState { prs: vec![Pr { number: 4, state: "open".into(), ci: Ci { state: "pending".into(), failing: vec![] }, ..Default::default() }], ..Default::default() };
        let c = |s, p: &Progress, ss: &[AgentState], code: &CodeState| attention(s, p, ss, Some(code));
        assert_eq!(c(InProgress, &accepted, &[], &failing), Some(Attention::NeedsYou));
        assert_eq!(c(InProgress, &built, &[st("idle")], &failing), Some(Attention::NeedsYou));
        assert_eq!(c(InProgress, &accepted, &[st("working")], &failing), Some(Attention::Running));
        assert_eq!(c(InProgress, &accepted, &[], &quiet), Some(Attention::Blocked));
        assert_eq!(c(InProgress, &built, &[], &quiet), Some(Attention::Verify));
        assert_eq!(c(Done, &accepted, &[], &failing), Some(Attention::Done));
        assert_eq!(c(Triage, &none, &[], &failing), None);

        assert_eq!(step(&none), Step::Brief);
        assert_eq!(step(&briefed), Step::Brief);
        assert_eq!(step(&planned), Step::Plan);
        assert_eq!(step(&built), Step::Review);
        assert_eq!(step(&Progress { doc: true, ..none.clone() }), Step::Review, "an older item's doc");
    }

    #[test]
    fn progress_follows_the_docs() {
        let (_t, store) = setup();
        std::fs::remove_file(doc_dir(&store, SLUG).join(DOC)).unwrap();
        assert_eq!(progress(&store, SLUG), Progress::default(), "a fresh item");
        submit_brief(&store, SLUG, "# Login\n").unwrap();
        let p = progress(&store, SLUG);
        assert!(p.started && p.brief_submitted && !p.plan && !p.doc);
        std::fs::write(doc_dir(&store, SLUG).join(PLAN), "# Plan\n").unwrap();
        assert!(progress(&store, SLUG).plan && !progress(&store, SLUG).approved);
        approve(&store, SLUG, Approval::AcceptEdits).unwrap();
        std::fs::write(doc_dir(&store, SLUG).join(DOC), "# Built\n").unwrap();
        let p = progress(&store, SLUG);
        assert!(p.approved && p.doc && !p.accepted);
        accept(&store, SLUG, "# Built\n").unwrap();
        assert!(progress(&store, SLUG).accepted);
        std::fs::write(doc_dir(&store, SLUG).join(DOC), "# Built, then changed\n").unwrap();
        assert!(!progress(&store, SLUG).accepted, "an edited doc isn't the work you accepted");
    }

    #[test]
    fn start_queues_the_opening_prompt_once() {
        let (_t, store) = setup();
        assert!(!read(&store, SLUG).started());
        assert!(start(&store, SLUG).unwrap());
        assert!(!start(&store, SLUG).unwrap());
        let p = claim(&store, SLUG).unwrap().prompt.unwrap();
        assert_eq!(p, OPENING);
        assert!(claim(&store, SLUG).is_none(), "once");
    }

    #[test]
    fn submitting_the_brief_starts_the_session_then_sends_what_changed() {
        let (_t, store) = setup();
        assert!(submit_brief(&store, SLUG, "# Login\n\nKeep sessions.\n").unwrap());
        assert!(read(&store, SLUG).started(), "the session starts");
        let p = claim(&store, SLUG).unwrap().prompt.unwrap();
        assert!(p.starts_with("Docket event `brief.submitted`") && p.contains("submitted the brief"), "{p}");
        assert!(p.contains("\"diff\": null") && p.contains(BRIEF), "the whole brief, by its file: {p}");
        assert!(!submit_brief(&store, SLUG, "# Login\n\nKeep sessions.\n").unwrap(), "no change, nothing sent");
        assert!(claim(&store, SLUG).is_none());

        assert!(submit_brief(&store, SLUG, "# Login\n\nKeep sessions for a week.\n").unwrap());
        let p = claim(&store, SLUG).unwrap().prompt.unwrap();
        assert!(p.contains("changed the brief"), "{p}");
        assert!(p.contains("-Keep sessions.\\n+Keep sessions for a week.\\n"), "{p}");
        let v = view(&store, SLUG, None, vec![], Some("x".into()));
        assert_eq!((v.brief.as_deref(), v.brief_submitted.as_deref()), (Some("x"), Some("# Login\n\nKeep sessions for a week.\n")));
    }

    #[test]
    fn a_session_started_before_briefs_gets_the_whole_brief() {
        let (_t, store) = setup();
        start(&store, SLUG).unwrap();
        claim(&store, SLUG);
        assert!(submit_brief(&store, SLUG, "# Login\n").unwrap());
        assert!(claim(&store, SLUG).unwrap().prompt.unwrap().contains("\"diff\": null"));
    }

    #[test]
    fn seen_follows_what_you_looked_at() {
        let (_t, store) = setup();
        assert_eq!(view(&store, SLUG, None, vec![], None).seen, None);
        mark_seen(&store, SLUG, "v1").unwrap();
        assert_eq!(view(&store, SLUG, None, vec![], None).seen.as_deref(), Some("v1"));
    }

    #[test]
    fn threads_queue_until_submit_and_go_to_the_session() {
        let (_t, store) = setup();
        assert!(add_comment(&store, SLUG, NewComment { doc: "artifact.md".into(), ..comment("x") }, Author::You).unwrap_err().contains("no doc"));
        assert!(add_comment(&store, SLUG, NewComment { doc: PLAN.into(), ..comment("x") }, Author::You).unwrap_err().contains("no plan yet"));
        let t = add_comment(&store, SLUG, comment("use middleware instead"), Author::You).unwrap();
        assert_eq!((t.doc.as_str(), t.messages[0].state), (DOC, MsgState::Queued));
        reply(&store, SLUG, &t.id, "and log it", Author::You).unwrap();
        assert!(!has_outbox(&store, SLUG), "nothing sent before Submit");

        assert_eq!(submit(&store, SLUG).unwrap(), 2);
        assert_eq!(submit(&store, SLUG).unwrap(), 0, "nothing new to submit");
        assert!(has_outbox(&store, SLUG));
        let all = read_comments(&store, SLUG);
        assert!(all.threads[0].messages.iter().all(|m| m.state == MsgState::Submitted));

        // Claimed once, then settled as delivered.
        let b = claim(&store, SLUG).unwrap();
        assert_eq!(b.message_ids.len(), 2);
        assert!(claim(&store, SLUG).is_none());
        let text = render_batch(&b, &doc_dir(&store, SLUG));
        assert!(text.contains(&format!("Thread {} on the item doc", t.id)) && text.contains("reply_comment"), "{text}");
        assert!(text.contains("> Use middleware") && text.contains("User [new]: use middleware instead"), "{text}");
        assert!(settle_delivered(&store, SLUG).unwrap());
        let all = read_comments(&store, SLUG);
        assert!(all.threads[0].messages.iter().all(|m| m.state == MsgState::Delivered));
        assert!(!settle_delivered(&store, SLUG).unwrap());
    }

    #[test]
    fn keep_planning_sends_your_queued_comments_with_word_to_revise_the_plan() {
        let (_t, store) = setup();
        assert!(keep_planning(&store, SLUG).unwrap_err().contains("comment on the plan"));
        assert!(!has_outbox(&store, SLUG), "no comments, nothing sent");
        let t = add_comment(&store, SLUG, comment("split it in two"), Author::You).unwrap();
        assert_eq!(keep_planning(&store, SLUG).unwrap(), 1);
        let b = claim(&store, SLUG).unwrap();
        let text = render_batch(&b, &doc_dir(&store, SLUG));
        assert!(text.starts_with("Docket event `plan.changes_requested`") && text.contains("ExitPlanMode"), "{text}");
        assert!(text.contains(&format!("Thread {}", t.id)) && text.contains("User [new]: split it in two"), "{text}");
    }

    #[test]
    fn keep_building_sends_your_comments_and_edits_with_word_to_match_the_doc() {
        let (_t, store) = setup();
        assert!(keep_building(&store, SLUG, None).unwrap_err().contains("comment on the doc or edit it"));
        assert!(!has_outbox(&store, SLUG));
        // Edits alone go as a prompt with their diff, once.
        let edits = ("A queue.\n".to_string(), "A queue, with retries.\n".to_string());
        assert_eq!(keep_building(&store, SLUG, Some(edits)).unwrap(), 0);
        let b = claim(&store, SLUG).unwrap();
        let text = render_batch(&b, &doc_dir(&store, SLUG));
        assert!(text.starts_with("Docket event `work.changes_requested`") && text.contains("+A queue, with retries."), "{text}");
        assert!(review_sent(&store, SLUG, "A queue, with retries.\n"));
        // Comments go in the same batch as the prompt.
        let t = add_comment(&store, SLUG, comment("retry three times"), Author::You).unwrap();
        assert_eq!(keep_building(&store, SLUG, None).unwrap(), 1);
        let text = render_batch(&claim(&store, SLUG).unwrap(), &doc_dir(&store, SLUG));
        assert!(text.starts_with("Docket event `work.changes_requested`") && text.contains(&format!("Thread {}", t.id)), "{text}");
    }

    #[test]
    fn the_work_is_accepted_while_the_doc_stays_as_you_accepted_it() {
        let (_t, store) = setup();
        let mut i = store.read_item(SLUG).unwrap().unwrap();
        i.tags.insert("repo".into(), "acme/api".into());
        i.tags.insert("issue".into(), "12".into());
        store.write_item(&i).unwrap();
        std::fs::write(doc_dir(&store, SLUG).join(PLAN), "# Plan\n").unwrap();
        approve(&store, SLUG, Approval::AcceptEdits).unwrap();
        accept(&store, SLUG, "# Built\n").unwrap();
        // The session is told, to publish it with the line that files the PR under the issue.
        let p = claim(&store, SLUG).unwrap().prompt.unwrap();
        assert!(p.starts_with("Docket event `work.accepted`") && p.contains("gh pr create"), "{p}");
        assert!(p.contains("\"closes\": \"Closes acme/api#12\""), "{p}");
        assert!(view(&store, SLUG, Some("# Built\n".into()), vec![], None).accepted);
        assert!(!view(&store, SLUG, Some("# Built\n\nMore.\n".into()), vec![], None).accepted, "it changed since");
    }

    #[test]
    fn there_is_nothing_to_comment_on_without_a_doc() {
        let (_t, store) = setup();
        std::fs::remove_file(doc_dir(&store, SLUG).join(DOC)).unwrap();
        assert!(add_comment(&store, SLUG, comment("x"), Author::You).unwrap_err().contains("no item doc"));
    }

    #[test]
    fn claude_replies_and_asks_but_only_you_resolve() {
        let (_t, store) = setup();
        let q = NewComment { kind: Kind::Question, ..comment("Which redirect?") };
        assert!(add_comment(&store, SLUG, q.clone(), Author::Claude).unwrap_err().contains("pick"));
        assert!(add_comment(&store, SLUG, q.clone(), Author::You).unwrap_err().contains("only Claude"));
        let q = add_comment(&store, SLUG, NewComment { pick: Some("302, it's temporary".into()), ..q }, Author::Claude).unwrap();
        assert_eq!((q.kind, q.messages[0].state), (Kind::Question, MsgState::Delivered));
        reply(&store, SLUG, &q.id, "301", Author::You).unwrap();
        reply(&store, SLUG, &q.id, "ok, 301", Author::Claude).unwrap();
        let t = resolve(&store, SLUG, &q.id).unwrap();
        assert!(t.resolved);
        let told = render_batch(&claim(&store, SLUG).unwrap(), Path::new("/d"));
        assert!(told.contains("accepted your pick") && told.contains("302, it's temporary") && told.contains("Go with it"), "{told}");
        resolve(&store, SLUG, &q.id).unwrap();
        assert!(!has_outbox(&store, SLUG), "resolving again says nothing new");
        assert!(reply(&store, SLUG, &q.id, "more", Author::Claude).unwrap_err().contains("resolved"));
        assert!(!reply(&store, SLUG, &q.id, "reopen", Author::You).unwrap().resolved);
    }

    #[test]
    fn resolving_after_your_own_word_tells_the_session_nothing() {
        let (_t, store) = setup();
        let t = add_comment(&store, SLUG, comment("Typo here"), Author::You).unwrap();
        resolve(&store, SLUG, &t.id).unwrap();
        assert!(!has_outbox(&store, SLUG));
        let t = add_comment(&store, SLUG, comment("Why 3?"), Author::You).unwrap();
        reply(&store, SLUG, &t.id, "It's the retry limit; I'll note that.", Author::Claude).unwrap();
        resolve(&store, SLUG, &t.id).unwrap();
        assert!(render_batch(&claim(&store, SLUG).unwrap(), Path::new("/d")).contains("accepted your answer"));
    }

    #[test]
    fn unsent_messages_can_be_discarded() {
        let (_t, store) = setup();
        let t = add_comment(&store, SLUG, comment("oops"), Author::You).unwrap();
        discard(&store, SLUG, &t.messages[0].id).unwrap();
        assert!(read_comments(&store, SLUG).threads.is_empty());
        let t = add_comment(&store, SLUG, comment("keep"), Author::You).unwrap();
        submit(&store, SLUG).unwrap();
        assert!(discard(&store, SLUG, &t.messages[0].id).unwrap_err().contains("already submitted"));
    }

    #[test]
    fn prompts_wait_in_the_outbox() {
        let (_t, store) = setup();
        enqueue_prompt(&store, SLUG, "Build it.".into()).unwrap();
        assert!(has_outbox(&store, SLUG));
        let b = claim(&store, SLUG).unwrap();
        assert_eq!(render_batch(&b, Path::new("/d")), "Build it.\n");
    }

    #[test]
    fn an_older_items_threads_outbox_and_stage_carry_over() {
        let (_t, store) = setup();
        let item = store.item_dir(SLUG);
        std::fs::write(item.join(FLOW_FILE), r#"{"stage":"build","planLockedAt":5,"docs":{"plan.md":{"seen":"x","authors":["you"]}}}"#).unwrap();
        std::fs::write(
            item.join(COMMENTS_FILE),
            r#"{"next":2,"threads":[{"id":"t1","doc":"plan.md","quote":"q","by":"you","readonly":true,"messages":[{"id":"m2","author":"you","body":"b","at":1,"state":"delivered"}]}]}"#,
        )
        .unwrap();
        std::fs::create_dir_all(item.join("outbox/build")).unwrap();
        std::fs::write(item.join("outbox/build/1-b1.json"), r#"{"id":"1-b1","prompt":"hi"}"#).unwrap();
        migrate(&store, SLUG, "the doc").unwrap();
        let f = read(&store, SLUG);
        assert!(f.started && f.docs.keys().eq([DOC]));
        assert_eq!(f.docs[DOC].seen, "the doc");
        let c = read_comments(&store, SLUG);
        assert_eq!((c.threads[0].doc.as_str(), c.threads[0].readonly), (DOC, true));
        assert!(add_comment(&store, SLUG, comment("x"), Author::You).is_ok());
        assert!(reply(&store, SLUG, "t1", "x", Author::You).unwrap_err().contains("read-only"));
        assert_eq!(claim(&store, SLUG).unwrap().prompt.as_deref(), Some("hi"));
        assert!(!item.join("outbox/build").exists());
    }

    #[test]
    fn the_opening_prompt_only_starts_the_agent() {
        let (_t, store) = setup();
        crate::agent::ensure_defaults(&store).unwrap();
        assert_eq!(opening_prompt(&store, SLUG), OPENING);
    }
}
