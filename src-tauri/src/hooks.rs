//! Per-item Claude Code `settings.json`: hooks that add context and the saved highlight,
//! permission rules that make anything that posts or pushes ask first, and the item's
//! `mcp.json`, which gives it Docket's tools for its own item (see `mcp.rs`).
use crate::settings_session::rule_path;
use crate::store::{Store, DocketBinding, write_atomic};
use crate::docket::Prepared;
use crate::tools::Tools;
use serde_json::json;
use std::io;
use std::path::{Path, PathBuf};

const SELECTION_HOOK: &str = include_str!("../hooks/selection_hook.py");
const SESSION_START: &str = include_str!("../hooks/session_start.py");

/// Hosts an item session's shell commands may reach: GitHub and the package registries. Anything
/// else is refused without asking (`strictAllowlist`). WebSearch and WebFetch are not covered;
/// they follow the permission rules.
pub const SANDBOX_DOMAINS: &[&str] = &[
    "github.com",
    "*.github.com",
    "*.githubusercontent.com",
    "registry.npmjs.org",
    "*.npmjs.org",
    "pypi.org",
    "files.pythonhosted.org",
    "crates.io",
    "*.crates.io",
    "static.rust-lang.org",
    "proxy.golang.org",
    "sum.golang.org",
];

/// The download caches of the package managers whose registries are in [`SANDBOX_DOMAINS`], under
/// the home folder. Installs write there (npm fails with EPERM on `~/.npm/_cacache` otherwise).
/// What's cached is checked against lockfile hashes when it's used, so sharing them is safe enough.
pub const PACKAGE_CACHES: &[&str] = &[
    ".npm",
    ".cache/yarn",
    "Library/Caches/Yarn",
    "Library/pnpm/store",
    ".local/share/pnpm/store",
    ".cache/pip",
    "Library/Caches/pip",
    ".cargo/registry",
    ".cargo/git",
    "go/pkg/mod",
    ".cache/go-build",
    "Library/Caches/go-build",
];

/// [`PACKAGE_CACHES`] under `home`.
pub fn package_caches(home: &Path) -> Vec<PathBuf> {
    PACKAGE_CACHES.iter().map(|c| home.join(c)).collect()
}

/// Secrets kept from the session's own Read tool (the sandbox already hides them from commands).
pub const SECRET_READS: &[&str] = &["Read(~/.ssh/**)", "Read(~/.aws/**)"];

pub const ASK: &[&str] = &[
    "Bash(git push:*)",
    "Bash(gh pr comment:*)",
    "Bash(gh pr review:*)",
    "Bash(gh pr merge:*)",
    "Bash(gh api:*)",
];

/// Single-quote for a POSIX shell.
pub fn sh_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Write the hook scripts to `<root>/bin/`, refreshed every time so they match this build.
pub fn install_scripts(store: &Store) -> io::Result<PathBuf> {
    let bin = store.bin_dir();
    write_atomic(&bin.join("selection_hook.py"), SELECTION_HOOK.as_bytes())?;
    write_atomic(&bin.join("session_start.py"), SESSION_START.as_bytes())?;
    Ok(bin)
}

pub fn hook_command(tools: &Tools, script: &Path, item: &Path) -> String {
    let py = tools.which("python3").unwrap_or_else(|| "python3".into());
    format!(
        "{} {} {}",
        sh_quote(&py.to_string_lossy()),
        sh_quote(&script.to_string_lossy()),
        sh_quote(&item.to_string_lossy())
    )
}

/// The shared `.git` folder of a linked worktree: its `.git` file names the worktree's own git dir,
/// whose `commondir` points back at the main one. `None` for anything else (a plain clone's `.git`
/// folder is inside the directory, so it is already writable).
pub fn common_git_dir(dir: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(dir.join(".git")).ok()?;
    let gitdir = text.lines().find_map(|l| l.strip_prefix("gitdir:"))?.trim();
    let gitdir = dir.join(gitdir);
    let common = std::fs::read_to_string(gitdir.join("commondir")).ok()?;
    let common = gitdir.join(common.trim());
    Some(std::fs::canonicalize(&common).unwrap_or(common))
}

/// Claude Code's built-in sandbox for an item session: required (no unsandboxed fallback), shell
/// commands auto-allowed inside it, a fixed network list, and GitHub tokens kept out of its
/// environment. `dirs` (the item's worktrees) and the shared `.git` of each are writable, so
/// commits work, except that `.git`'s hooks and config, which could run code later.
pub fn sandbox_json(dirs: &[PathBuf]) -> serde_json::Value {
    let git: Vec<PathBuf> = dirs.iter().filter_map(|d| common_git_dir(d)).collect();
    let mut allow: Vec<PathBuf> = dirs.to_vec();
    allow.extend(git.iter().cloned());
    if let Some(home) = std::env::var_os("HOME").filter(|h| !h.is_empty()) {
        allow.extend(package_caches(Path::new(&home)));
    }
    let deny: Vec<PathBuf> = git.iter().flat_map(|g| [g.join("hooks"), g.join("config")]).collect();
    json!({
        "enabled": true,
        "autoAllowBashIfSandboxed": true,
        "failIfUnavailable": true,
        "allowUnsandboxedCommands": false,
        "network": { "allowedDomains": SANDBOX_DOMAINS, "strictAllowlist": true },
        "credentials": { "envVars": [
            { "name": "GITHUB_TOKEN", "mode": "deny" },
            { "name": "GH_TOKEN", "mode": "deny" },
        ] },
        "filesystem": { "allowWrite": allow, "denyWrite": deny },
    })
}

