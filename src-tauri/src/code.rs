//! Where an item's code stands: its branch and its pull requests, watched in the background.
//!
//! For each open item in a git workspace, [`Watcher`] reads the item's branch from the user's repo
//! (pushed or not, ahead of or behind its upstream, how far behind the base branch, uncommitted
//! changes while there's a worktree) and its pull requests through `gh` (state, review decision,
//! mergeability, CI, new review comments). The result is `items/<slug>/code.json` ([`CodeState`]),
//! which the item's Code strip shows and which feeds its attention status ([`reasons`]).
//!
//! # What is watched
//!
//! An item in a docket, not done or declined, whose workspace folder is a git repo, and which has a
//! worktree, a branch recorded earlier, a `pr` tag, or pull requests its session reported
//! (`prs.rs`). The branch is read from the worktree while there is one, and recorded: ending a session takes the worktree back, but the branch stays in the
//! user's repo and is still watched. Pull requests are the ones whose head is that branch, the
//! item's own `pr` tag (an item that came from a pull request), and the ones its session reported,
//! in any repo.
//!
//! On each read of an open pull request, its comments go to `prs::take_new`, and the new ones to
//! the session as the `pr.comments` event (see `prs.rs`).
//!
//! # Rules
//!
//! - **Read-only.** Every command goes through [`run`], which refuses anything outside [`allowed`]:
//!   git reads and `fetch` (which never prunes), and `gh pr list`, `gh pr view`, `gh api user` and
//!   the GET of a pull request's inline comments. Docket never pushes, rebases, merges or comments
//!   here; the session's replies are posted by `prs.rs`.
//! - **git runs in the user's repo, never in a worktree** (see `worktree.rs`): the session can
//!   rewrite its worktree's `.git` file. Uncommitted changes are read with the worktree's admin
//!   folder in the user's repo named explicitly, and `core.fsmonitor` off, so no program from a
//!   config runs.
//! - **`code.json` is written only when what it says changes**, since every write under `items/`
//!   makes the UI reload. When each item was last read stays in memory.
//! - **Bounded.** One thread, one item at a time, each on its own schedule ([`Tier`]): often while
//!   its session is open or it changed in the last day, rarely once it's quiet, never once it's done.
//!   A fetch runs at most every [`FETCH_EVERY`] per repo. A logged-out `gh` is one app-wide
//!   [`problem`] and pauses GitHub reads for [`AUTH_PAUSE`]; a rate limit pauses them from
//!   [`RATE_PAUSE`], doubling up to an hour. Local git reads go on either way, and the items keep
//!   their last pull request state, marked stale.
//! - Item status stays the user's: a merged pull request only suggests setting the item done.
//!
//! # Attention
//!
//! [`reasons`] is what needs the user (CI failed, conflicts, changes requested, new comments,
//! accepted but not pushed or no pull request, ready to merge, far behind the base, all merged).
//! Everything else (CI pending, waiting on reviewers, unpushed work while building) shows on the item
//! only. `codeReasons` in `src/lib/code.ts` is the twin: keep them and their tests in step.
//!
//! # Decisions
//!
//! - One `gh pr list --head <branch>` per item instead of one GraphQL query per repo: a personal list
//!   has a handful of open items, and the JSON fields are the same ones `gh pr view` documents.
//! - Pull requests are both matched by branch and reported by the session: an item whose session
//!   never reported (older items, or one that came from someone else's pull request) still shows its
//!   own.
//! - The session's own replies don't count as new comments: they're posted with your login, and
//!   your comments never count (see [`parse_pr`]).
use crate::store::{write_atomic, ItemRecord, Status, Store};
use crate::tools::Tools;
use crate::worktree::{self, Repo};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const FILE: &str = "code.json";

/// A branch at least this far behind its base needs the user.
pub const DRIFT_LIMIT: u32 = 50;
/// How often a repo is fetched, at most.
pub const FETCH_EVERY: Duration = Duration::from_secs(10 * 60);
/// GitHub reads pause this long after `gh` says it's logged out.
pub const AUTH_PAUSE: Duration = Duration::from_secs(15 * 60);
/// The first pause after a rate limit; each one after doubles, up to [`MAX_PAUSE`].
pub const RATE_PAUSE: Duration = Duration::from_secs(5 * 60);
pub const MAX_PAUSE: Duration = Duration::from_secs(60 * 60);
/// How long one git or gh call may take.
const TIMEOUT: Duration = Duration::from_secs(60);

/// Where an item's code stands, as `code.json` keeps it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CodeState {
    /// The item's branch: what its worktree is on, or was last seen on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// The worktree is on a detached HEAD with commits on no branch: its short commit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detached: Option<String>,
    /// The item has a worktree now.
    pub worktree: bool,
    /// The branch is still in the user's repo (it can be deleted after a merge).
    pub local: bool,
    /// What the branch pushes to (`origin/issue-1-x`); None when it was never pushed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upstream: Option<String>,
    /// Commits not pushed yet.
    pub ahead: u32,
    /// Commits on the remote branch that aren't here.
    pub behind: u32,
    /// The base branch (`origin/main`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base: Option<String>,
    /// Commits on the base branch that the branch doesn't have.
    pub behind_base: u32,
    /// Files changed and not committed in the worktree.
    pub uncommitted: u32,
    pub prs: Vec<Pr>,
    /// The pull requests are as last read: GitHub couldn't be read since.
    pub stale: bool,
    /// Why the pull requests couldn't be read, when it's this item's own problem.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub github_error: Option<String>,
    /// Why the branch couldn't be read.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub git_error: Option<String>,
    /// When you last opened a pull request from the Code strip (ISO 8601): comments after it are new.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seen_at: Option<String>,
    /// When what this says last changed (seconds since the epoch), for the schedule.
    pub changed_at: u64,
    /// Pull requests the session reported that aren't read: links with their title. Only in
    /// [`view`], never in `code.json`.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reported: Vec<crate::prs::Reported>,
}

/// One pull request.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Pr {
    pub number: u64,
    /// `owner/name`, from its URL.
    pub repo: String,
    pub title: String,
    pub url: String,
    /// `open`, `draft`, `merged` or `closed`.
    pub state: String,
    /// `approved`, `changes_requested` or `review_required`; None when nothing is required.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review: Option<String>,
    /// `clean`, `conflicts`, `blocked`, `behind` or `unknown`.
    pub mergeable: String,
    pub ci: Ci,
    /// Reviews and comments by others since you last looked.
    pub new_comments: u32,
}

/// The pull request's checks, rolled up.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Ci {
    /// `none`, `pending`, `passing` or `failing`.
    pub state: String,
    pub failing: Vec<Check>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Check {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

/// Something about the code that needs the user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Reason {
    /// `ci_failed`, `conflicts`, `changes_requested`, `new_comments`, `not_pushed`, `no_pr`,
    /// `ready_to_merge`, `drift` or `merged`.
    pub kind: &'static str,
    pub text: String,
}

// ---- Attention --------------------------------------------------------------

fn open(p: &Pr) -> bool {
    p.state == "open" || p.state == "draft"
}

/// What in `c` needs the user. `accepted`: they accepted the work; `working`: a session is at work
/// (and may be pushing). The twin of `codeReasons` in `src/lib/code.ts`.
pub fn reasons(c: &CodeState, accepted: bool, working: bool) -> Vec<Reason> {
    let mut out = vec![];
    let mut r = |kind, text: String| out.push(Reason { kind, text });
    if !c.prs.is_empty() && c.prs.iter().all(|p| p.state == "merged") {
        let which = c.prs.iter().map(|p| format!("#{}", p.number)).collect::<Vec<_>>().join(", ");
        r("merged", format!("merged ({which}): set the item done?"));
        return out;
    }
    let base = c.base.as_deref().map(short_base).unwrap_or("the base branch");
    for p in c.prs.iter().filter(|p| open(p)) {
        let n = p.number;
        if p.ci.state == "failing" {
            let names: Vec<&str> = p.ci.failing.iter().map(|k| k.name.as_str()).collect();
            r("ci_failed", if names.is_empty() { format!("#{n}: CI failed") } else { format!("#{n}: CI failed ({})", names.join(", ")) });
        }
        if p.mergeable == "conflicts" {
            r("conflicts", format!("#{n} conflicts with {base}"));
        }
        if p.review.as_deref() == Some("changes_requested") {
            r("changes_requested", format!("#{n}: changes requested"));
        }
        if p.new_comments > 0 {
            let s = if p.new_comments == 1 { "" } else { "s" };
            r("new_comments", format!("#{n}: {} new review comment{s}", p.new_comments));
        }
        if p.state == "open" && p.review.as_deref() == Some("approved") && matches!(p.ci.state.as_str(), "passing" | "none") && p.mergeable == "clean" {
            r("ready_to_merge", format!("#{n} is approved and green: ready to merge"));
        }
    }
    if accepted && !working {
        let built = c.branch.is_some() || c.detached.is_some();
        if c.detached.is_some() || (c.branch.is_some() && c.upstream.is_none() && c.prs.is_empty()) {
            r("not_pushed", "accepted, but the work isn't pushed".into());
        } else if c.ahead > 0 {
            let s = if c.ahead == 1 { "" } else { "s" };
            r("not_pushed", format!("accepted, but {} commit{s} aren't pushed", c.ahead));
        } else if built && !c.prs.iter().any(open) {
            r("no_pr", "accepted, but there's no open pull request".into());
        }
    }
    if c.branch.is_some() && c.behind_base >= DRIFT_LIMIT {
        r("drift", format!("the branch is {} commits behind {base}", c.behind_base));
    }
    out
}

