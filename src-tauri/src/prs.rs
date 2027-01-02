//! The pull requests an item's session reports as its output, getting their review comments to the
//! session, and its labeled replies.
//!
//! - **Reported pull requests.** The item session calls `report_prs` (see `mcp.rs`) with each pull
//!   request it opened or updated, usually a stack. Docket keeps the link and the title, nothing more:
//!   where each one stands is the watcher's (`code.rs`), which reads reported ones besides those it
//!   finds by branch. They go to the session as `data.prs` in `work.accepted`.
//! - **Comments to the session.** On each read of an open pull request, the watcher hands
//!   [`take_new`] its comments (inline review comments, review bodies and conversation comments);
//!   the new ones go to the session as the `pr.comments` event, through the outbox like the user's
//!   comments on the item doc (`flow.rs`, `delivery.rs`).
//! - **Replies.** The session answers with `reply_pr_comment`, which [`reply`] posts with `gh` as the
//!   user, always under [`label`], so it reads as Claude's. This is the one place Docket writes to
//!   GitHub; the watcher stays read-only.
//!
//! # `items/<slug>/prs.json`
//!
//! ```json
//! {
//!   "prs": [{ "url": "https://github.com/o/n/pull/12", "title": "…", "reportedAt": "2027-01-01T10:00:00Z" }],
//!   "cursors": { "https://github.com/o/n/pull/12": { "through": "2027-01-01T11:00:00Z", "ids": ["1234"] } },
//!   "posted": ["https://github.com/o/n/pull/12#discussion_r99"]
//! }
//! ```
//!
//! `cursors` says what of each pull request's comments the session has had: everything created before
//! `through`, and the `ids` created at it. `posted` is the replies Docket posted (the last
//! [`POSTED_KEEP`]). Only Docket writes the file.
//!
//! # Rules
//!
//! - **History isn't dumped on the session.** A pull request's cursor starts when it was reported, or
//!   when Docket first reads it. An item whose session never started gets nothing.
//! - **The user's own comments are delivered.** The user reviews as themselves, and Claude replies
//!   with the same GitHub login, so the author can't tell them apart: Claude's replies are the ones
//!   that carry [`MARKER`], or that Docket posted.
//! - **A pull request is only commented on if it's the item's:** reported, or found by the watcher.
//! - Replying asks first unless the agent allows it: `mcp__docket__reply_pr_comment` is one of the
//!   commenting rules (`agent::Output::Comment`). It never merges; merging always asks.
use crate::store::{write_atomic, Store};
use crate::tools::Tools;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::time::Duration;

