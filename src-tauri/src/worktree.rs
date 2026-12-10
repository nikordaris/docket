//! A git worktree per item that has a `repo` tag, checked out to its PR when it has a `pr` tag.
use crate::store::Store;
use crate::tools::Tools;
use std::path::PathBuf;

#[derive(Debug, thiserror::Error, PartialEq)]
pub enum WorktreeError {
    #[error("repo `{0}` is not mapped to a local clone; add it under Settings → Repos")]
    UnmappedRepo(String),
    #[error("mapped clone for `{repo}` not found at {path}")]
    MissingClone { repo: String, path: String },
    #[error("the PR branch is already checked out in another worktree: {0}")]
    BranchCheckedOut(String),
    #[error("git: {0}")]
    Git(String),
    #[error("gh pr checkout: {0}")]
    Gh(String),
}

fn run(mut c: std::process::Command) -> Result<String, String> {
    match c.output() {
        Ok(o) if o.status.success() => Ok(String::from_utf8_lossy(&o.stdout).into_owned()),
        Ok(o) => Err(String::from_utf8_lossy(&o.stderr).trim().to_string()),
        Err(e) => Err(e.to_string()),
    }
}

fn is_branch_in_use(stderr: &str) -> bool {
    stderr.contains("already used by worktree") || stderr.contains("is already checked out at")
}

/// Create (or reuse) `worktrees/<slug>` for `repo`, on `pr` when given.
pub fn ensure(store: &Store, tools: &Tools, slug: &str, repo: &str, pr: Option<&str>) -> Result<PathBuf, WorktreeError> {
    let config = store.config().map_err(|e| WorktreeError::Git(e.to_string()))?;
    let clone = config.repos.get(repo).ok_or_else(|| WorktreeError::UnmappedRepo(repo.into()))?;
    let clone = PathBuf::from(shellexpand_home(clone));
    if !clone.join(".git").exists() {
        return Err(WorktreeError::MissingClone { repo: repo.into(), path: clone.display().to_string() });
    }
    let wt = store.worktree_dir(slug);
    if wt.join(".git").exists() {
        return Ok(wt);
    }
    std::fs::create_dir_all(wt.parent().unwrap()).map_err(|e| WorktreeError::Git(e.to_string()))?;
    let mut add = tools.cmd("git");
    add.arg("-C").arg(&clone).args(["worktree", "add", "--detach"]).arg(&wt);
    run(add).map_err(WorktreeError::Git)?;

    if let Some(pr) = pr {
        let mut co = tools.cmd("gh");
        co.current_dir(&wt).args(["pr", "checkout", pr]);
        if let Err(e) = run(co) {
            // Remove the half-made worktree so the next open tries again from scratch.
            let mut rm = tools.cmd("git");
            rm.arg("-C").arg(&clone).args(["worktree", "remove", "--force"]).arg(&wt);
            let _ = run(rm);
            return Err(if is_branch_in_use(&e) { WorktreeError::BranchCheckedOut(e) } else { WorktreeError::Gh(e) });
        }
    }
    Ok(wt)
}

fn shellexpand_home(p: &str) -> String {
    match (p.strip_prefix("~/"), dirs::home_dir()) {
        (Some(rest), Some(h)) => h.join(rest).display().to_string(),
        _ => p.to_string(),
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::store::Config;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;
    use std::process::Command;

    pub fn git(dir: &Path, args: &[&str]) {
        let o = Command::new("git").arg("-C").arg(dir).args(args).output().unwrap();
        assert!(o.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&o.stderr));
    }

    /// A clone with one commit on `main` and a `feature` branch, mapped as `o/n`.
    pub fn repo_store(t: &Path) -> (Store, PathBuf) {
        let clone = t.join("clone");
        fs::create_dir_all(&clone).unwrap();
        git(&clone, &["init", "-q", "-b", "main"]);
        git(&clone, &["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init"]);
        git(&clone, &["branch", "feature"]);
        let store = Store::new(t.join("dk"));
        store.init().unwrap();
        let mut c = Config::default();
        c.repos.insert("o/n".into(), clone.display().to_string());
        store.save_config(&c).unwrap();
        (store, clone)
    }

    /// A fake `gh` whose `pr checkout` does `git checkout feature`, like the real one does.
    pub fn fake_gh_tools(t: &Path) -> Tools {
        let bin = t.join("bin");
        fs::create_dir_all(&bin).unwrap();
        let gh = bin.join("gh");
        fs::write(&gh, "#!/bin/sh\n[ \"$1 $2\" = \"pr checkout\" ] && exec git checkout -q feature\nexit 1\n").unwrap();
        fs::set_permissions(&gh, fs::Permissions::from_mode(0o755)).unwrap();
        Tools { path: format!("{}:/usr/bin:/bin", bin.display()) }
    }

    #[test]
    fn unmapped_repo_is_a_clear_error() {
        let t = tempfile::tempdir().unwrap();
        let (store, _) = repo_store(t.path());
        let err = ensure(&store, &Tools::current(), "s-1", "other/repo", None).unwrap_err();
        assert_eq!(err, WorktreeError::UnmappedRepo("other/repo".into()));
        assert!(err.to_string().contains("other/repo"));
        assert!(err.to_string().contains("Settings"));
    }

    #[test]
    fn existing_worktree_is_reused() {
        let t = tempfile::tempdir().unwrap();
        let (store, _) = repo_store(t.path());
        let tools = fake_gh_tools(t.path());
        let wt = ensure(&store, &tools, "s-1", "o/n", Some("7")).unwrap();
        fs::write(wt.join("scratch.txt"), "keep me").unwrap();
        let again = ensure(&store, &tools, "s-1", "o/n", Some("7")).unwrap();
        assert_eq!(wt, again);
        assert_eq!(fs::read_to_string(again.join("scratch.txt")).unwrap(), "keep me");
    }

    #[test]
    fn branch_checked_out_elsewhere_is_a_clear_error() {
        let t = tempfile::tempdir().unwrap();
        let (store, clone) = repo_store(t.path());
        git(&clone, &["checkout", "-q", "feature"]);
        let tools = fake_gh_tools(t.path());
        let err = ensure(&store, &tools, "s-1", "o/n", Some("7")).unwrap_err();
        assert!(matches!(err, WorktreeError::BranchCheckedOut(_)), "{err:?}");
        assert!(!store.worktree_dir("s-1").exists(), "half-made worktree should be removed");
    }
}