/// What an accepted item waits on, when nothing needs the user: "#140 waits on review; CI pending".
pub fn waiting(c: &CodeState) -> Option<String> {
    let parts: Vec<String> = c
        .prs
        .iter()
        .filter(|p| open(p))
        .map(|p| {
            let mut s = format!("#{}", p.number);
            if p.state == "draft" {
                s.push_str(" is a draft");
            } else if p.review.as_deref() == Some("review_required") {
                s.push_str(" waits on review");
            } else {
                s.push_str(" is open");
            }
            match p.ci.state.as_str() {
                "pending" => s.push_str("; CI pending"),
                "passing" => s.push_str("; CI passing"),
                _ => {}
            }
            s
        })
        .collect();
    (!parts.is_empty()).then(|| parts.join("; "))
}

/// `main` from `origin/main`.
fn short_base(b: &str) -> &str {
    b.split_once('/').map(|(_, n)| n).unwrap_or(b)
}

// ---- Reading git and gh output -------------------------------------------------

/// `%(upstream:short)\t%(upstream:track,nobracket)` from `git for-each-ref`: the upstream (None when
/// there's none, or it's gone from the remote) and (ahead, behind).
pub fn parse_track(line: &str) -> (Option<String>, u32, u32) {
    let (up, track) = line.trim_end().split_once('\t').unwrap_or((line.trim(), ""));
    if up.is_empty() || track == "gone" {
        return (None, 0, 0);
    }
    let mut ahead = 0;
    let mut behind = 0;
    for part in track.split(',').map(str::trim) {
        if let Some(n) = part.strip_prefix("ahead ") {
            ahead = n.parse().unwrap_or(0);
        } else if let Some(n) = part.strip_prefix("behind ") {
            behind = n.parse().unwrap_or(0);
        }
    }
    (Some(up.to_string()), ahead, behind)
}

/// `git rev-list --left-right --count a...b`: (only in a, only in b).
pub fn parse_left_right(out: &str) -> (u32, u32) {
    let mut it = out.split_whitespace().map(|n| n.parse().unwrap_or(0));
    (it.next().unwrap_or(0), it.next().unwrap_or(0))
}

/// The checks in a `statusCheckRollup`, rolled up: failing if any failed, else pending if any is
/// still running, else passing; `none` when there are none.
pub fn rollup(checks: &Value) -> Ci {
    let list = checks.as_array().cloned().unwrap_or_default();
    if list.is_empty() {
        return Ci { state: "none".into(), failing: vec![] };
    }
    let s = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).unwrap_or("").to_uppercase();
    let mut failing = vec![];
    let mut pending = false;
    for c in &list {
        // A check run (GitHub Actions) has a status and a conclusion; a commit status has a state.
        let (name, url, outcome) = if c.get("__typename").and_then(Value::as_str) == Some("StatusContext") || c.get("context").is_some() {
            (s(c, "context").to_lowercase(), c.get("targetUrl"), match s(c, "state").as_str() {
                "SUCCESS" => "ok",
                "PENDING" | "EXPECTED" | "" => "pending",
                _ => "failed",
            })
        } else {
            let name = c.get("name").and_then(Value::as_str).unwrap_or("").to_string();
            let outcome = if s(c, "status") != "COMPLETED" {
                "pending"
            } else {
                match s(c, "conclusion").as_str() {
                    "SUCCESS" | "NEUTRAL" | "SKIPPED" => "ok",
                    _ => "failed",
                }
            };
            (name, c.get("detailsUrl"), outcome)
        };
        match outcome {
            "failed" => failing.push(Check {
                name: if name.is_empty() { c.get("context").and_then(Value::as_str).unwrap_or("check").to_string() } else { name },
                url: url.and_then(Value::as_str).filter(|u| !u.is_empty()).map(String::from),
            }),
            "pending" => pending = true,
            _ => {}
        }
    }
    let state = if !failing.is_empty() { "failing" } else if pending { "pending" } else { "passing" };
    Ci { state: state.into(), failing }
}

/// One pull request from `gh pr list/view --json`. `viewer`: your GitHub login, whose own comments
/// aren't new; `seen_at`: when you last looked.
pub fn parse_pr(v: &Value, viewer: Option<&str>, seen_at: Option<&str>) -> Option<Pr> {
    let s = |k: &str| v.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let number = v.get("number")?.as_u64()?;
    let state = match (s("state").as_str(), v.get("isDraft").and_then(Value::as_bool).unwrap_or(false)) {
        ("MERGED", _) => "merged",
        ("CLOSED", _) => "closed",
        (_, true) => "draft",
        _ => "open",
    };
    let review = match s("reviewDecision").as_str() {
        "APPROVED" => Some("approved"),
        "CHANGES_REQUESTED" => Some("changes_requested"),
        "REVIEW_REQUIRED" => Some("review_required"),
        _ => None,
    };
    let mergeable = match (s("mergeable").as_str(), s("mergeStateStatus").as_str()) {
        ("CONFLICTING", _) | (_, "DIRTY") => "conflicts",
        (_, "BLOCKED") => "blocked",
        (_, "BEHIND") => "behind",
        (_, "CLEAN" | "UNSTABLE" | "HAS_HOOKS") => "clean",
        _ => "unknown",
    };
    let mut new_comments = 0;
    for (list, at) in [("reviews", "submittedAt"), ("comments", "createdAt")] {
        for c in v.get(list).and_then(Value::as_array).into_iter().flatten() {
            let author = c.pointer("/author/login").and_then(Value::as_str);
            let when = c.get(at).and_then(Value::as_str).unwrap_or("");
            let mine = viewer.is_some() && author == viewer;
            if !mine && seen_at.is_none_or(|seen| when > seen) {
                new_comments += 1;
            }
        }
    }
    let url = s("url");
    Some(Pr {
        number,
        repo: crate::prs::parse_url(&url).map(|r| r.repo).unwrap_or_default(),
        url,
        title: s("title"),
        state: state.into(),
        review: review.map(String::from),
        mergeable: mergeable.into(),
        ci: rollup(v.get("statusCheckRollup").unwrap_or(&Value::Null)),
        new_comments: if state == "open" || state == "draft" { new_comments } else { 0 },
    })
}

/// How `gh` failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GhError {
    /// Not logged in, or the login expired.
    Auth,
    RateLimited,
    Other(String),
}

pub fn classify(stderr: &str) -> GhError {
    let e = stderr.to_lowercase();
    if e.contains("rate limit") || e.contains("http 429") || e.contains("secondary rate") {
        GhError::RateLimited
    } else if e.contains("gh auth login") || e.contains("not logged in") || e.contains("http 401") || e.contains("bad credentials") || e.contains("authentication") {
        GhError::Auth
    } else {
        GhError::Other(stderr.lines().find(|l| !l.trim().is_empty()).unwrap_or("gh failed").trim().to_string())
    }
}

// ---- Running commands -------------------------------------------------------------

/// Whether `prog args` only reads. Leading options (`-c x`, `--git-dir=…`) are skipped.
pub fn allowed(prog: &str, args: &[&str]) -> bool {
    let mut rest = args;
    while let Some((first, tail)) = rest.split_first() {
        if *first == "-c" || *first == "-C" {
            rest = tail.get(1..).unwrap_or(&[]);
        } else if first.starts_with('-') {
            rest = tail;
        } else {
            break;
        }
    }
    let has = |a: &str| rest.contains(&a);
    match (prog, rest) {
        ("git", ["worktree", "list", ..]) => true,
        ("git", ["for-each-ref" | "rev-list" | "rev-parse" | "status" | "show-ref", ..]) => true,
        ("git", ["remote", "-v"]) => true,
        ("git", ["fetch", ..]) => !has("--prune") && !has("-p") && !has("--prune-tags"),
        ("gh", ["pr", "list" | "view", ..]) => true,
        ("gh", ["api", path, flags @ ..]) if comments_path(path) => {
            !flags.iter().any(|f| ["-X", "--method", "-f", "-F", "--field", "--raw-field", "--input"].iter().any(|w| f.starts_with(w)))
        }
        ("gh", ["api", "user", ..]) => !has("-X") && !has("--method") && !rest.iter().any(|a| a.starts_with("-f") || a.starts_with("--field") || a.starts_with("--raw-field")),
        _ => false,
    }
}