pub const FILE: &str = "prs.json";
/// Hidden in every reply Docket posts, so it's never delivered back to the session.
pub const MARKER: &str = "<!-- docket:claude -->";
/// How many posted replies are remembered.
pub const POSTED_KEEP: usize = 200;
const TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Reported {
    pub url: String,
    pub title: String,
    pub reported_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Cursor {
    pub through: String,
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PrsFile {
    pub prs: Vec<Reported>,
    pub cursors: BTreeMap<String, Cursor>,
    pub posted: Vec<String>,
}

/// A GitHub pull request: `owner/name` and its number.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PrRef {
    pub repo: String,
    pub number: u64,
}

/// `https://github.com/o/n/pull/12` (anything after the number allowed) → `o/n`, 12.
pub fn parse_url(url: &str) -> Option<PrRef> {
    let rest = url.strip_prefix("https://github.com/")?;
    let mut parts = rest.split(['/', '#', '?']);
    let (owner, name, pull, n) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    if pull != "pull" || !ok(owner) || !ok(name) {
        return None;
    }
    Some(PrRef { repo: format!("{owner}/{name}"), number: n.parse().ok()? })
}

/// One pull request's URL as GitHub writes it, whatever followed the number.
pub fn canonical(url: &str) -> String {
    match parse_url(url) {
        Some(r) => format!("https://github.com/{}/pull/{}", r.repo, r.number),
        None => url.trim().to_string(),
    }
}

fn lock() -> std::sync::MutexGuard<'static, ()> {
    static L: std::sync::Mutex<()> = std::sync::Mutex::new(());
    L.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn read(store: &Store, slug: &str) -> PrsFile {
    std::fs::read(store.item_dir(slug).join(FILE)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write(store: &Store, slug: &str, f: &PrsFile) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(f).map_err(|e| e.to_string())?;
    write_atomic(&store.item_dir(slug).join(FILE), &bytes).map_err(|e| e.to_string())
}

/// Change the file under the lock.
fn update<T>(store: &Store, slug: &str, f: impl FnOnce(&mut PrsFile) -> T) -> Result<T, String> {
    let _g = lock();
    let mut file = read(store, slug);
    let before = file.clone();
    let out = f(&mut file);
    if file != before {
        write(store, slug, &file)?;
    }
    Ok(out)
}

/// `report_prs`: add each `(url, title)`, or update the title of one already reported. Never removes
/// one. Returns every reported pull request.
pub fn report(store: &Store, slug: &str, prs: &[(String, String)], now: &str) -> Result<Vec<Reported>, String> {
    if prs.is_empty() {
        return Err("name at least one pull request".into());
    }
    for (url, _) in prs {
        if !(url.starts_with("https://") || url.starts_with("http://")) {
            return Err(format!("`{url}` isn't a link: give each pull request's URL"));
        }
    }
    update(store, slug, |f| {
        for (url, title) in prs {
            let url = canonical(url);
            match f.prs.iter_mut().find(|p| p.url == url) {
                Some(p) => {
                    if !title.trim().is_empty() {
                        p.title = title.trim().to_string();
                    }
                }
                None => f.prs.push(Reported { url, title: title.trim().to_string(), reported_at: now.to_string() }),
            }
        }
        f.prs.clone()
    })
}

/// The reported pull requests, as `work.accepted` passes them.
pub fn as_data(store: &Store, slug: &str) -> Value {
    serde_json::json!(read(store, slug).prs.iter().map(|p| serde_json::json!({ "url": p.url, "title": p.title })).collect::<Vec<_>>())
}

// ---- Comments -------------------------------------------------------------------------

/// The pull request a comment is on.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnPr {
    pub repo: String,
    pub number: u64,
    pub url: String,
    pub title: String,
}

/// One comment on a pull request, as the `pr.comments` event carries it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrComment {
    pub pr: OnPr,
    /// For an inline comment, the number `reply_pr_comment` takes as `in_reply_to`.
    pub id: String,
    /// `inline` (on a line of the diff), `review` (a review's summary) or `conversation`.
    pub kind: &'static str,
    pub author: String,
    pub body: String,
    /// A review's verdict: `approved`, `changes_requested` or `commented`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub diff_hunk: Option<String>,
    /// The inline comment this one answers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub in_reply_to: Option<String>,
    pub url: String,
    pub created_at: String,
}

fn s(v: &Value, p: &str) -> String {
    v.pointer(p).and_then(Value::as_str).unwrap_or("").to_string()
}

fn id_of(v: &Value, k: &str) -> Option<String> {
    match v.get(k)? {
        Value::Number(n) => Some(n.to_string()),
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        _ => None,
    }
}

/// Review summaries and conversation comments from `gh pr view --json reviews,comments`. A review
/// with no text (an approval, or the wrapper of inline comments) isn't one.
pub fn from_view(pr: &OnPr, v: &Value) -> Vec<PrComment> {
    let mut out = vec![];
    for r in v.get("reviews").and_then(Value::as_array).into_iter().flatten() {
        let body = s(r, "/body");
        let Some(id) = id_of(r, "id") else { continue };
        if body.trim().is_empty() {
            continue;
        }
        out.push(PrComment {
            pr: pr.clone(),
            id,
            kind: "review",
            author: s(r, "/author/login"),
            body,
            state: Some(s(r, "/state").to_lowercase()).filter(|x| !x.is_empty()),
            url: pr.url.clone(),
            created_at: s(r, "/submittedAt"),
            ..Default::default()
        });
    }
    for c in v.get("comments").and_then(Value::as_array).into_iter().flatten() {
        let Some(id) = id_of(c, "id") else { continue };
        out.push(PrComment {
            pr: pr.clone(),
            id,
            kind: "conversation",
            author: s(c, "/author/login"),
            body: s(c, "/body"),
            url: Some(s(c, "/url")).filter(|u| !u.is_empty()).unwrap_or_else(|| pr.url.clone()),
            created_at: s(c, "/createdAt"),
            ..Default::default()
        });
    }
    out
}

