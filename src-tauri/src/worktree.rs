//! Where an item is worked in: a git worktree of its workspace's folder, or the folder itself.
//!
//! A workspace is a folder the user already has. [`prepare`] gives an item its own copy of it with the
//! user's `git`, so items don't get in each other's way or touch the user's checkout:
//!
//! - **A git repo:** a worktree at `workspaces/<workspace>/worktrees/<item>`, detached at the remote's
//!   default branch (at `HEAD` when there's no remote), after a fetch. An item with a `pr` tag whose
//!   `repo` tag is one of the folder's remotes gets that pull request's branch instead, through `gh`.
//!   git refuses a branch that's checked out somewhere else, usually in the user's own checkout; then
//!   the worktree is detached at the pull request's latest commit, and Claude is told.
//! - **A folder inside a repo:** a worktree of the whole repo; Claude is told which folder in it.
//! - **No repo, or nothing of the folder committed:** the folder itself, shared by every item.
//!
//! [`release`] takes the worktree back when the item's session ends. Commits stay in the user's repo, and
//! `code.rs` keeps watching the branch.
//!
//! # Rules
//!
//! - **Only what's under Docket's own `worktrees/` is ever deleted.** An item in a plain folder has the
//!   user's folder in its `dirs`, so [`release`] works out the path itself and never deletes what the
//!   item's record says.
//! - git runs in the user's folder, not in an item's worktree once a session has had it: the session
//!   can write the worktree's `.git` file, and git run there outside the sandbox could be pointed at a
//!   config that runs programs.
//! - The user's repo is theirs: a fetch doesn't prune, and `git worktree prune`, which would also forget
//!   the user's own worktrees on a disk that isn't mounted, isn't used.
use crate::docket::Prepared;
use crate::plugin::valid_id;
use crate::source::{Limits, SourceError, run_command};
use crate::store::{ItemRecord, Store, WorkspaceRecord};
use crate::tools::Tools;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The items' worktrees, in a workspace's folder.
pub const DIR: &str = "worktrees";

/// For a git or gh command; a fetch or a checkout of a big repo is slow.
const TIMEOUT: Duration = Duration::from_secs(5 * 60);

/// The git repo a folder is in.
#[derive(Debug, Clone, PartialEq)]
pub struct Repo {
    pub root: PathBuf,
    /// The folder's path in the repo; empty when it's the root.
    pub sub: PathBuf,
}

/// Run `prog` in `dir`; the error is what it said.
fn run(tools: &Tools, dir: &Path, prog: &str, args: &[&str]) -> Result<String, String> {
    run_for(tools, dir, prog, args, TIMEOUT)
}

/// [`run`] with its own timeout.
pub(crate) fn run_for(tools: &Tools, dir: &Path, prog: &str, args: &[&str], timeout: Duration) -> Result<String, String> {
    let mut c = tools.cmd(prog);
    // No password prompts, which nobody would see, and messages in English, which are matched below.
    c.args(args).current_dir(dir).env("GIT_TERMINAL_PROMPT", "0").env("GH_PROMPT_DISABLED", "1").env("LC_ALL", "en_US.UTF-8");
    for v in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"] {
        c.env_remove(v);
    }
    let name = format!("{prog} {}", args.iter().take(2).copied().collect::<Vec<_>>().join(" "));
    match run_command(c, &name, None, Limits { timeout, ..Limits::default() }) {
        Ok(out) => Ok(out.trim_end_matches('\n').to_string()),
        Err(SourceError::Exit { stderr, .. }) => Err(format!("{name}: {stderr}")),
        Err(e) => Err(format!("{name}: {e}")),
    }
}

/// The repo `folder` is in, if git can make worktrees with the folder in them: something in it has to
/// be committed. An error when git can't say, so a broken repo is never mistaken for a plain folder.
pub fn repo(tools: &Tools, folder: &Path) -> Result<Option<Repo>, String> {
    if !folder.is_dir() {
        return Err(format!("the folder {} isn't there", folder.display()));
    }
    let root = match run(tools, folder, "git", &["rev-parse", "--show-toplevel"]) {
        Ok(r) => PathBuf::from(r),
        Err(e) if e.contains("not a git repository") => return Ok(None),
        Err(e) => return Err(e),
    };
    if run(tools, folder, "git", &["rev-parse", "-q", "--verify", "HEAD:./"]).is_err() {
        return Ok(None);
    }
    let sub = PathBuf::from(run(tools, folder, "git", &["rev-parse", "--show-prefix"])?);
    Ok(Some(Repo { root, sub }))
}

