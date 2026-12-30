//! Whether Claude Code trusts the Docket folder, so item sessions start without its
//! "trust this folder?" dialog.
//!
//! **Read-only.** Docket never records trust: the user answers Claude's own dialog in a Claude that
//! Docket opens in the Docket folder (`TermKind::Trust` in `app.rs`, the step in `src/Trust.tsx`),
//! and Claude records it. Docket only reads Claude's config to tell whether that has happened.
//!
//! How Claude Code decides trust (read from its 2.1.x build), which [`trusted_by`] mirrors:
//! - It's recorded in the global config, `$CLAUDE_CONFIG_DIR/.claude.json` or else
//!   `~/.claude.json` (older installs: `~/.claude/.config.json`), as
//!   `projects["<absolute path>"].hasTrustDialogAccepted: true`.
//! - A session's folder is trusted when it or any folder above it has that record, so trusting the
//!   Docket folder covers every item folder under it.
//! - When the folder is in a git repo, the walk stops at the repo's root: a record above it doesn't
//!   count. Item folders aren't in a repo; a dev store (`.docket-dev/` in a checkout) is bounded by
//!   the checkout's root, which is above it.
//! - The home folder's trust is never recorded (it holds for one session), so the Docket folder
//!   must not be home.
//!
//! Every Docket session starts under the Docket folder (item folders, the orchestrator's); worktrees
//! come in through `permissions.additionalDirectories`, which never asks. So this one folder is all
//! that needs trusting.
//!
//! Decisions: writing the record into `~/.claude.json` ourselves was dropped. Claude rewrites that
//! file from every running session under its own lock, it holds the user's login, and its location
//! varies; a bad or racing write could lose the entry or damage the user's config.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TrustState {
    Trusted,
    Untrusted,
    /// Claude's config couldn't be read or parsed.
    Unknown,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Trust {
    /// The folder that needs trusting: the Docket folder.
    pub path: PathBuf,
    pub state: TrustState,
    /// The trusted folder that covers it (it, or one above it), when trusted.
    pub by: Option<PathBuf>,
}

/// Claude's global config files, the one in use first.
pub fn config_paths(config_dir: Option<&Path>, home: &Path) -> Vec<PathBuf> {
    match config_dir {
        Some(d) => vec![d.join(".claude.json"), d.join(".config.json")],
        None => vec![home.join(".claude.json"), home.join(".claude").join(".config.json")],
    }
}

/// The nearest folder at or above `dir` that holds `.git` (a folder, or a worktree's file).
pub fn git_root(dir: &Path) -> Option<PathBuf> {
    dir.ancestors().find(|d| d.join(".git").exists()).map(Path::to_path_buf)
}

/// Which folder's trust record covers `dir`, if any: `dir` or a folder above it, up to `bound`
/// (its git root) when there is one. Pure.
pub fn trusted_by(config: &serde_json::Value, dir: &Path, bound: Option<&Path>) -> Option<PathBuf> {
    let projects = config.get("projects")?.as_object()?;
    for d in dir.ancestors() {
        if bound.is_some_and(|b| !d.starts_with(b)) {
            return None;
        }
        let key = d.to_string_lossy();
        let key = key.strip_suffix('/').filter(|k| !k.is_empty()).unwrap_or(&key);
        if projects.get(key).and_then(|p| p.get("hasTrustDialogAccepted")).and_then(|v| v.as_bool()) == Some(true) {
            return Some(d.to_path_buf());
        }
    }
    None
}

/// Whether Claude trusts `root`, reading the first of `configs` that exists.
pub fn status_in(root: &Path, configs: &[PathBuf]) -> Trust {
    let path = root.to_path_buf();
    // Claude checks the folder as the OS reports it, with links resolved.
    let real = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let Some(text) = configs.iter().find_map(|p| std::fs::read_to_string(p).ok()) else {
        // No config yet: Claude has never recorded anything, so nothing is trusted.
        let state = if configs.iter().any(|p| p.exists()) { TrustState::Unknown } else { TrustState::Untrusted };
        return Trust { path, state, by: None };
    };
    let Ok(config) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Trust { path, state: TrustState::Unknown, by: None };
    };
    let bound = git_root(&real);
    let by = trusted_by(&config, &real, bound.as_deref()).or_else(|| {
        (real != root).then(|| trusted_by(&config, root, git_root(root).as_deref())).flatten()
    });
    let state = if by.is_some() { TrustState::Trusted } else { TrustState::Untrusted };
    Trust { path, state, by }
}