/// What the sandbox needs that isn't there, if anything. macOS has it built in; Linux needs
/// bubblewrap and socat.
pub fn sandbox_missing(tools: &Tools) -> Option<String> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    let missing: Vec<&str> = ["bwrap", "socat"].into_iter().filter(|p| tools.which(p).is_none()).collect();
    (!missing.is_empty()).then(|| {
        format!(
            "Claude's sandbox needs {} (install the bubblewrap and socat packages), then try again.",
            missing.join(" and ")
        )
    })
}

/// `dirs` become `permissions.additionalDirectories`: file access only. Unlike `--add-dir`, no
/// skills or agents load from them. `locked` are files the session may read but not edit: its
/// `item.json` (and the copy in its docket), which change through the MCP tools, and its own
/// Claude config.
pub fn settings_json(tools: &Tools, bin: &Path, item: &Path, dirs: &[PathBuf], locked: &[PathBuf]) -> serde_json::Value {
    let hook = |script: &str| {
        json!([{ "hooks": [{ "type": "command", "command": hook_command(tools, &bin.join(script), item) }] }])
    };
    json!({
        "hooks": {
            "SessionStart": hook("session_start.py"),
            "UserPromptSubmit": hook("selection_hook.py"),
        },
        "permissions": {
            "defaultMode": "acceptEdits",
            "allow": crate::mcp::allow_rules(),
            "ask": ASK,
            "deny": locked
                .iter()
                .flat_map(|p| ["Edit", "Write"].map(|t| format!("{t}({})", rule_path(p))))
                .chain(SECRET_READS.iter().map(|r| r.to_string()))
                .collect::<Vec<_>>(),
            "additionalDirectories": dirs,
        },
        "sandbox": sandbox_json(dirs),
    })
}

/// Write `items/<slug>/settings.json` and return its path.
pub fn write_settings(store: &Store, tools: &Tools, slug: &str, dirs: &[PathBuf]) -> io::Result<PathBuf> {
    let bin = install_scripts(store)?;
    let item = store.item_dir(slug);
    std::fs::create_dir_all(item.join("notes"))?;
    let path = item.join("settings.json");
    let locked = vec![
        item.join("item.json"),
        store.dockets_dir().join("*").join("items").join(slug).join("item.json"),
        path.clone(),
        mcp_path(store, slug),
        // The item's flow: Docket alone writes these (see `flow`).
        item.join(crate::flow::FLOW_FILE),
        item.join(crate::flow::COMMENTS_FILE),
        item.join(crate::flow::OUTBOX).join("**"),
        item.join(crate::flow::DELIVERED).join("**"),
    ];
    let v = settings_json(tools, &bin, &item, dirs, &locked);
    write_atomic(&path, &serde_json::to_vec_pretty(&v).unwrap())?;
    Ok(path)
}

pub fn mcp_path(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join("mcp.json")
}

/// Write `items/<slug>/mcp.json`, the item session's `--mcp-config`, and return its path.
pub fn write_mcp_config(store: &Store, slug: &str) -> io::Result<PathBuf> {
    let path = mcp_path(store, slug);
    crate::mcp::write_config(store, &path, &crate::mcp::Caller::Item(slug.into()))?;
    Ok(path)
}