/// Where item `slug`'s worktree goes in workspace `ws`, always inside Docket's folder.
pub fn path(store: &Store, ws: &str, slug: &str) -> Result<PathBuf, String> {
    crate::app::check_slug(slug)?;
    if !valid_id(ws) {
        return Err(format!("invalid name `{ws}`"));
    }
    Ok(store.workspace_dir(ws).join(DIR).join(slug))
}

/// `owner/name` in lowercase, from `owner/name` or a clone URL.
pub(crate) fn repo_key(repo: &str) -> String {
    let r = repo.trim().trim_end_matches('/');
    let r = r.strip_suffix(".git").unwrap_or(r);
    let parts: Vec<&str> = r.split(['/', ':']).collect();
    parts[parts.len().saturating_sub(2)..].join("/").to_lowercase()
}

/// The repo's remotes, as (name, URL).
pub(crate) fn remotes(tools: &Tools, repo: &Repo) -> Vec<(String, String)> {
    let out = run(tools, &repo.root, "git", &["remote", "-v"]).unwrap_or_default();
    let fetch = out.lines().filter_map(|l| l.strip_suffix(" (fetch)")?.split_once('\t'));
    fetch.map(|(n, u)| (n.to_string(), u.to_string())).collect()
}

/// What git says is checked out in worktree `wt`: a branch, or the commit it's detached at. `None` when
/// it isn't one of the repo's worktrees.
pub(crate) fn checked_out(tools: &Tools, repo: &Repo, wt: &Path) -> Option<Result<String, String>> {
    let wt = wt.canonicalize().ok()?;
    let list = run(tools, &repo.root, "git", &["worktree", "list", "--porcelain"]).ok()?;
    let mine = list.split("\n\n").find(|b| b.lines().any(|l| l.strip_prefix("worktree ").is_some_and(|p| Path::new(p) == wt)))?;
    let line = |key: &str| mine.lines().find_map(|l| l.strip_prefix(key));
    Some(match line("branch refs/heads/") {
        Some(b) => Ok(b.to_string()),
        None => Err(line("HEAD ").unwrap_or("").chars().take(9).collect()),
    })
}

/// Give `item` its directory in workspace `rec`: see the module doc. A worktree it still has is used
/// as it is.
pub fn prepare(tools: &Tools, store: &Store, rec: &WorkspaceRecord, item: &ItemRecord) -> Result<Prepared, String> {
    let done = |dir: PathBuf, context: String| Prepared { plugin: rec.name.clone(), dirs: vec![dir], context: Some(context) };
    let Some(repo) = repo(tools, &rec.folder)? else {
        let dir = rec.folder.canonicalize().map_err(|e| e.to_string())?;
        let context = format!(
            "This workspace is the folder {}. It has no git history to make a separate copy from, so work in it \
             directly; other items may be worked on in it too. Read its CLAUDE.md and AGENTS.md, if present, before \
             changing anything.",
            dir.display()
        );
        return Ok(done(dir, context));
    };
    let wt = path(store, &rec.name, &item.slug)?;
    let mut notes = Vec::new();
    if checked_out(tools, &repo, &wt).is_none() || !wt.join(".git").exists() {
        // Left by a cleanup that didn't finish.
        delete(store, rec, &wt)?;
        notes = add(tools, &repo, &wt, item).inspect_err(|_| {
            // Half made: the next start begins again.
            let _ = release(tools, store, rec, &item.slug);
        })?;
    }
    let wt = wt.canonicalize().map_err(|e| format!("{}: {e}", wt.display()))?;
    let on = match checked_out(tools, &repo, &wt) {
        Some(Ok(branch)) => format!("branch {branch}"),
        Some(Err(head)) => format!("a detached HEAD at {head}"),
        None => return Err(format!("git has no worktree at {}", wt.display())),
    };
    let mut context = format!("Git worktree of {} for this item, on {on}. Make code changes there.", repo.root.display());
    if !repo.sub.as_os_str().is_empty() {
        context.push_str(&format!(" The workspace is the folder `{}` in it: work there unless the item needs more.", repo.sub.display()));
    }
    for n in notes {
        context.push(' ');
        context.push_str(&n);
    }
    context.push_str(" Read its CLAUDE.md and AGENTS.md, if present, before changing code.");
    Ok(done(wt, context))
}