/// `repos/<owner>/<name>/pulls/<n>/comments`, with a query or not: a pull request's inline comments.
fn comments_path(path: &str) -> bool {
    let p = path.split('?').next().unwrap_or("");
    let parts: Vec<&str> = p.split('/').collect();
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) && s != "." && s != "..";
    matches!(parts.as_slice(), ["repos", o, n, "pulls", num, "comments"] if ok(o) && ok(n) && !num.is_empty() && num.bytes().all(|b| b.is_ascii_digit()))
}

/// Run a read-only command in `dir`; anything [`allowed`] refuses is an error, not run.
pub fn run(tools: &Tools, dir: &Path, prog: &str, args: &[&str]) -> Result<String, String> {
    if !allowed(prog, args) {
        return Err(format!("refused to run `{prog} {}`: Docket only reads here", args.join(" ")));
    }
    worktree::run_for(tools, dir, prog, args, TIMEOUT)
}

// ---- Reading one item -----------------------------------------------------------------

/// The local half of [`CodeState`]: what git says about the branch.
#[derive(Debug, Default, PartialEq)]
pub struct Local {
    pub branch: Option<String>,
    pub detached: Option<String>,
    pub worktree: bool,
    pub local: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub base: Option<String>,
    pub behind_base: u32,
    pub uncommitted: u32,
}

/// The folder git keeps worktree `wt`'s index and HEAD in, found from the repo's side.
fn admin_dir(tools: &Tools, repo: &Repo, wt: &Path) -> Option<PathBuf> {
    let common = run(tools, &repo.root, "git", &["rev-parse", "--git-common-dir"]).ok()?;
    let common = repo.root.join(common);
    let want = wt.canonicalize().ok()?.join(".git");
    std::fs::read_dir(common.join("worktrees")).ok()?.flatten().map(|e| e.path()).find(|d| {
        std::fs::read_to_string(d.join("gitdir"))
            .ok()
            .and_then(|g| PathBuf::from(g.trim()).canonicalize().ok().or_else(|| Some(PathBuf::from(g.trim()))))
            .is_some_and(|g| g == want)
    })
}