/// Inline review comments from `gh api repos/o/n/pulls/12/comments`.
pub fn from_api(pr: &OnPr, v: &Value) -> Vec<PrComment> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|c| {
            Some(PrComment {
                pr: pr.clone(),
                id: id_of(c, "id")?,
                kind: "inline",
                author: s(c, "/user/login"),
                body: s(c, "/body"),
                path: Some(s(c, "/path")).filter(|p| !p.is_empty()),
                line: c.get("line").and_then(Value::as_u64).or_else(|| c.get("original_line").and_then(Value::as_u64)),
                diff_hunk: Some(s(c, "/diff_hunk")).filter(|h| !h.is_empty()),
                in_reply_to: id_of(c, "in_reply_to_id"),
                url: s(c, "/html_url"),
                created_at: s(c, "/created_at"),
                ..Default::default()
            })
        })
        .collect()
}

/// The path of the inline comments of `pr`, newest first: the one GitHub read [`crate::code::allowed`]
/// lets through besides `gh pr`.
pub fn comments_api_path(pr: &PrRef) -> String {
    format!("repos/{}/pulls/{}/comments?per_page=100&sort=created&direction=desc", pr.repo, pr.number)
}

/// Whether `body` is a reply Docket posted for Claude.
pub fn is_claude(body: &str) -> bool {
    body.contains(MARKER)
}

/// The comments on pull request `url` the session hasn't had, oldest first, and move its cursor past
/// them. A pull request seen for the first time starts at when it was reported, else `now`.
pub fn take_new(store: &Store, slug: &str, url: &str, comments: Vec<PrComment>, now: &str) -> Result<Vec<PrComment>, String> {
    let url = canonical(url);
    update(store, slug, |f| {
        let start = f.prs.iter().find(|p| p.url == url).map(|p| p.reported_at.clone()).unwrap_or_else(|| now.to_string());
        let cursor = f.cursors.entry(url.clone()).or_insert_with(|| Cursor { through: start, ids: vec![] });
        let mut new: Vec<PrComment> = comments
            .into_iter()
            .filter(|c| !c.created_at.is_empty())
            .filter(|c| c.created_at > cursor.through || (c.created_at == cursor.through && !cursor.ids.contains(&c.id)))
            .collect();
        new.sort_by(|a, b| a.created_at.cmp(&b.created_at).then_with(|| a.id.cmp(&b.id)));
        new.dedup_by(|a, b| a.id == b.id && a.kind == b.kind);
        if let Some(last) = new.last().map(|c| c.created_at.clone()) {
            if last > cursor.through {
                cursor.through = last.clone();
                cursor.ids.clear();
            }
            cursor.ids.extend(new.iter().filter(|c| c.created_at == last).map(|c| c.id.clone()));
        }
        new.retain(|c| !is_claude(&c.body) && !f.posted.contains(&c.url));
        new
    })
}

// ---- Replies ----------------------------------------------------------------------------

/// What every reply starts with: who wrote it, and for whom.
pub fn label(viewer: Option<&str>) -> String {
    match viewer {
        Some(v) => format!("{MARKER}\n🤖 **Claude**, replying for {v} from Docket:\n\n"),
        None => format!("{MARKER}\n🤖 **Claude**, replying from Docket:\n\n"),
    }
}