/// Whether Claude trusts `root` (the Docket folder), from this user's Claude config.
pub fn status(root: &Path) -> Trust {
    let Some(home) = dirs::home_dir() else {
        return Trust { path: root.to_path_buf(), state: TrustState::Unknown, by: None };
    };
    let dir = std::env::var_os("CLAUDE_CONFIG_DIR").filter(|d| !d.is_empty()).map(PathBuf::from);
    status_in(root, &config_paths(dir.as_deref(), &home))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn cfg(paths: &[&str]) -> serde_json::Value {
        let p: serde_json::Map<_, _> =
            paths.iter().map(|k| (k.to_string(), json!({ "hasTrustDialogAccepted": true }))).collect();
        json!({ "projects": p })
    }

    #[test]
    fn the_folder_or_one_above_it_counts() {
        let c = cfg(&["/Users/a/.docket"]);
        assert_eq!(trusted_by(&c, Path::new("/Users/a/.docket"), None), Some("/Users/a/.docket".into()));
        assert_eq!(trusted_by(&c, Path::new("/Users/a/.docket/dockets/d/items/x"), None), Some("/Users/a/.docket".into()));
        assert_eq!(trusted_by(&c, Path::new("/Users/a/other"), None), None);
        assert_eq!(trusted_by(&cfg(&["/Users/a/.docket/items/x"]), Path::new("/Users/a/.docket"), None), None);
    }

    #[test]
    fn false_or_missing_records_dont_count() {
        let c = json!({ "projects": { "/a": { "hasTrustDialogAccepted": false }, "/a/b": {} } });
        assert_eq!(trusted_by(&c, Path::new("/a/b/c"), None), None);
        assert_eq!(trusted_by(&json!({}), Path::new("/a"), None), None);
    }

    #[test]
    fn a_record_above_the_git_root_doesnt_count() {
        let c = cfg(&["/w"]);
        assert_eq!(trusted_by(&c, Path::new("/w/repo/.docket-dev"), Some(Path::new("/w/repo"))), None);
        assert_eq!(trusted_by(&cfg(&["/w/repo"]), Path::new("/w/repo/.docket-dev"), Some(Path::new("/w/repo"))), Some("/w/repo".into()));
    }

    #[test]
    fn the_root_record_counts() {
        assert_eq!(trusted_by(&cfg(&["/"]), Path::new("/a"), None), Some("/".into()));
    }

    #[test]
    fn config_paths_honor_claude_config_dir() {
        let home = Path::new("/h");
        assert_eq!(config_paths(None, home)[0], PathBuf::from("/h/.claude.json"));
        assert_eq!(config_paths(Some(Path::new("/c")), home)[0], PathBuf::from("/c/.claude.json"));
    }

    #[test]
    fn status_reads_the_config() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path().join("docket");
        std::fs::create_dir_all(root.join("items/x")).unwrap();
        let real = root.canonicalize().unwrap();
        let conf = t.path().join(".claude.json");
        let configs = vec![conf.clone(), t.path().join("legacy.json")];

        assert_eq!(status_in(&root, &configs).state, TrustState::Untrusted, "no config yet");

        std::fs::write(&conf, "{ not json").unwrap();
        assert_eq!(status_in(&root, &configs).state, TrustState::Unknown);

        std::fs::write(&conf, cfg(&["/elsewhere"]).to_string()).unwrap();
        assert_eq!(status_in(&root, &configs).state, TrustState::Untrusted);

        std::fs::write(&conf, cfg(&[&real.to_string_lossy()]).to_string()).unwrap();
        let s = status_in(&root, &configs);
        assert_eq!((s.state, s.by), (TrustState::Trusted, Some(real.clone())));
    }

    #[test]
    fn status_stops_at_a_git_root() {
        let t = tempfile::tempdir().unwrap();
        let repo = t.path().join("repo");
        let root = repo.join(".docket-dev");
        std::fs::create_dir_all(repo.join(".git")).unwrap();
        std::fs::create_dir_all(&root).unwrap();
        let conf = t.path().join(".claude.json");
        let above = t.path().canonicalize().unwrap();
        std::fs::write(&conf, cfg(&[&above.to_string_lossy()]).to_string()).unwrap();
        assert_eq!(status_in(&root, &[conf.clone()]).state, TrustState::Untrusted);
        std::fs::write(&conf, cfg(&[&repo.canonicalize().unwrap().to_string_lossy()]).to_string()).unwrap();
        assert_eq!(status_in(&root, &[conf]).state, TrustState::Trusted);
    }
}