/// The remote items start from and push to: `origin`, else the first.
pub(crate) fn main_remote(remotes: &[(String, String)]) -> Option<&str> {
    remotes.iter().find(|(n, _)| n == "origin").or(remotes.first()).map(|(n, _)| n.as_str())
}

/// The remote's default branch as git last fetched it (`origin/HEAD`, else `main`, else `master`).
pub(crate) fn base_ref(tools: &Tools, repo: &Repo, remote: &str) -> Option<String> {
    let known = |b: &String| run(tools, &repo.root, "git", &["rev-parse", "-q", "--verify", &format!("refs/remotes/{b}^{{commit}}")]).is_ok();
    ["HEAD", "main", "master"].map(|b| format!("{remote}/{b}")).into_iter().find(known)
}

/// Make the worktree. Returns what Claude should know about how it came out.
fn add(tools: &Tools, repo: &Repo, wt: &Path, item: &ItemRecord) -> Result<Vec<String>, String> {
    let git = |args: &[&str]| run(tools, &repo.root, "git", args);
    let mut notes = Vec::new();
    let remotes = remotes(tools, repo);
    let main = main_remote(&remotes);
    let mut base = "HEAD".to_string();
    if let Some(r) = main {
        if let Err(e) = git(&["fetch", r]) {
            notes.push(format!("Fetching {r} failed, so it starts from what was last fetched ({e})."));
        }
        base = base_ref(tools, repo, r).unwrap_or(base);
    }
    if let Some(d) = wt.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    // --force: git may still have the path on record from a worktree whose folder has gone.
    git(&["worktree", "add", "--force", "--detach", &wt.to_string_lossy(), &base])?;

    let tags = item.effective_tags();
    let pr = tags.get("pr").map(|p| p.trim()).filter(|p| !p.is_empty() && p.bytes().all(|c| c.is_ascii_digit()));
    let theirs = tags.get("repo").map(|r| repo_key(r)).unwrap_or_default();
    let Some((pr, (remote, _))) = pr.zip(remotes.iter().find(|(_, url)| repo_key(url) == theirs)) else { return Ok(notes) };
    if let Err(e) = run(tools, wt, "gh", &["pr", "checkout", pr, "--repo", &theirs]) {
        // How git says that a branch is checked out in another worktree, when it's switched to and fetched into.
        let in_use = ["already used by worktree", "is already checked out at", "refusing to fetch into"].iter().any(|m| e.contains(m));
        if !in_use {
            return Err(e);
        }
        run(tools, wt, "git", &["fetch", remote, &format!("refs/pull/{pr}/head")])?;
        run(tools, wt, "git", &["checkout", "--detach", "FETCH_HEAD"])?;
        notes.push(format!(
            "The branch of pull request #{pr} is checked out somewhere else, and git allows a branch in one place at a \
             time, so this is its latest commit without the branch. To add to the pull request, commit here and push \
             with `git push <remote> HEAD:<its branch>`, once the user agrees."
        ));
    }
    Ok(notes)
}

/// Remove item `slug`'s worktree from workspace `rec`, with anything not committed in it. Nothing to do
/// when it has none, as in a plain folder.
pub fn release(tools: &Tools, store: &Store, rec: &WorkspaceRecord, slug: &str) -> Result<(), String> {
    let wt = path(store, &rec.name, slug)?;
    if fs::symlink_metadata(&wt).is_err() {
        return Ok(());
    }
    let forget = || rec.folder.is_dir().then(|| run(tools, &rec.folder, "git", &["worktree", "remove", "--force", &wt.to_string_lossy()]));
    forget();
    if fs::symlink_metadata(&wt).is_ok() {
        // git couldn't, such as when the user's folder has moved.
        delete(store, rec, &wt)?;
        forget();
    }
    Ok(())
}