/// `reply_pr_comment`: post `body` under [`label`] on pull request `url`, one of `mine` (the item's),
/// as a reply to inline comment `in_reply_to`, or as a conversation comment. Returns the reply's URL.
pub fn reply(tools: &Tools, store: &Store, slug: &str, mine: &[String], url: &str, in_reply_to: Option<&str>, body: &str) -> Result<String, String> {
    let url = canonical(url);
    let r = parse_url(&url).ok_or_else(|| format!("`{url}` isn't a GitHub pull request"))?;
    if !mine.iter().any(|m| canonical(m) == url) {
        return Err(format!("{url} isn't one of this item's pull requests: report it with report_prs first"));
    }
    if body.trim().is_empty() {
        return Err("say something: `body` is empty".into());
    }
    let dir = store.root.clone();
    let gh = |args: &[&str]| crate::worktree::run_for(tools, &dir, "gh", args, TIMEOUT);
    let viewer = gh(&["api", "user", "--jq", ".login"]).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let text = format!("body={}{}", label(viewer.as_deref()), body.trim());
    let path = match in_reply_to {
        Some(id) => {
            if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
                return Err(format!("`in_reply_to` must be an inline comment's number, not `{id}`"));
            }
            format!("repos/{}/pulls/{}/comments/{id}/replies", r.repo, r.number)
        }
        None => format!("repos/{}/issues/{}/comments", r.repo, r.number),
    };
    let posted = gh(&["api", "-X", "POST", &path, "-f", &text, "--jq", ".html_url"])?.trim().to_string();
    update(store, slug, |f| {
        f.posted.push(posted.clone());
        let extra = f.posted.len().saturating_sub(POSTED_KEEP);
        f.posted.drain(..extra);
    })?;
    Ok(posted)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    const SLUG: &str = "manual-0123456789ab";

    fn store() -> (tempfile::TempDir, Store) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("docket"));
        store.init().unwrap();
        fs::create_dir_all(store.item_dir(SLUG)).unwrap();
        (t, store)
    }

    fn on() -> OnPr {
        OnPr { repo: "o/n".into(), number: 12, url: "https://github.com/o/n/pull/12".into(), title: "T".into() }
    }

    #[test]
    fn pull_request_urls_are_read_and_written_one_way() {
        assert_eq!(parse_url("https://github.com/o/n-1/pull/12"), Some(PrRef { repo: "o/n-1".into(), number: 12 }));
        assert_eq!(parse_url("https://github.com/o/n/pull/12/files#r1").unwrap().number, 12);
        assert_eq!(parse_url("https://github.com/o/n/issues/12"), None);
        assert_eq!(parse_url("https://gitlab.com/o/n/pull/12"), None);
        assert_eq!(canonical("https://github.com/o/n/pull/12/files"), "https://github.com/o/n/pull/12");
        assert_eq!(canonical(" https://git.example/x/1 "), "https://git.example/x/1");
    }

    #[test]
    fn reporting_adds_and_retitles_and_never_removes() {
        let (_t, store) = store();
        report(&store, SLUG, &[("https://github.com/o/n/pull/1".into(), "One".into()), ("https://github.com/o/n/pull/2/files".into(), "Two".into())], "t1").unwrap();
        let all = report(&store, SLUG, &[("https://github.com/o/n/pull/1".into(), "One, renamed".into())], "t2").unwrap();
        assert_eq!(all.iter().map(|p| (p.url.as_str(), p.title.as_str(), p.reported_at.as_str())).collect::<Vec<_>>(), [
            ("https://github.com/o/n/pull/1", "One, renamed", "t1"),
            ("https://github.com/o/n/pull/2", "Two", "t1"),
        ]);
        assert!(report(&store, SLUG, &[("o/n#3".into(), "x".into())], "t3").unwrap_err().contains("isn't a link"));
        assert!(report(&store, SLUG, &[], "t3").is_err());
        assert_eq!(as_data(&store, SLUG), json!([{ "url": "https://github.com/o/n/pull/1", "title": "One, renamed" }, { "url": "https://github.com/o/n/pull/2", "title": "Two" }]));
    }

    #[test]
    fn comments_are_read_from_gh() {
        let view = json!({
            "reviews": [
                { "id": "R1", "author": { "login": "rev" }, "body": "Needs work", "state": "CHANGES_REQUESTED", "submittedAt": "2027-01-01T10:00:00Z" },
                { "id": "R2", "author": { "login": "rev" }, "body": "", "state": "APPROVED", "submittedAt": "2027-01-01T10:01:00Z" },
            ],
            "comments": [{ "id": "IC1", "author": { "login": "me" }, "body": "Why?", "createdAt": "2027-01-01T10:02:00Z", "url": "https://github.com/o/n/pull/12#issuecomment-1" }],
        });
        let c = from_view(&on(), &view);
        assert_eq!(c.iter().map(|c| (c.kind, c.id.as_str())).collect::<Vec<_>>(), [("review", "R1"), ("conversation", "IC1")], "an empty approval isn't a comment");
        assert_eq!(c[0].state.as_deref(), Some("changes_requested"));
        let api = json!([{ "id": 77, "user": { "login": "rev" }, "body": "off by one", "path": "src/a.rs", "line": null, "original_line": 9, "diff_hunk": "@@ x", "in_reply_to_id": 70, "html_url": "https://github.com/o/n/pull/12#discussion_r77", "created_at": "2027-01-01T10:03:00Z" }]);
        let i = &from_api(&on(), &api)[0];
        assert_eq!((i.kind, i.id.as_str(), i.path.as_deref(), i.line, i.in_reply_to.as_deref()), ("inline", "77", Some("src/a.rs"), Some(9), Some("70")));
    }

    fn c(id: &str, at: &str, body: &str) -> PrComment {
        PrComment { pr: on(), id: id.into(), kind: "inline", body: body.into(), url: format!("https://github.com/o/n/pull/12#discussion_r{id}"), created_at: at.into(), ..Default::default() }
    }

    #[test]
    fn each_comment_is_delivered_once_and_never_claudes_own() {
        let (_t, store) = store();
        let url = "https://github.com/o/n/pull/12";
        report(&store, SLUG, &[(url.into(), "T".into())], "2027-01-01T10:00:00Z").unwrap();
        let before = c("1", "2027-01-01T09:00:00Z", "old");
        let ids = |v: Vec<PrComment>| v.into_iter().map(|c| c.id).collect::<Vec<_>>();
        // Only what came after the report.
        let got = take_new(&store, SLUG, url, vec![before.clone(), c("3", "2027-01-01T11:00:00Z", "b"), c("2", "2027-01-01T11:00:00Z", "a")], "now").unwrap();
        assert_eq!(ids(got), ["2", "3"], "oldest first");
        // A second read: nothing new; then one more at the same second as the last.
        assert!(take_new(&store, SLUG, url, vec![before.clone(), c("2", "2027-01-01T11:00:00Z", "a"), c("3", "2027-01-01T11:00:00Z", "b")], "now").unwrap().is_empty());
        assert_eq!(ids(take_new(&store, SLUG, url, vec![c("4", "2027-01-01T11:00:00Z", "c")], "now").unwrap()), ["4"]);
        // Claude's replies: by the marker, and by what Docket posted.
        let mut f = read(&store, SLUG);
        f.posted.push(c("6", "", "").url);
        write(&store, SLUG, &f).unwrap();
        let got = take_new(&store, SLUG, url, vec![c("5", "2027-01-01T12:00:00Z", &format!("{MARKER}\nhi")), c("6", "2027-01-01T12:01:00Z", "plain"), c("7", "2027-01-01T12:02:00Z", "you")], "now").unwrap();
        assert_eq!(ids(got), ["7"]);
        // A pull request never reported starts now.
        let other = "https://github.com/o/n/pull/13";
        assert!(take_new(&store, SLUG, other, vec![c("8", "2027-01-01T12:00:00Z", "x")], "2027-01-02T00:00:00Z").unwrap().is_empty());
    }

    #[test]
    fn a_reply_is_labeled_and_only_goes_on_the_items_pull_requests() {
        let (t, store) = store();
        let bin = t.path().join("bin");
        fs::create_dir_all(&bin).unwrap();
        let gh = r#"#!/bin/sh
d="$(dirname "$0")"
for a in "$@"; do printf '%s\n' "$a" >> "$d/gh.args"; done
echo "--" >> "$d/gh.args"
case "$1 $2" in
  "api user") echo me ;;
  "api -X") case "$4" in *replies) echo "https://github.com/o/n/pull/12#discussion_r90" ;; *) echo "https://github.com/o/n/pull/12#issuecomment-91" ;; esac ;;
  *) exit 1 ;;