/// Write `items/<slug>/context.json`, which the SessionStart hook reads: where the item's data
/// folder is and what each workspace plugin prepared for it.
pub fn write_context(store: &Store, slug: &str, binding: Option<&DocketBinding>, prepared: &[Prepared]) -> io::Result<()> {
    let v = json!({
        "docket": binding.map(|b| &b.name),
        "dataDir": binding.map(|b| b.cwd.clone()).unwrap_or_else(|| store.item_dir(slug)),
        "plugins": prepared,
    });
    write_atomic(&store.item_dir(slug).join("context.json"), &serde_json::to_vec_pretty(&v).unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn run_hook(cmd: &str) -> String {
        let out = Command::new("/bin/sh").args(["-c", cmd]).output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stdout).unwrap()
    }

    #[test]
    fn selection_hook_runs_once() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("dk"));
        store.init().unwrap();
        let tools = Tools::current();
        let settings = write_settings(&store, &tools, "s-abc", &[]).unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let cmd = v["hooks"]["UserPromptSubmit"][0]["hooks"][0]["command"].as_str().unwrap().to_string();

        std::fs::write(
            store.item_dir("s-abc").join("selection.json"),
            r#"{"doc":"doc.md","heading":"src/a.rs","text":"+let x = retry();"}"#,
        )
        .unwrap();
        let first = run_hook(&cmd);
        assert!(first.contains("+let x = retry();"), "{first}");
        assert!(first.contains("src/a.rs"));
        assert!(!store.item_dir("s-abc").join("selection.json").exists());
        assert_eq!(run_hook(&cmd), "");
    }

    #[test]
    fn settings_ask_before_posting() {
        let v = settings_json(&Tools::current(), Path::new("/b"), Path::new("/i"), &["/w/code/wt".into()], &["/i/item.json".into()]);
        assert_eq!(v["permissions"]["defaultMode"], "acceptEdits");
        let ask: Vec<&str> = v["permissions"]["ask"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(ask.contains(&"Bash(gh pr comment:*)"));
        assert!(ask.contains(&"Bash(git push:*)"));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert_eq!(
            v["permissions"]["deny"],
            json!(["Edit(//i/item.json)", "Write(//i/item.json)", "Read(~/.ssh/**)", "Read(~/.aws/**)"])
        );
        // Sandboxed, with no way around it, a fixed network list and no GitHub token.
        let sb = &v["sandbox"];
        assert_eq!(sb["enabled"], true);
        assert_eq!(sb["autoAllowBashIfSandboxed"], true);
        assert_eq!(sb["failIfUnavailable"], true);
        assert_eq!(sb["allowUnsandboxedCommands"], false);
        assert_eq!(sb["network"]["strictAllowlist"], true);
        assert!(sb["network"]["allowedDomains"].as_array().unwrap().contains(&json!("github.com")));
        assert!(sb["credentials"]["envVars"].as_array().unwrap().contains(&json!({"name": "GITHUB_TOKEN", "mode": "deny"})));
        assert_eq!(sb["filesystem"]["allowWrite"][0], json!("/w/code/wt"));
    }

    #[test]
    fn sandbox_lets_worktrees_commit_but_not_plant_hooks() {
        let t = tempfile::tempdir().unwrap();
        let repo = t.path().join("clone");
        let wt = t.path().join("wt");
        let wt_git = repo.join(".git/worktrees/wt");
        std::fs::create_dir_all(&wt_git).unwrap();
        std::fs::create_dir_all(&wt).unwrap();
        std::fs::write(wt.join(".git"), format!("gitdir: {}\n", wt_git.display())).unwrap();
        std::fs::write(wt_git.join("commondir"), "../..\n").unwrap();
        let common = std::fs::canonicalize(repo.join(".git")).unwrap();
        assert_eq!(common_git_dir(&wt), Some(common.clone()));
        assert_eq!(common_git_dir(&repo), None, "a plain clone needs nothing extra");

        let sb = sandbox_json(std::slice::from_ref(&wt));
        let allow: Vec<PathBuf> = serde_json::from_value(sb["filesystem"]["allowWrite"].clone()).unwrap();
        assert_eq!(allow[..2], [wt, common.clone()]);
        // Package installs can write their caches (npm's EPERM on ~/.npm/_cacache), and nothing else of home.
        let home = PathBuf::from(std::env::var_os("HOME").unwrap());
        assert_eq!(allow[2..], package_caches(&home)[..]);
        assert!(allow.contains(&home.join(".npm")) && allow.contains(&home.join(".cargo/registry")));
        assert!(!allow.contains(&home));
        let deny: Vec<PathBuf> = serde_json::from_value(sb["filesystem"]["denyWrite"].clone()).unwrap();
        assert_eq!(deny, vec![common.join("hooks"), common.join("config")]);
    }

    #[test]
    fn session_start_names_the_doc() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let settings = write_settings(&store, &tools, "s-abc", &[]).unwrap();
        std::fs::write(
            store.item_dir("s-abc").join("item.json"),
            r#"{"title":"Fix retry loop","source":"github-prs","id":"o/n#1","tags":{"repo":"o/n"},"userTags":{"jira":"X-1"},"status":"in_progress","sourceState":"closed"}"#,
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        assert!(out.contains("Fix retry loop"));
        assert!(out.contains("jira=X-1"));
        assert!(out.contains("doc.md"));
        assert!(out.contains("notes"));
        assert!(out.contains("closed at the source"), "{out}");

        // In a docket: the data folder and each plugin's directories and context.
        let data = t.path().join("ws/items/s-abc");
        let b = DocketBinding { name: "docket".into(), cwd: data.clone(), dirs: vec!["/ws/code/wt".into()] };
        let p = Prepared { plugin: "code".into(), dirs: b.dirs.clone(), context: Some("Read its CLAUDE.md.".into()) };
        write_context(&store, "s-abc", Some(&b), &[p]).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        assert!(out.contains("in docket docket"), "{out}");
        assert!(out.contains(&format!("{}/notes", data.display())), "{out}");
        assert!(out.contains("/ws/code/wt") && out.contains("Read its CLAUDE.md."), "{out}");
        // How to keep the item's Docket status current.
        assert!(out.contains("`set_item_status`") && out.contains("in_progress"), "{out}");
    }
}