/// Read the branch of an item: its worktree's at `wt` when git has one there, else `recorded`.
pub fn read_local(tools: &Tools, repo: &Repo, wt: &Path, recorded: Option<&str>) -> Result<Local, String> {
    let git = |args: &[&str]| run(tools, &repo.root, "git", args);
    let mut l = Local::default();
    let remotes = worktree::remotes(tools, repo);
    let remote = worktree::main_remote(&remotes).map(String::from);
    let base = remote.as_deref().and_then(|r| worktree::base_ref(tools, repo, r));
    // `origin/HEAD` says which branch it is.
    l.base = base.as_ref().map(|b| git(&["rev-parse", "--abbrev-ref", b]).ok().filter(|s| !s.is_empty()).unwrap_or_else(|| b.clone()));
    match worktree::checked_out(tools, repo, wt) {
        Some(Ok(branch)) => {
            l.worktree = true;
            l.branch = Some(branch);
        }
        Some(Err(head)) => {
            l.worktree = true;
            // Commits on no branch, local or remote, would be lost with the worktree.
            let loose = git(&["rev-list", "--count", &head, "--not", "--branches", "--remotes"]).unwrap_or_default();
            if loose.trim().parse::<u32>().unwrap_or(0) > 0 {
                l.detached = Some(head);
            }
            l.branch = recorded.map(String::from);
        }
        None => l.branch = recorded.map(String::from),
    }
    if l.worktree {
        if let Some(admin) = admin_dir(tools, repo, wt) {
            let gd = format!("--git-dir={}", admin.display());
            let wd = format!("--work-tree={}", wt.display());
            let out = git(&[&gd, &wd, "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "status", "--porcelain"])?;
            l.uncommitted = out.lines().filter(|x| !x.trim().is_empty()).count() as u32;
        }
    }
    let Some(b) = l.branch.clone() else { return Ok(l) };
    let head = format!("refs/heads/{b}");
    l.local = git(&["rev-parse", "-q", "--verify", &format!("{head}^{{commit}}")]).is_ok();
    if !l.local {
        return Ok(l);
    }
    let track = git(&["for-each-ref", "--format=%(upstream:short)\t%(upstream:track,nobracket)", &head])?;
    (l.upstream, l.ahead, l.behind) = parse_track(&track);
    if l.upstream.is_none() {
        // Pushed without `-u`: the remote has a branch of that name.
        if let Some(r) = &remote {
            let theirs = format!("{r}/{b}");
            if git(&["rev-parse", "-q", "--verify", &format!("refs/remotes/{theirs}^{{commit}}")]).is_ok() {
                let (a, be) = parse_left_right(&git(&["rev-list", "--left-right", "--count", &format!("{head}...refs/remotes/{theirs}")])?);
                (l.upstream, l.ahead, l.behind) = (Some(theirs), a, be);
            }
        }
    }
    if let Some(base) = &base {
        l.behind_base = git(&["rev-list", "--count", &format!("{head}..{base}")])?.trim().parse().unwrap_or(0);
    }
    Ok(l)
}

/// The item's pull requests: those from `branch` in `repo` (`owner/name`), pull request `pr` of it,
/// and the ones its session reported (`reported`, in any repo). Each with what `gh` said of it, which
/// holds its reviews and comments.
#[allow(clippy::too_many_arguments)]
pub fn read_prs(tools: &Tools, dir: &Path, repo: &str, branch: Option<&str>, pr: Option<&str>, reported: &[crate::prs::PrRef], viewer: Option<&str>, seen_at: Option<&str>) -> Result<Vec<(Pr, Value)>, GhError> {
    const FIELDS: &str = "number,title,url,state,isDraft,reviewDecision,mergeable,mergeStateStatus,statusCheckRollup,reviews,comments";
    let gh = |args: &[&str]| run(tools, dir, "gh", args).map_err(|e| classify(&e));
    let mut found: Vec<Value> = vec![];
    if let Some(b) = branch.filter(|_| !repo.is_empty()) {
        let out = gh(&["pr", "list", "--repo", repo, "--head", b, "--state", "all", "--limit", "20", "--json", FIELDS])?;
        found.extend(serde_json::from_str::<Vec<Value>>(&out).map_err(|e| GhError::Other(format!("gh pr list: {e}")))?);
    }
    let mut views: Vec<(String, String)> = pr.filter(|_| !repo.is_empty()).map(|n| (repo.to_string(), n.to_string())).into_iter().collect();
    views.extend(reported.iter().map(|r| (r.repo.clone(), r.number.to_string())));
    for (r, n) in &views {
        let listed = found.iter().any(|v| v.get("number").and_then(Value::as_u64).map(|x| x.to_string()).as_deref() == Some(n.as_str()) && v.get("url").and_then(Value::as_str).and_then(crate::prs::parse_url).is_some_and(|p| &p.repo == r));
        if listed {
            continue;
        }
        let out = gh(&["pr", "view", n, "--repo", r, "--json", FIELDS])?;
        found.push(serde_json::from_str(&out).map_err(|e| GhError::Other(format!("gh pr view: {e}")))?);
    }
    let mut prs: Vec<(Pr, Value)> = found.into_iter().filter_map(|v| parse_pr(&v, viewer, seen_at).map(|p| (p, v))).collect();
    prs.sort_by(|a, b| a.0.repo.cmp(&b.0.repo).then(b.0.number.cmp(&a.0.number)));
    prs.dedup_by(|a, b| a.0.url == b.0.url);
    Ok(prs)
}

/// The comments on the item's open pull requests that its session hasn't had, read and marked as
/// had (`prs.rs`). A pull request whose inline comments can't be read is left for the next read, so
/// none are skipped.
fn new_comments_for(tools: &Tools, store: &Store, slug: &str, dir: &Path, prs: &[(Pr, Value)]) -> Vec<crate::prs::PrComment> {
    let mut out = vec![];
    let reported = crate::prs::read(store, slug).prs;
    for (p, v) in prs.iter().filter(|(p, _)| open(p) && !p.repo.is_empty()) {
        let title = reported.iter().find(|r| r.url == p.url).map(|r| r.title.clone()).filter(|t| !t.is_empty()).unwrap_or_else(|| p.title.clone());
        let on = crate::prs::OnPr { repo: p.repo.clone(), number: p.number, url: p.url.clone(), title };
        let r = crate::prs::PrRef { repo: p.repo.clone(), number: p.number };
        let Ok(inline) = run(tools, dir, "gh", &["api", &crate::prs::comments_api_path(&r)]) else { continue };
        let Ok(inline) = serde_json::from_str::<Value>(&inline) else { continue };
        let mut all = crate::prs::from_view(&on, v);
        all.extend(crate::prs::from_api(&on, &inline));
        out.extend(crate::prs::take_new(store, slug, &p.url, all, &iso(now_secs())).unwrap_or_default());
    }
    out
}

// ---- Stored state -----------------------------------------------------------------

pub fn read(store: &Store, slug: &str) -> Option<CodeState> {
    let bytes = std::fs::read(store.item_dir(slug).join(FILE)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Write `next` unless it says what's there already (`changed_at` aside). Returns whether it wrote.
fn save(store: &Store, slug: &str, mut next: CodeState, now_secs: u64) -> Result<bool, String> {
    let before = read(store, slug);
    if let Some(b) = &before {
        if (CodeState { changed_at: 0, ..b.clone() }) == (CodeState { changed_at: 0, ..next.clone() }) {
            return Ok(false);
        }
    }
    next.changed_at = now_secs;
    let bytes = serde_json::to_vec_pretty(&next).map_err(|e| e.to_string())?;
    write_atomic(&store.item_dir(slug).join(FILE), &bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

/// You opened the item's pull request from its Code strip: its comments so far aren't new any more.
pub fn mark_seen(store: &Store, slug: &str) -> Result<(), String> {
    let Some(mut c) = read(store, slug) else { return Ok(()) };
    c.seen_at = Some(iso(now_secs()));
    for p in &mut c.prs {
        p.new_comments = 0;
    }
    let bytes = serde_json::to_vec_pretty(&c).map_err(|e| e.to_string())?;
    write_atomic(&store.item_dir(slug).join(FILE), &bytes).map_err(|e| e.to_string())
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// `secs` since the epoch as GitHub writes times: `2026-01-02T03:04:05Z`.
pub fn iso(secs: u64) -> String {
    let days = (secs / 86400) as i64;
    let rem = secs % 86400;
    // Howard Hinnant's civil_from_days.
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

// ---- The schedule ----------------------------------------------------------------------

/// How often an item is read, by how active it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tier {
    /// Its session is open, or something changed in the last day.
    Active,
    /// Changed in the last week.
    Idle,
    Quiet,
}

impl Tier {
    pub fn of(session_open: bool, since_change: Duration) -> Tier {
        const DAY: u64 = 86400;
        if session_open || since_change < Duration::from_secs(DAY) {
            Tier::Active
        } else if since_change < Duration::from_secs(7 * DAY) {
            Tier::Idle
        } else {
            Tier::Quiet
        }
    }
    /// (local git, GitHub)
    pub fn every(self) -> (Duration, Duration) {
        let m = |n: u64| Duration::from_secs(n * 60);
        match self {
            Tier::Active => (m(1), m(2)),
            Tier::Idle => (m(5), m(10)),
            Tier::Quiet => (m(60), m(60)),
        }
    }
}

/// When each item and repo is next due, and whether GitHub reads are paused.
#[derive(Debug, Default)]
pub struct Schedule {
    local: HashMap<String, Instant>,
    github: HashMap<String, Instant>,
    fetched: HashMap<PathBuf, Instant>,
    paused_until: Option<Instant>,
    /// The next rate-limit pause.
    next_pause: Option<Duration>,
}

impl Schedule {
    pub fn local_due(&self, slug: &str, now: Instant, tier: Tier) -> bool {
        self.local.get(slug).is_none_or(|t| now.duration_since(*t) >= tier.every().0)
    }
    pub fn github_due(&self, slug: &str, now: Instant, tier: Tier) -> bool {
        !self.github_paused(now) && self.github.get(slug).is_none_or(|t| now.duration_since(*t) >= tier.every().1)
    }
    pub fn read_local(&mut self, slug: &str, now: Instant) {
        self.local.insert(slug.to_string(), now);
    }
    pub fn read_github(&mut self, slug: &str, now: Instant) {
        self.github.insert(slug.to_string(), now);
    }
    pub fn fetch_due(&self, repo: &Path, now: Instant) -> bool {
        self.fetched.get(repo).is_none_or(|t| now.duration_since(*t) >= FETCH_EVERY)
    }
    pub fn fetched(&mut self, repo: &Path, now: Instant) {
        self.fetched.insert(repo.to_path_buf(), now);
    }
    pub fn github_paused(&self, now: Instant) -> bool {
        self.paused_until.is_some_and(|t| now < t)
    }
    /// GitHub answered: no pause, and the next rate limit starts from the shortest pause again.
    pub fn github_ok(&mut self) {
        self.paused_until = None;
        self.next_pause = None;
    }
    pub fn logged_out(&mut self, now: Instant) {
        self.paused_until = Some(now + AUTH_PAUSE);
    }
    /// Pause GitHub reads; returns how long.
    pub fn rate_limited(&mut self, now: Instant) -> Duration {
        let pause = self.next_pause.unwrap_or(RATE_PAUSE);
        self.paused_until = Some(now + pause);
        self.next_pause = Some((pause * 2).min(MAX_PAUSE));
        pause
    }
    /// Forget items that aren't watched any more.
    pub fn retain(&mut self, watched: &[String]) {
        self.local.retain(|k, _| watched.contains(k));
        self.github.retain(|k, _| watched.contains(k));
    }
}

// ---- The watcher ------------------------------------------------------------------------

/// The app-wide problem reading GitHub (logged out, rate limited), shown once rather than per item.
static PROBLEM: Mutex<Option<String>> = Mutex::new(None);

pub fn problem() -> Option<String> {
    PROBLEM.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Set the problem; whether it changed.
fn set_problem(p: Option<String>) -> bool {
    let mut cur = PROBLEM.lock().unwrap_or_else(|e| e.into_inner());
    if *cur == p {
        return false;
    }
    if let Some(p) = &p {
        eprintln!("docket: reading GitHub: {p}");
    }
    *cur = p;
    true
}

/// An item to watch: where its repo and worktree are.
struct Watched {
    item: ItemRecord,
    repo: Repo,
    wt: PathBuf,
    /// `owner/name` on GitHub.
    github: Option<String>,
}

/// Reads every watched item when it's due. Drive it with [`Watcher::tick`].
#[derive(Default)]
pub struct Watcher {
    pub schedule: Schedule,
    /// Your GitHub login, once `gh api user` said.
    viewer: Option<String>,
}

impl Watcher {
    /// The items to watch now.
    fn watched(&self, store: &Store, tools: &Tools) -> Vec<Watched> {
        let mut repos: HashMap<PathBuf, Option<Repo>> = HashMap::new();
        let mut out = vec![];
        for item in store.list_items().unwrap_or_default() {
            if item.docket.is_none() || matches!(item.status, Status::Done | Status::Declined) {
                continue;
            }
            let Ok(Some(ws)) = crate::workspace::of_item(store, &item) else { continue };
            let repo = repos.entry(ws.folder.clone()).or_insert_with(|| worktree::repo(tools, &ws.folder).ok().flatten()).clone();
            let Some(repo) = repo else { continue };
            let Ok(wt) = worktree::path(store, &ws.name, &item.slug) else { continue };
            let tags = item.effective_tags();
            let has_pr = tags.get("pr").is_some_and(|p| !p.trim().is_empty());
            let recorded = read(store, &item.slug).is_some_and(|c| c.branch.is_some() || c.detached.is_some());
            let reported = !crate::prs::read(store, &item.slug).prs.is_empty();
            if !(wt.exists() || recorded || has_pr || reported) {
                continue;
            }
            let remotes = worktree::remotes(tools, &repo);
            let theirs = tags.get("repo").map(|r| worktree::repo_key(r));
            let github = theirs
                .filter(|t| remotes.iter().any(|(_, u)| &worktree::repo_key(u) == t))
                .or_else(|| {
                    let main = worktree::main_remote(&remotes)?;
                    remotes.iter().find(|(n, _)| n == main).map(|(_, u)| worktree::repo_key(u))
                })
                .filter(|k| k.contains('/'));
            out.push(Watched { item, repo, wt, github });
        }
        out
    }

    /// Read what's due. Returns whether the app-wide problem changed (the UI is told about
    /// `code.json` changes by the file watcher).
    pub fn tick(&mut self, store: &Store, tools: &Tools, now: Instant) -> bool {
        let watched = self.watched(store, tools);
        self.schedule.retain(&watched.iter().map(|w| w.item.slug.clone()).collect::<Vec<_>>());
        let mut problem_changed = false;
        for w in &watched {
            problem_changed |= self.read_item(store, tools, w, now);
        }
        problem_changed
    }

    fn read_item(&mut self, store: &Store, tools: &Tools, w: &Watched, now: Instant) -> bool {
        let slug = &w.item.slug;
        let before = read(store, slug).unwrap_or_default();
        let since = Duration::from_secs(now_secs().saturating_sub(before.changed_at.max(flow_touched(store, slug))));
        let tier = Tier::of(w.item.session.is_some(), since);
        let local_due = self.schedule.local_due(slug, now, tier);
        let reports = !crate::prs::read(store, slug).prs.is_empty();
        let github_due = (w.github.is_some() || reports) && self.schedule.github_due(slug, now, tier);
        if !local_due && !github_due {
            return false;
        }
        let mut next = before.clone();
        if local_due {
            self.schedule.read_local(slug, now);
            if self.schedule.fetch_due(&w.repo.root, now) {
                self.schedule.fetched(&w.repo.root, now);
                let remotes = worktree::remotes(tools, &w.repo);
                if let Some(r) = worktree::main_remote(&remotes) {
                    // Offline is normal: what was fetched last still counts.
                    let _ = run(tools, &w.repo.root, "git", &["fetch", "--quiet", "--no-tags", r]);
                }
            }
            match read_local(tools, &w.repo, &w.wt, before.branch.as_deref()) {
                Ok(l) => {
                    next.git_error = None;
                    next.branch = l.branch;
                    next.detached = l.detached;
                    next.worktree = l.worktree;
                    next.local = l.local;
                    next.upstream = l.upstream;
                    next.ahead = l.ahead;
                    next.behind = l.behind;
                    next.base = l.base;
                    next.behind_base = l.behind_base;
                    next.uncommitted = l.uncommitted;
                }
                Err(e) => next.git_error = Some(e),
            }
        }
        let mut problem_changed = false;
        if github_due {
            self.schedule.read_github(slug, now);
            let repo = w.github.as_deref().unwrap_or_default();
            if self.viewer.is_none() {
                self.viewer = run(tools, &w.repo.root, "gh", &["api", "user", "--jq", ".login"]).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
            }
            let tags = w.item.effective_tags();
            let pr = tags.get("pr").map(|p| p.trim()).filter(|p| !p.is_empty() && p.bytes().all(|c| c.is_ascii_digit()));
            let reported: Vec<crate::prs::PrRef> = crate::prs::read(store, slug).prs.iter().filter_map(|p| crate::prs::parse_url(&p.url)).collect();
            match read_prs(tools, &w.repo.root, repo, next.branch.as_deref(), pr, &reported, self.viewer.as_deref(), next.seen_at.as_deref()) {
                Ok(prs) => {
                    self.schedule.github_ok();
                    problem_changed |= set_problem(None);
                    if crate::flow::read(store, slug).started() {
                        let new = new_comments_for(tools, store, slug, &w.repo.root, &prs);
                        if !new.is_empty() {
                            deliver(store, slug, &new);
                        }
                    }
                    next.prs = prs.into_iter().map(|(p, _)| p).collect();
                    next.stale = false;
                    next.github_error = None;
                }
                Err(GhError::Auth) => {
                    self.schedule.logged_out(now);
                    problem_changed |= set_problem(Some("Not logged in to GitHub: run `gh auth login` in a terminal".into()));
                    next.stale = !next.prs.is_empty();
                }
                Err(GhError::RateLimited) => {
                    let pause = self.schedule.rate_limited(now);
                    problem_changed |= set_problem(Some(format!("GitHub's rate limit was reached: reading again in {} min", pause.as_secs() / 60)));
                    next.stale = !next.prs.is_empty();
                }
                Err(GhError::Other(e)) => {
                    next.stale = !next.prs.is_empty();
                    next.github_error = Some(format!("couldn't read GitHub: {e}"));
                }
            }
        }
        let _ = save(store, slug, next, now_secs());
        problem_changed
    }
}

/// Send the session new review comments: the `pr.comments` event, through the outbox.
fn deliver(store: &Store, slug: &str, comments: &[crate::prs::PrComment]) {
    let data = serde_json::json!({ "comments": comments });
    match crate::events::prompt(store, slug, crate::events::PR_COMMENTS, data) {
        Ok(p) => {
            if let Err(e) = crate::flow::enqueue_prompt(store, slug, p) {
                eprintln!("docket: couldn't queue review comments for {slug}: {e}");
            }
        }
        Err(e) => eprintln!("docket: couldn't render review comments for {slug}: {e}"),
    }
}

/// When the item's flow (its docs' state) last changed, in seconds since the epoch.
fn flow_touched(store: &Store, slug: &str) -> u64 {
    std::fs::metadata(store.item_dir(slug).join(crate::flow::FLOW_FILE))
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Every item's [`CodeState`], and the app-wide problem, for the UI.
#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodeView {
    pub items: HashMap<String, CodeState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
}

/// The item's [`CodeState`] with, in `reported`, the pull requests its session reported that the
/// watcher hasn't read (yet, or ever, when they aren't on GitHub).
pub fn with_reported(store: &Store, slug: &str) -> Option<CodeState> {
    let reported = crate::prs::read(store, slug).prs;
    let mut c = read(store, slug);
    if c.is_none() && reported.is_empty() {
        return None;
    }
    let c2 = c.get_or_insert_with(CodeState::default);
    c2.reported = reported.into_iter().filter(|r| !c2.prs.iter().any(|p| p.url == r.url)).collect();
    c
}

pub fn view(store: &Store) -> CodeView {
    let items = store.list_items().unwrap_or_default().into_iter().filter_map(|i| with_reported(store, &i.slug).map(|c| (i.slug, c))).collect();
    CodeView { items, problem: problem() }
}


#[cfg(test)]
mod tests {
    use super::*;
    use crate::worktree::tests::{git, repo_at};
    use serde_json::json;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    #[test]
    fn upstream_tracking_is_read_from_for_each_ref() {
        assert_eq!(parse_track("\t"), (None, 0, 0), "never pushed");
        assert_eq!(parse_track(""), (None, 0, 0));
        assert_eq!(parse_track("origin/x\t"), (Some("origin/x".into()), 0, 0), "up to date");
        assert_eq!(parse_track("origin/x\tahead 2"), (Some("origin/x".into()), 2, 0));
        assert_eq!(parse_track("origin/x\tbehind 3"), (Some("origin/x".into()), 0, 3));
        assert_eq!(parse_track("origin/x\tahead 2, behind 3\n"), (Some("origin/x".into()), 2, 3));
        assert_eq!(parse_track("origin/x\tgone"), (None, 0, 0), "deleted on the remote");
        assert_eq!(parse_left_right("4\t1\n"), (4, 1));
    }

    #[test]
    fn checks_roll_up_to_one_ci_state() {
        let run = |name: &str, status: &str, conclusion: &str| json!({ "__typename": "CheckRun", "name": name, "status": status, "conclusion": conclusion, "detailsUrl": format!("https://ci/{name}") });
        assert_eq!(rollup(&json!([])).state, "none");
        assert_eq!(rollup(&Value::Null).state, "none");
        assert_eq!(rollup(&json!([run("test", "IN_PROGRESS", ""), run("lint", "COMPLETED", "SUCCESS")])).state, "pending");
        assert_eq!(rollup(&json!([run("test", "COMPLETED", "SUCCESS"), run("docs", "COMPLETED", "SKIPPED")])).state, "passing");
        let ci = rollup(&json!([run("test", "COMPLETED", "FAILURE"), run("lint", "IN_PROGRESS", ""), run("e2e", "COMPLETED", "TIMED_OUT")]));
        assert_eq!(ci.state, "failing", "a failure wins over pending");
        assert_eq!(ci.failing, vec![
            Check { name: "test".into(), url: Some("https://ci/test".into()) },
            Check { name: "e2e".into(), url: Some("https://ci/e2e".into()) },
        ]);
        let status = json!([{ "__typename": "StatusContext", "context": "Vercel", "state": "ERROR", "targetUrl": "https://v" }]);
        assert_eq!(rollup(&status).failing, vec![Check { name: "vercel".into(), url: Some("https://v".into()) }]);
        assert_eq!(rollup(&json!([{ "__typename": "StatusContext", "context": "c", "state": "PENDING" }])).state, "pending");
    }

    fn gh_pr(n: u64, state: &str, extra: Value) -> Value {
        let mut v = json!({ "number": n, "title": "Fix it", "url": format!("https://github.com/o/n/pull/{n}"), "state": state,
            "isDraft": false, "reviewDecision": "", "mergeable": "MERGEABLE", "mergeStateStatus": "CLEAN",
            "statusCheckRollup": [], "reviews": [], "comments": [] });
        v.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        v
    }

    #[test]
    fn a_pull_request_reads_its_state_review_mergeability_and_new_comments() {
        let p = |v: Value| parse_pr(&v, Some("me"), Some("2026-01-02T00:00:00Z")).unwrap();
        assert_eq!(p(gh_pr(1, "OPEN", json!({}))).state, "open");
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "isDraft": true }))).state, "draft");
        assert_eq!(p(gh_pr(1, "MERGED", json!({}))).state, "merged");
        assert_eq!(p(gh_pr(1, "CLOSED", json!({}))).state, "closed");
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "reviewDecision": "REVIEW_REQUIRED" }))).review.as_deref(), Some("review_required"));
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "reviewDecision": "CHANGES_REQUESTED" }))).review.as_deref(), Some("changes_requested"));
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "reviewDecision": "APPROVED" }))).review.as_deref(), Some("approved"));
        assert_eq!(p(gh_pr(1, "OPEN", json!({}))).mergeable, "clean");
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "mergeable": "CONFLICTING", "mergeStateStatus": "DIRTY" }))).mergeable, "conflicts");
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "mergeStateStatus": "BLOCKED" }))).mergeable, "blocked");
        assert_eq!(p(gh_pr(1, "OPEN", json!({ "mergeable": "UNKNOWN", "mergeStateStatus": "UNKNOWN" }))).mergeable, "unknown");

        let talk = json!({
            "reviews": [
                { "author": { "login": "ana" }, "submittedAt": "2026-01-03T00:00:00Z", "state": "COMMENTED" },
                { "author": { "login": "ana" }, "submittedAt": "2026-01-01T00:00:00Z", "state": "COMMENTED" },
            ],
            "comments": [
                { "author": { "login": "me" }, "createdAt": "2026-01-04T00:00:00Z" },
                { "author": { "login": "bob" }, "createdAt": "2026-01-05T00:00:00Z" },
            ],
        });
        assert_eq!(p(gh_pr(1, "OPEN", talk.clone())).new_comments, 2, "others' comments since you looked");
        assert_eq!(parse_pr(&gh_pr(1, "OPEN", talk.clone()), Some("me"), None).unwrap().new_comments, 3, "never looked: all of others'");
        assert_eq!(p(gh_pr(1, "MERGED", talk)).new_comments, 0, "a merged pull request has nothing new to answer");
    }

    #[test]
    fn gh_failures_are_told_apart() {
        assert_eq!(classify("HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating with:  gh auth login"), GhError::Auth);
        assert_eq!(classify("To get started with GitHub CLI, please run:  gh auth login"), GhError::Auth);
        assert_eq!(classify("GraphQL: API rate limit exceeded for user ID 1."), GhError::RateLimited);
        assert_eq!(classify("HTTP 429: too many requests"), GhError::RateLimited);
        assert_eq!(classify("\nGraphQL: Could not resolve to a Repository\n"), GhError::Other("GraphQL: Could not resolve to a Repository".into()));
    }

    #[test]
    fn only_reads_are_allowed() {
        for (p, a) in [
            ("git", &["worktree", "list", "--porcelain"][..]),
            ("git", &["for-each-ref", "--format=x", "refs/heads/a"]),
            ("git", &["rev-list", "--count", "a..b"]),
            ("git", &["--git-dir=/x", "--work-tree=/y", "-c", "core.fsmonitor=false", "status", "--porcelain"]),
            ("git", &["fetch", "--quiet", "origin"]),
            ("git", &["remote", "-v"]),
            ("gh", &["pr", "list", "--repo", "o/n", "--head", "x"]),
            ("gh", &["pr", "view", "7", "--repo", "o/n"]),
            ("gh", &["api", "user", "--jq", ".login"]),
            ("gh", &["api", "repos/o/n/pulls/7/comments?per_page=100&sort=created&direction=desc"]),
        ] {
            assert!(allowed(p, a), "{p} {a:?}");
        }
        for (p, a) in [
            ("git", &["push", "origin", "x"][..]),
            ("git", &["-c", "x=y", "push"]),
            ("git", &["rebase", "origin/main"]),
            ("git", &["merge", "x"]),
            ("git", &["commit", "-m", "x"]),
            ("git", &["fetch", "--prune", "origin"]),
            ("git", &["remote", "add", "x", "y"]),
            ("git", &["worktree", "remove", "x"]),
            ("gh", &["pr", "merge", "7"]),
            ("gh", &["pr", "comment", "7", "-b", "x"]),
            ("gh", &["pr", "review", "7"]),
            ("gh", &["api", "-X", "POST", "repos/o/n/issues"]),
            ("gh", &["api", "user", "-f", "x=y"]),
            ("gh", &["api", "repos/o/n/pulls/7/merge"]),
            ("gh", &["api", "repos/o/n/pulls/7/comments", "-f", "body=x"]),
            ("gh", &["api", "repos/o/n/pulls/7/comments", "--method", "POST"]),
            ("gh", &["api", "repos/o/n/pulls/7/comments", "--input", "x.json"]),
            ("gh", &["api", "repos/o/n/pulls/7/comments/3/replies"]),
            ("gh", &["api", "repos/o/../pulls/7/comments"]),
            ("rm", &["-rf", "/"]),
        ] {
            assert!(!allowed(p, a), "{p} {a:?}");
        }
        assert!(run(&Tools::current(), Path::new("/"), "git", &["push"]).unwrap_err().contains("only reads"));
    }

    fn pr(n: u64, state: &str) -> Pr {
        Pr { number: n, state: state.into(), mergeable: "unknown".into(), ci: Ci { state: "none".into(), failing: vec![] }, ..Default::default() }
    }

    fn pushed() -> CodeState {
        CodeState { branch: Some("b".into()), local: true, upstream: Some("origin/b".into()), base: Some("origin/main".into()), ..Default::default() }
    }

    fn kinds(c: &CodeState, accepted: bool, working: bool) -> Vec<&'static str> {
        reasons(c, accepted, working).into_iter().map(|r| r.kind).collect()
    }

    /// The same cases as `src/lib/code.test.ts`.
    #[test]
    fn what_needs_you_and_what_stays_quiet() {
        let with = |p: Pr| CodeState { prs: vec![p], ..pushed() };
        let failing = Ci { state: "failing".into(), failing: vec![Check { name: "test".into(), url: None }] };

        // Quiet.
        assert!(kinds(&CodeState::default(), false, false).is_empty(), "nothing known");
        assert!(kinds(&CodeState { upstream: None, ahead: 3, uncommitted: 2, ..pushed() }, false, false).is_empty(), "unpushed work while building");
        assert!(kinds(&with(Pr { ci: Ci { state: "pending".into(), failing: vec![] }, review: Some("review_required".into()), ..pr(1, "open") }), true, false).is_empty(), "CI pending, waiting on reviewers");
        assert!(kinds(&CodeState { behind_base: DRIFT_LIMIT - 1, ..pushed() }, false, false).is_empty(), "a little behind");
        assert!(kinds(&CodeState { upstream: None, ..pushed() }, true, true).is_empty(), "accepted, and the session is pushing");

        // Needs you.
        let r = reasons(&with(Pr { ci: failing.clone(), ..pr(4, "open") }), false, false);
        assert_eq!((r[0].kind, r[0].text.as_str()), ("ci_failed", "#4: CI failed (test)"));
        assert_eq!(reasons(&with(Pr { mergeable: "conflicts".into(), ..pr(4, "open") }), false, false)[0].text, "#4 conflicts with main");
        assert_eq!(kinds(&with(Pr { review: Some("changes_requested".into()), ..pr(4, "open") }), false, false), ["changes_requested"]);
        assert_eq!(reasons(&with(Pr { new_comments: 2, ..pr(4, "draft") }), false, false)[0].text, "#4: 2 new review comments");
        let green = Pr { review: Some("approved".into()), mergeable: "clean".into(), ci: Ci { state: "passing".into(), failing: vec![] }, ..pr(4, "open") };
        assert_eq!(kinds(&with(green.clone()), false, false), ["ready_to_merge"]);
        assert!(kinds(&with(Pr { state: "draft".into(), ..green.clone() }), false, false).is_empty(), "a draft isn't ready");
        assert!(kinds(&with(Pr { mergeable: "blocked".into(), ..green.clone() }), false, false).is_empty(), "blocked by branch protection");
        assert_eq!(kinds(&CodeState { upstream: None, ..pushed() }, true, false), ["not_pushed"]);
        assert_eq!(kinds(&CodeState { branch: None, detached: Some("abc".into()), ..Default::default() }, true, false), ["not_pushed"]);
        assert_eq!(reasons(&CodeState { ahead: 2, prs: vec![pr(4, "open")], ..pushed() }, true, false)[0].text, "accepted, but 2 commits aren't pushed");
        assert_eq!(kinds(&pushed(), true, false), ["no_pr"]);
        assert_eq!(kinds(&CodeState { prs: vec![pr(4, "closed")], ..pushed() }, true, false), ["no_pr"]);
        assert_eq!(reasons(&CodeState { behind_base: 80, ..pushed() }, false, false)[0].text, "the branch is 80 commits behind main");
        let merged = reasons(&CodeState { prs: vec![pr(4, "merged"), pr(5, "merged")], behind_base: 90, ..pushed() }, true, false);
        assert_eq!(merged, vec![Reason { kind: "merged", text: "merged (#4, #5): set the item done?".into() }], "merged says only that");
        assert_eq!(kinds(&CodeState { prs: vec![pr(4, "merged"), Pr { ci: failing, ..pr(5, "open") }], ..pushed() }, false, false), ["ci_failed"], "one still open");
    }

    #[test]
    fn an_accepted_item_says_what_it_waits_on() {
        let c = CodeState { prs: vec![Pr { review: Some("review_required".into()), ci: Ci { state: "pending".into(), failing: vec![] }, ..pr(140, "open") }, pr(141, "draft")], ..pushed() };
        assert_eq!(waiting(&c).as_deref(), Some("#140 waits on review; CI pending; #141 is a draft"));
        assert_eq!(waiting(&pushed()), None);
    }

    #[test]
    fn times_are_written_as_github_writes_them() {
        assert_eq!(iso(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso(1_798_675_200 + 3661), "2026-12-31T01:01:01Z");
        assert_eq!(iso(951_782_400), "2000-02-29T00:00:00Z");
    }

    #[test]
    fn busy_items_are_read_often_and_quiet_ones_rarely() {
        let h = |n: u64| Duration::from_secs(n * 3600);
        assert_eq!(Tier::of(true, h(24 * 30)), Tier::Active, "a session is open");
        assert_eq!(Tier::of(false, h(2)), Tier::Active);
        assert_eq!(Tier::of(false, h(48)), Tier::Idle);
        assert_eq!(Tier::of(false, h(24 * 8)), Tier::Quiet);

        let t0 = Instant::now();
        let m = |n: u64| t0 + Duration::from_secs(n * 60);
        let mut s = Schedule::default();
        assert!(s.local_due("a", t0, Tier::Quiet) && s.github_due("a", t0, Tier::Quiet), "never read");
        s.read_local("a", t0);
        s.read_github("a", t0);
        assert!(s.local_due("a", m(1), Tier::Active) && !s.github_due("a", m(1), Tier::Active));
        assert!(s.github_due("a", m(2), Tier::Active));
        assert!(!s.local_due("a", m(4), Tier::Idle) && s.local_due("a", m(5), Tier::Idle));
        assert!(!s.github_due("a", m(59), Tier::Quiet) && s.github_due("a", m(60), Tier::Quiet));

        assert!(s.fetch_due(Path::new("/r"), t0));
        s.fetched(Path::new("/r"), t0);
        assert!(!s.fetch_due(Path::new("/r"), m(9)) && s.fetch_due(Path::new("/r"), m(10)));
    }

    #[test]
    fn rate_limits_back_off_and_a_logout_pauses_github_but_not_git() {
        let t0 = Instant::now();
        let m = |n: u64| t0 + Duration::from_secs(n * 60);
        let mut s = Schedule::default();
        assert_eq!(s.rate_limited(t0), RATE_PAUSE);
        assert!(!s.github_due("a", m(4), Tier::Active) && s.github_due("a", m(5), Tier::Active));
        assert!(s.local_due("a", m(4), Tier::Active), "git goes on");
        assert_eq!(s.rate_limited(m(5)), RATE_PAUSE * 2, "doubles");
        for _ in 0..10 {
            s.rate_limited(m(5));
        }
        assert_eq!(s.rate_limited(m(5)), MAX_PAUSE, "up to an hour");
        s.github_ok();
        assert_eq!(s.rate_limited(m(5)), RATE_PAUSE, "a success starts over");
        s.github_ok();
        s.logged_out(t0);
        assert!(!s.github_due("a", m(14), Tier::Active) && s.github_due("a", m(15), Tier::Active));
    }

    struct Fix {
        _t: tempfile::TempDir,
        base: PathBuf,
        store: Store,
        tools: Tools,
        rec: crate::store::WorkspaceRecord,
        wt: PathBuf,
    }

    const SLUG: &str = "manual-0123456789ab";

    impl Fix {
        fn at(&self, p: &str) -> PathBuf {
            self.base.join(p)
        }
        fn state(&self) -> CodeState {
            read(&self.store, SLUG).expect("code.json")
        }
        fn gh_log(&self) -> String {
            fs::read_to_string(self.at("bin/gh.log")).unwrap_or_default()
        }
    }

    /// A remote `origin/o/n.git`, the user's clone of it at `code` (the workspace's folder), and item
    /// `SLUG` in docket `web` with a worktree on branch `issue-1`, one commit in, never pushed, and a file
    /// not committed. `gh` is a script: `pr list` prints `bin/prs.json`, and `bin/gh.auth` or
    /// `bin/gh.rate` make it fail as a logged-out or rate-limited `gh` does.
    fn setup() -> Fix {
        let t = tempfile::tempdir().unwrap();
        let base = t.path().canonicalize().unwrap();
        repo_at(&base.join("seed"));
        fs::create_dir_all(base.join("origin/o")).unwrap();
        git(&base, &["clone", "-q", "--bare", "seed", "origin/o/n.git"]);
        git(&base, &["clone", "-q", "origin/o/n.git", "code"]);
        git(&base.join("seed"), &["remote", "add", "origin", base.join("origin/o/n.git").to_str().unwrap()]);

        let bin = base.join("bin");
        fs::create_dir_all(&bin).unwrap();
        let gh = r#"#!/bin/sh
d="$(dirname "$0")"
echo "$@" >> "$d/gh.log"
[ -f "$d/gh.auth" ] && { echo 'HTTP 401: Bad credentials (https://api.github.com/graphql)' >&2; echo 'Try authenticating with:  gh auth login' >&2; exit 1; }
[ -f "$d/gh.rate" ] && { echo 'GraphQL: API rate limit exceeded for user ID 1.' >&2; exit 1; }
case "$1 $2" in
  "api user") echo me ;;
  "pr list") cat "$d/prs.json" 2>/dev/null || echo '[]' ;;
  "pr view") cat "$d/view-$3.json" ;;
  "api repos/"*) cat "$d/inline.json" 2>/dev/null || echo '[]' ;;
  *) echo "unexpected: $@" >&2; exit 1 ;;