esac
"#;
        fs::write(bin.join("gh"), gh).unwrap();
        fs::set_permissions(bin.join("gh"), fs::Permissions::from_mode(0o755)).unwrap();
        let tools = Tools { path: format!("{}:{}", bin.display(), Tools::current().path) };
        let mine = vec!["https://github.com/o/n/pull/12".to_string()];

        let u = reply(&tools, &store, SLUG, &mine, "https://github.com/o/n/pull/12/files", Some("77"), "Fixed in abc.").unwrap();
        assert_eq!(u, "https://github.com/o/n/pull/12#discussion_r90");
        let args = fs::read_to_string(bin.join("gh.args")).unwrap();
        assert!(args.contains("repos/o/n/pulls/12/comments/77/replies"), "{args}");
        assert!(args.contains(&format!("body={MARKER}\n🤖 **Claude**, replying for me from Docket:\n\nFixed in abc.")), "{args}");
        assert!(!args.contains("merge"), "a reply only comments");
        reply(&tools, &store, SLUG, &mine, "https://github.com/o/n/pull/12", None, "Thanks").unwrap();
        assert!(fs::read_to_string(bin.join("gh.args")).unwrap().contains("repos/o/n/issues/12/comments"));
        assert_eq!(read(&store, SLUG).posted, ["https://github.com/o/n/pull/12#discussion_r90", "https://github.com/o/n/pull/12#issuecomment-91"]);

        assert!(reply(&tools, &store, SLUG, &mine, "https://github.com/o/n/pull/13", None, "x").unwrap_err().contains("isn't one of this item's"));
        assert!(reply(&tools, &store, SLUG, &mine, "https://github.com/o/n/pull/12", Some("77; rm"), "x").is_err());
        assert!(reply(&tools, &store, SLUG, &mine, "https://github.com/o/n/pull/12", None, " ").is_err());
    }
}