/// Delete a worktree's folder, once it's certain that it's in Docket's own.
fn delete(store: &Store, rec: &WorkspaceRecord, wt: &Path) -> Result<(), String> {
    if fs::symlink_metadata(wt).is_err() {
        return Ok(());
    }
    let own = store.workspace_dir(&rec.name).canonicalize().map_err(|e| e.to_string())?.join(DIR);
    let parent = wt.parent().and_then(|p| p.canonicalize().ok());
    if parent.as_deref() != Some(own.as_path()) || wt.file_name().is_none() {
        return Err(format!("{} isn't in {}, so it stays", wt.display(), own.display()));
    }
    fs::remove_dir_all(wt).map_err(|e| format!("{}: {e}", wt.display()))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::docket::tests::sample_item;
    use std::os::unix::fs::PermissionsExt;

    pub(crate) fn git(dir: &Path, args: &[&str]) -> String {
        let who = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "protocol.file.allow=always"];
        let out = std::process::Command::new("git").current_dir(dir).args(who).args(args).output().unwrap();
        assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stdout).unwrap().trim().to_string()
    }

    /// A git repo at `dir` with a commit.
    pub(crate) fn repo_at(dir: &Path) {
        fs::create_dir_all(dir.join("app")).unwrap();
        git(dir, &["init", "-q", "-b", "main"]);
        fs::write(dir.join("a.txt"), "one\n").unwrap();
        fs::write(dir.join("app/b.txt"), "two\n").unwrap();
        git(dir, &["add", "."]);
        git(dir, &["commit", "-qm", "one"]);
    }

    struct Fix {
        t: tempfile::TempDir,
        store: Store,
        tools: Tools,
        rec: WorkspaceRecord,
    }

    impl Fix {
        fn at(&self, p: &str) -> PathBuf {
            self.t.path().canonicalize().unwrap().join(p)
        }
        fn prepare(&self, slug: &str) -> Result<Prepared, String> {
            prepare(&self.tools, &self.store, &self.rec, &item(slug, &[]))
        }
    }

    fn item(slug: &str, tags: &[(&str, &str)]) -> ItemRecord {
        let mut i = sample_item(slug);
        i.user_tags.clear();
        i.tags = tags.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        i
    }

    /// `origin/o/n.git`, a clone of it at `code` (the workspace's folder) on a branch of the user's with
    /// a change they haven't committed, and pull request 7 from branch `fix`. `gh pr checkout` fetches
    /// and switches to the branch, as the real one does.
    fn setup() -> Fix {
        let t = tempfile::tempdir().unwrap();
        let base = t.path().canonicalize().unwrap();
        let seed = base.join("seed");
        repo_at(&seed);
        git(&seed, &["checkout", "-qb", "fix"]);
        fs::write(seed.join("a.txt"), "fixed\n").unwrap();
        git(&seed, &["commit", "-qam", "fix"]);
        git(&seed, &["update-ref", "refs/pull/7/head", "HEAD"]);
        git(&seed, &["checkout", "-q", "main"]);
        fs::create_dir_all(base.join("origin/o")).unwrap();
        git(&base, &["clone", "-q", "--mirror", "seed", "origin/o/n.git"]);
        git(&base, &["clone", "-q", "origin/o/n.git", "code"]);
        let code = base.join("code");
        git(&code, &["checkout", "-qb", "mine"]);
        fs::write(code.join("a.txt"), "half done\n").unwrap();

        let bin = base.join("bin");
        fs::create_dir_all(&bin).unwrap();
        let gh = "#!/bin/sh\necho \"$@\" >> \"$(dirname \"$0\")/gh.log\"\n[ -f \"$(dirname \"$0\")/gh.fail\" ] && { echo 'no such pull request' >&2; exit 1; }\n\
                  git fetch -q origin refs/heads/fix:refs/remotes/origin/fix || exit 1\ngit checkout -q fix\n";
        fs::write(bin.join("gh"), gh).unwrap();
        fs::set_permissions(bin.join("gh"), fs::Permissions::from_mode(0o755)).unwrap();
        let tools = Tools { path: format!("{}:{}", bin.display(), Tools::current().path) };
        let store = Store::new(base.join("docket"));
        store.init().unwrap();
        let rec = crate::workspace::create(&store, "code", &code).unwrap();
        Fix { t, store, tools, rec }
    }

    const PR: &[(&str, &str)] = &[("repo", "O/N"), ("pr", "7")];

    #[test]
    fn each_item_gets_a_worktree_and_the_users_checkout_stays_as_it_is() {
        let f = setup();
        let code = f.at("code");
        let state = || (git(&code, &["status", "--porcelain", "--ignored"]), git(&code, &["branch", "--show-current"]), git(&code, &["rev-parse", "HEAD"]));
        let before = state();
        // Something new on the remote's default branch: it's fetched.
        fs::write(f.at("seed/new.txt"), "x").unwrap();
        git(&f.at("seed"), &["add", "."]);
        git(&f.at("seed"), &["commit", "-qm", "two"]);
        git(&f.at("seed"), &["push", "-q", f.at("origin/o/n.git").to_str().unwrap(), "main"]);

        let (a, b) = (f.prepare("a-1").unwrap(), f.prepare("a-2").unwrap());
        assert_eq!(a.dirs, [f.at("docket/workspaces/code/worktrees/a-1")]);
        assert_ne!(a.dirs, b.dirs);
        assert!(a.dirs[0].join("new.txt").exists(), "at the remote's default branch, not the user's");
        assert_eq!(fs::read_to_string(a.dirs[0].join("a.txt")).unwrap(), "one\n");
        assert!(a.context.unwrap().contains("a detached HEAD at "));
        assert_eq!(state(), before);

        // What's in it is there the next time, on the branch the session made.
        fs::write(a.dirs[0].join("wip"), "x").unwrap();
        git(&a.dirs[0], &["checkout", "-qb", "work"]);
        let again = f.prepare("a-1").unwrap();
        assert!(again.dirs[0].join("wip").exists() && again.context.unwrap().contains("on branch work."));

        git(&a.dirs[0], &["add", "."]);
        git(&a.dirs[0], &["commit", "-qm", "work"]);
        release(&f.tools, &f.store, &f.rec, "a-1").unwrap();
        assert!(!a.dirs[0].exists() && b.dirs[0].exists());
        assert_eq!(git(&code, &["log", "-1", "--format=%s", "work"]), "work", "its commits stay");
        assert_eq!(git(&code, &["worktree", "list"]).lines().count(), 2);
        assert_eq!(state(), before);
        release(&f.tools, &f.store, &f.rec, "a-1").unwrap();
    }

    #[test]
    fn a_pull_request_of_this_repo_starts_on_its_branch() {
        let f = setup();
        let p = prepare(&f.tools, &f.store, &f.rec, &item("a-1", PR)).unwrap();
        assert!(p.context.unwrap().contains("on branch fix."));
        assert_eq!(fs::read_to_string(p.dirs[0].join("a.txt")).unwrap(), "fixed\n");
        assert_eq!(fs::read_to_string(f.at("bin/gh.log")).unwrap(), "pr checkout 7 --repo o/n\n");
        // Another repo's, or a tag that's no number: the default branch.
        for (slug, tags) in [("a-2", [("repo", "o/other"), ("pr", "7")]), ("a-3", [("repo", "o/n"), ("pr", "--help")])] {
            let p = prepare(&f.tools, &f.store, &f.rec, &item(slug, &tags)).unwrap();
            assert!(p.context.unwrap().contains("detached HEAD"));
        }
        assert_eq!(fs::read_to_string(f.at("bin/gh.log")).unwrap().lines().count(), 1);
    }

    #[test]
    fn a_pull_request_whose_branch_is_in_use_starts_at_its_latest_commit() {
        let f = setup();
        git(&f.at("code"), &["checkout", "-qf", "fix"]);
        let p = prepare(&f.tools, &f.store, &f.rec, &item("a-1", PR)).unwrap();
        let c = p.context.unwrap();
        assert!(c.contains("a detached HEAD at") && c.contains("pull request #7 is checked out somewhere else"), "{c}");
        assert_eq!(fs::read_to_string(p.dirs[0].join("a.txt")).unwrap(), "fixed\n");
        assert_eq!(git(&f.at("code"), &["branch", "--show-current"]), "fix");
    }

    #[test]
    fn a_failed_start_leaves_nothing_behind() {
        let f = setup();
        fs::write(f.at("bin/gh.fail"), "").unwrap();
        let e = prepare(&f.tools, &f.store, &f.rec, &item("a-1", PR)).unwrap_err();
        assert!(e.contains("no such pull request"), "{e}");
        assert!(!f.at("docket/workspaces/code/worktrees/a-1").exists());
        assert_eq!(git(&f.at("code"), &["worktree", "list"]).lines().count(), 1);
        fs::remove_file(f.at("bin/gh.fail")).unwrap();
        assert!(prepare(&f.tools, &f.store, &f.rec, &item("a-1", PR)).is_ok());
    }

    #[test]
    fn a_folder_that_went_missing_is_made_again() {
        let f = setup();
        let p = f.prepare("a-1").unwrap();
        fs::remove_dir_all(&p.dirs[0]).unwrap();
        assert!(f.prepare("a-1").unwrap().dirs[0].join("a.txt").exists(), "git still had it on record");
        // Half deleted.
        fs::remove_file(p.dirs[0].join(".git")).unwrap();
        assert!(f.prepare("a-1").unwrap().dirs[0].join(".git").exists());
    }

    #[test]
    fn without_a_remote_it_starts_from_the_folders_commit() {
        let mut f = setup();
        repo_at(&f.at("local"));
        f.rec.folder = f.at("local");
        let p = f.prepare("a-1").unwrap();
        assert_eq!(git(&p.dirs[0], &["rev-parse", "HEAD"]), git(&f.at("local"), &["rev-parse", "HEAD"]));
        // A remote that can't be reached: what's there, and Claude knows.
        f.rec.folder = f.at("code");
        fs::rename(f.at("origin"), f.at("gone")).unwrap();
        assert!(f.prepare("a-2").unwrap().context.unwrap().contains("Fetching origin failed"));
    }

    #[test]
    fn a_folder_in_a_repo_gets_the_whole_repo() {
        let mut f = setup();
        f.rec.folder = f.at("code/app");
        let p = f.prepare("a-1").unwrap();
        assert!(p.dirs[0].join("a.txt").exists() && p.dirs[0].join("app/b.txt").exists());
        assert!(p.context.unwrap().contains("the folder `app/` in it"));
        // One git doesn't track wouldn't be in a worktree.
        fs::create_dir(f.at("code/untracked")).unwrap();
        f.rec.folder = f.at("code/untracked");
        assert_eq!(f.prepare("a-2").unwrap().dirs, [f.at("code/untracked")]);
    }

    #[test]
    fn a_plain_folder_is_worked_in_directly_and_never_deleted() {
        let mut f = setup();
        let plain = f.at("plain");
        fs::create_dir(&plain).unwrap();
        fs::write(plain.join("notes.txt"), "mine").unwrap();
        f.rec.folder = plain.clone();
        let p = f.prepare("a-1").unwrap();
        assert_eq!(p.dirs, [plain.clone()]);
        assert!(p.context.unwrap().contains("work in it directly"));
        release(&f.tools, &f.store, &f.rec, "a-1").unwrap();
        assert_eq!(fs::read_to_string(plain.join("notes.txt")).unwrap(), "mine");

        // Not even through a link in Docket's folder, or a name that leads out of it.
        let own = f.store.workspace_dir("code").join(DIR);
        fs::create_dir_all(&own).unwrap();
        std::os::unix::fs::symlink(&plain, own.join("a-1")).unwrap();
        release(&f.tools, &f.store, &f.rec, "a-1").unwrap();
        assert!(!own.join("a-1").exists());
        fs::remove_dir(&own).unwrap();
        std::os::unix::fs::symlink(f.at(""), &own).unwrap();
        assert!(release(&f.tools, &f.store, &f.rec, "plain").unwrap_err().contains("so it stays"));
        assert!(release(&f.tools, &f.store, &f.rec, "../../../plain").is_err());
        assert_eq!(fs::read_to_string(plain.join("notes.txt")).unwrap(), "mine");
        f.rec.folder = f.at("nowhere");
        assert!(f.prepare("a-2").unwrap_err().contains("isn't there"));
    }

    #[test]
    fn repos_are_matched_however_they_are_written() {
        for r in ["O/N", "https://github.com/o/n.git", "git@github.com:o/n.git", "ssh://git@github.com/o/n/", "o/n"] {
            assert_eq!(repo_key(r), "o/n", "{r}");
        }
    }
}