esac
"#;
        fs::write(bin.join("gh"), gh).unwrap();
        fs::set_permissions(bin.join("gh"), fs::Permissions::from_mode(0o755)).unwrap();
        let tools = Tools { path: format!("{}:{}", bin.display(), Tools::current().path) };

        let store = Store::new(base.join("docket"));
        store.init().unwrap();
        let rec = crate::workspace::create(&store, "code", &base.join("code")).unwrap();
        crate::docket::tests::plain(&store, "web");
        let mut item = crate::docket::tests::sample_item(SLUG);
        item.user_tags.clear();
        item.status = Status::InProgress;
        item.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd: base.join("cwd"), dirs: vec![] });
        store.write_item(&item).unwrap();
        let wt = worktree::prepare(&tools, &store, &rec, &item).unwrap().dirs[0].clone();
        git(&wt, &["checkout", "-qb", "issue-1"]);
        fs::write(wt.join("new.txt"), "x\n").unwrap();
        git(&wt, &["add", "new.txt"]);
        git(&wt, &["commit", "-qm", "work"]);
        fs::write(wt.join("half.txt"), "y\n").unwrap();
        Fix { _t: t, base, store, tools, rec, wt }
    }

    #[test]
    fn the_watcher_follows_the_branch_and_its_pull_requests() {
        let f = setup();
        let t0 = Instant::now();
        let m = |n: u64| t0 + Duration::from_secs(n * 60);
        let mut w = Watcher::default();

        // Never pushed, with a file not committed.
        w.tick(&f.store, &f.tools, t0);
        let s = f.state();
        assert_eq!((s.branch.as_deref(), s.upstream.as_deref(), s.worktree, s.local), (Some("issue-1"), None, true, true));
        assert_eq!((s.uncommitted, s.base.as_deref(), s.behind_base, s.prs.len()), (1, Some("origin/main"), 0, 0));
        assert!(f.gh_log().contains("pr list --repo o/n --head issue-1"), "{}", f.gh_log());

        // Nothing changed: code.json isn't written again.
        let written = fs::metadata(f.store.item_dir(SLUG).join(FILE)).unwrap().modified().unwrap();
        w.tick(&f.store, &f.tools, m(3));
        assert_eq!(fs::metadata(f.store.item_dir(SLUG).join(FILE)).unwrap().modified().unwrap(), written);

        // Pushed, then a commit more: ahead.
        git(&f.wt, &["push", "-q", "-u", "origin", "issue-1"]);
        git(&f.wt, &["commit", "-qm", "more", "--allow-empty"]);
        w.tick(&f.store, &f.tools, m(6));
        let s = f.state();
        assert_eq!((s.upstream.as_deref(), s.ahead, s.behind), (Some("origin/issue-1"), 1, 0));

        // Pushed from elsewhere: behind its upstream.
        git(&f.wt, &["push", "-q", "origin", "issue-1"]);
        git(&f.wt, &["reset", "-q", "--hard", "HEAD~1"]);
        w.tick(&f.store, &f.tools, m(9));
        assert_eq!((f.state().ahead, f.state().behind, f.state().uncommitted), (0, 1, 1), "half.txt is still not committed");

        // Main moved on: drift, seen after the next fetch (at most every 10 minutes).
        for i in 0..3 {
            git(&f.at("seed"), &["commit", "-qm", &format!("main {i}"), "--allow-empty"]);
        }
        git(&f.at("seed"), &["push", "-q", "origin", "main"]);
        w.tick(&f.store, &f.tools, m(12));
        assert_eq!(f.state().behind_base, 3);

        // A pull request with failing CI.
        let prs = json!([gh_pr(9, "OPEN", json!({ "statusCheckRollup": [{ "__typename": "CheckRun", "name": "test", "status": "COMPLETED", "conclusion": "FAILURE", "detailsUrl": "https://ci" }] }))]);
        fs::write(f.at("bin/prs.json"), prs.to_string()).unwrap();
        w.tick(&f.store, &f.tools, m(15));
        let s = f.state();
        assert_eq!((s.prs.len(), s.prs[0].ci.state.as_str()), (1, "failing"));
        assert_eq!(kinds(&s, false, false), ["ci_failed"]);

        // The session ended: the worktree is gone, the branch is still watched.
        crate::worktree::release(&f.tools, &f.store, &f.rec, SLUG).unwrap();
        w.tick(&f.store, &f.tools, m(18));
        let s = f.state();
        assert_eq!((s.branch.as_deref(), s.worktree, s.local, s.upstream.as_deref()), (Some("issue-1"), false, true, Some("origin/issue-1")));

        // Logged out: one app-wide problem, the pull requests kept and marked stale, git read on.
        fs::write(f.at("bin/gh.auth"), "").unwrap();
        assert!(w.tick(&f.store, &f.tools, m(21)), "the problem is news");
        assert!(problem().unwrap().contains("gh auth login"));
        assert!(f.state().stale && f.state().prs.len() == 1);
        let calls = f.gh_log().lines().count();
        git(&f.at("seed"), &["commit", "-qm", "main 4", "--allow-empty"]);
        git(&f.at("seed"), &["push", "-q", "origin", "main"]);
        assert!(!w.tick(&f.store, &f.tools, m(33)), "told once");
        assert_eq!(f.gh_log().lines().count(), calls, "no GitHub reads while logged out");
        assert_eq!(f.state().behind_base, 4, "git reads go on");

        // Logged in again: the problem goes on the next read.
        fs::remove_file(f.at("bin/gh.auth")).unwrap();
        assert!(w.tick(&f.store, &f.tools, m(37)));
        assert_eq!(problem(), None);
        assert!(!f.state().stale);

        // Rate limited: one call, then a pause.
        fs::write(f.at("bin/gh.rate"), "").unwrap();
        w.tick(&f.store, &f.tools, m(40));
        assert!(problem().unwrap().contains("rate limit"));
        let calls = f.gh_log().lines().count();
        w.tick(&f.store, &f.tools, m(43));
        assert_eq!(f.gh_log().lines().count(), calls);
        fs::remove_file(f.at("bin/gh.rate")).unwrap();
        w.tick(&f.store, &f.tools, m(46));
        assert_eq!(problem(), None, "read again after the pause");

        // Only reads went to gh.
        for l in f.gh_log().lines() {
            assert!(l.starts_with("api user") || l.starts_with("pr list"), "{l}");
        }

        // Done: not read any more.
        f.store.update_item(SLUG, |r| r.map(|mut r| { r.status = Status::Done; r })).unwrap();
        let calls = f.gh_log().lines().count();
        w.tick(&f.store, &f.tools, m(120));
        assert_eq!(f.gh_log().lines().count(), calls);
    }

    #[test]
    fn review_comments_on_a_reported_pull_request_reach_the_session_once() {
        let f = setup();
        let t0 = Instant::now();
        let m = |n: u64| t0 + Duration::from_secs(n * 60);
        let mut w = Watcher::default();
        // The session reported #21 in another repo an hour ago; its branch has no pull request here.
        let url = "https://github.com/o/other/pull/21";
        crate::prs::report(&f.store, SLUG, &[(url.into(), "Part 1 of 2".into())], "2027-01-01T10:00:00Z").unwrap();
        let view = |comments: Value| {
            let mut v = gh_pr(21, "OPEN", json!({ "url": url, "reviews": [], "comments": comments }));
            v["title"] = json!("Part 1");
            v
        };
        fs::write(f.at("bin/view-21.json"), view(json!([])).to_string()).unwrap();
        fs::write(
            f.at("bin/inline.json"),
            json!([
                { "id": 5, "user": { "login": "rev" }, "body": "before it was reported", "path": "a.rs", "line": 1, "html_url": "https://github.com/o/other/pull/21#discussion_r5", "created_at": "2027-01-01T09:00:00Z" },
                { "id": 6, "user": { "login": "rev" }, "body": "off by one", "path": "src/lib.rs", "line": 42, "diff_hunk": "@@ -1 +1 @@", "html_url": "https://github.com/o/other/pull/21#discussion_r6", "created_at": "2027-01-01T11:00:00Z" },
            ])
            .to_string(),
        )
        .unwrap();

        // Not started: nothing is sent, and the pull request is still read and shown.
        w.tick(&f.store, &f.tools, t0);
        assert!(!crate::flow::has_outbox(&f.store, SLUG));
        let s = f.state();
        assert_eq!((s.prs.len(), s.prs[0].repo.as_str(), s.prs[0].url.as_str()), (1, "o/other", url));
        assert!(f.gh_log().contains("pr view 21 --repo o/other"), "{}", f.gh_log());
        assert!(with_reported(&f.store, SLUG).unwrap().reported.is_empty(), "read, so not listed again as only reported");

        // Started: the comment made after the report is sent, with its pull request, file and line.
        fs::write(f.store.item_dir(SLUG).join(crate::flow::FLOW_FILE), r#"{"started":true}"#).unwrap();
        w.tick(&f.store, &f.tools, m(3));
        let b = crate::flow::claim(&f.store, SLUG).expect("a batch");
        let p = b.prompt.unwrap();
        assert!(p.starts_with("Docket event `pr.comments`") && p.contains("reply_pr_comment"), "{p}");
        assert!(p.contains("\"path\": \"src/lib.rs\"") && p.contains("\"line\": 42") && p.contains("\"title\": \"Part 1 of 2\"") && p.contains(url), "{p}");
        assert!(!p.contains("before it was reported"), "{p}");
        assert!(!p.contains("merge the"), "never told to merge: {p}");

        // Read again: nothing new. Then a labeled reply (Claude's) and the user's own comment: only the user's goes.
        w.tick(&f.store, &f.tools, m(6));
        assert!(!crate::flow::has_outbox(&f.store, SLUG));
        let reply = format!("{}\n🤖 **Claude**: fixed", crate::prs::MARKER);
        fs::write(
            f.at("bin/view-21.json"),
            view(json!([
                { "id": "IC1", "author": { "login": "me" }, "body": reply, "createdAt": "2027-01-01T12:00:00Z", "url": "https://github.com/o/other/pull/21#issuecomment-1" },
                { "id": "IC2", "author": { "login": "me" }, "body": "thanks, and rename it", "createdAt": "2027-01-01T12:05:00Z", "url": "https://github.com/o/other/pull/21#issuecomment-2" },
            ]))
            .to_string(),
        )
        .unwrap();
        w.tick(&f.store, &f.tools, m(9));
        let p = crate::flow::claim(&f.store, SLUG).expect("a batch").prompt.unwrap();
        assert!(p.contains("rename it") && !p.contains("fixed"), "{p}");
        assert!(crate::flow::claim(&f.store, SLUG).is_none());

        // Only reads went to gh.
        for l in f.gh_log().lines() {
            assert!(l.starts_with("api user") || l.starts_with("pr list") || l.starts_with("pr view") || l.starts_with("api repos/o/other/pulls/21/comments"), "{l}");
        }
    }

    #[test]
    fn looking_at_the_code_strip_clears_new_comments() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        store.init().unwrap();
        fs::create_dir_all(store.item_dir(SLUG)).unwrap();
        let c = CodeState { prs: vec![Pr { new_comments: 3, ..pr(1, "open") }], ..pushed() };
        assert!(save(&store, SLUG, c.clone(), 5).unwrap());
        assert!(!save(&store, SLUG, c, 9).unwrap(), "the same state isn't written again");
        assert_eq!(read(&store, SLUG).unwrap().changed_at, 5);
        mark_seen(&store, SLUG).unwrap();
        let after = read(&store, SLUG).unwrap();
        assert_eq!(after.prs[0].new_comments, 0);
        assert!(after.seen_at.unwrap().ends_with('Z'));
    }
}
