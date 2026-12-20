//! Per-item Claude Code `settings.json`: hooks that add context and the saved highlight,
//! permission rules that make anything that posts or pushes ask first, and the item's
//! `mcp.json`, which gives it Docket's tools for its own item (see `mcp.rs`).
//!
//! What a session may do comes from its agent (`agent.rs`): tool rules, workspace access, network,
//! secrets and outputs. Docket adds a baseline the agent can't turn off.
//!
//! # Sandbox
//!
//! Item sessions run in Claude Code's built-in sandbox with no way out (`failIfUnavailable`, no
//! unsandboxed retries), so shell commands run without prompting.
//! - **Network:** only the agent's `network` hosts (`strictAllowlist`). `WebSearch` and `WebFetch`
//!   follow the permission rules, not this list.
//! - **Secrets:** `GITHUB_TOKEN` and `GH_TOKEN` are hidden unless the agent's `secrets` names them
//!   (`gh`'s own login still works), and `~/.ssh` and `~/.aws` are always blocked.
//! - **Writes:** the item's folder. With `filesystem: write`, also its worktrees, the clone's shared
//!   `.git` (not its hooks or config) so commits work, and the package managers' download caches.
//! - **Locked:** the item's Docket files, its Claude settings, and every docket's `agents/` and
//!   `worker.md`, so a session can't widen its own agent. The item doc (`doc.md`) and its history
//!   too, for its tools as well as its shell commands: Claude changes the doc only through the MCP
//!   tools, which record each change as a version (see `itemdoc.rs`).
//! - On Linux the sandbox needs `bubblewrap` and `socat`.
//!
//! Gotcha: the session can still use the user's GitHub login, and the default agents have GitHub on
//! their network list, so a hijacked session could send data out through GitHub.
use crate::settings_session::rule_path;
use crate::store::{Store, DocketBinding, write_atomic};
use crate::docket::Prepared;
use crate::tools::Tools;
use crate::agent::{Filesystem, Permissions};
use serde_json::json;
use std::io;
use std::path::{Path, PathBuf};

const SELECTION_HOOK: &str = include_str!("../hooks/selection_hook.py");
const SESSION_START: &str = include_str!("../hooks/session_start.py");
const COMMENTS_HOOK: &str = include_str!("../hooks/comments_hook.py");

/// The download caches of the package managers whose registries the default agents reach, under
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

/// Single-quote for a POSIX shell.
pub fn sh_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Write the hook scripts to `<root>/bin/`, refreshed every time so they match this build.
pub fn install_scripts(store: &Store) -> io::Result<PathBuf> {
    let bin = store.bin_dir();
    write_atomic(&bin.join("selection_hook.py"), SELECTION_HOOK.as_bytes())?;
    write_atomic(&bin.join("session_start.py"), SESSION_START.as_bytes())?;
    write_atomic(&bin.join("comments_hook.py"), COMMENTS_HOOK.as_bytes())?;
    // Hooks of sessions from before one session per item may still name it.
    let _ = std::fs::remove_file(bin.join("doc_guard.py"));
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

/// Claude Code's built-in sandbox for an item session running `agent`: required (no unsandboxed
/// fallback), shell commands auto-allowed inside it, the agent's network list, and the env vars it
/// has no claim to kept out. With `filesystem: write`, `dirs` (the item's worktrees) and the shared
/// `.git` of each are writable, so commits work, except that `.git`'s hooks and config, which could
/// run code later. With `filesystem: read`, `dirs` can't be written.
pub fn sandbox_json(agent: &Permissions, dirs: &[PathBuf]) -> serde_json::Value {
    let (allow, deny): (Vec<PathBuf>, Vec<PathBuf>) = match agent.filesystem {
        Filesystem::Read => (vec![], dirs.to_vec()),
        Filesystem::Write => {
            let git: Vec<PathBuf> = dirs.iter().filter_map(|d| common_git_dir(d)).collect();
            let mut allow: Vec<PathBuf> = dirs.to_vec();
            allow.extend(git.iter().cloned());
            if let Some(home) = std::env::var_os("HOME").filter(|h| !h.is_empty()) {
                allow.extend(package_caches(Path::new(&home)));
            }
            (allow, git.iter().flat_map(|g| [g.join("hooks"), g.join("config")]).collect())
        }
    };
    let env: Vec<serde_json::Value> = agent.hidden_env().iter().map(|v| json!({ "name": v, "mode": "deny" })).collect();
    json!({
        "enabled": true,
        "autoAllowBashIfSandboxed": true,
        "failIfUnavailable": true,
        "allowUnsandboxedCommands": false,
        "network": { "allowedDomains": agent.network, "strictAllowlist": true },
        "credentials": { "envVars": env },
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

/// Settings for the item's session.
pub struct SessionSettings<'a> {
    /// What its agent may do.
    pub agent: &'a Permissions,
    /// Hook scripts' folder.
    pub bin: &'a Path,
    /// Docket's item folder (`items/<slug>`), which the hooks read.
    pub item: &'a Path,
    /// The item's data folder, Claude's working directory, where the item doc lives.
    pub data: &'a Path,
    /// The workspace plugins' directories (e.g. a git worktree).
    pub dirs: &'a [PathBuf],
    /// Files the session may read but not edit or write.
    pub locked: &'a [PathBuf],
}

/// Claude settings for an item session. `dirs` become `permissions.additionalDirectories`: file
/// access only; unlike `--add-dir`, no skills or agents load from them. `locked` are its
/// `item.json` (and the copy in its docket), which change through the MCP tools, Docket's flow
/// state, its own Claude config, and the dockets' agents and worker configs.
///
/// The agent's rules come first and Docket's go on top: deny wins over ask and allow in Claude
/// Code, so no agent can unlock what Docket locks.
pub fn settings_json(tools: &Tools, s: &SessionSettings) -> serde_json::Value {
    let cmd = |script: &str| {
        json!({ "type": "command", "command": hook_command(tools, &s.bin.join(script), s.item) })
    };
    let hook = |script: &str| json!([{ "hooks": [cmd(script)] }]);
    let edit_rules = |p: &Path| ["Edit", "Write"].map(|t| format!("{t}({})", rule_path(p)));
    let rules = s.agent.rules();
    let mut allow = crate::mcp::allow_rules();
    allow.extend(rules.allow);
    let ask = rules.ask;
    let mut deny = rules.deny;
    deny.extend(s.locked.iter().flat_map(|p| edit_rules(p)));
    if s.agent.filesystem == Filesystem::Read {
        deny.extend(s.dirs.iter().flat_map(|d| edit_rules(&d.join("**"))));
    }
    // The item doc changes only through the MCP tools.
    let doc = s.data.join(crate::itemdoc::DOC);
    deny.extend(edit_rules(&doc));
    deny.extend(SECRET_READS.iter().map(|r| r.to_string()));
    let mut sandbox = sandbox_json(s.agent, s.dirs);
    if let Some(d) = sandbox["filesystem"]["denyWrite"].as_array_mut() {
        d.push(json!(doc));
        d.push(json!(s.item.join(crate::itemdoc::HISTORY)));
    }
    json!({
        "hooks": {
            "SessionStart": hook("session_start.py"),
            // The saved highlight, and comments submitted in Docket (see `delivery`).
            "UserPromptSubmit": json!([{ "hooks": [cmd("selection_hook.py"), cmd("comments_hook.py")] }]),
            "PostToolUse": hook("comments_hook.py"),
            "Stop": hook("comments_hook.py"),
        },
        "permissions": {
            "defaultMode": "acceptEdits",
            "allow": allow,
            "ask": ask,
            "deny": deny,
            "additionalDirectories": s.dirs,
        },
        "sandbox": sandbox,
    })
}

/// `items/<slug>/settings.json`.
pub fn settings_path(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join("settings.json")
}

/// Write the settings for the item's session, running `agent`, and return their path.
pub fn write_settings(store: &Store, tools: &Tools, slug: &str, agent: &Permissions, data: &Path, dirs: &[PathBuf]) -> io::Result<PathBuf> {
    let bin = install_scripts(store)?;
    let item = store.item_dir(slug);
    std::fs::create_dir_all(item.join("notes"))?;
    let path = settings_path(store, slug);
    let locked = vec![
        item.join("item.json"),
        store.dockets_dir().join("*").join("items").join(slug).join("item.json"),
        // Its own Claude config, and any left from the two sessions items had before.
        item.join("settings*.json"),
        item.join("mcp*.json"),
        // The item's flow: Docket alone writes these (see `flow`).
        item.join(crate::flow::FLOW_FILE),
        item.join(crate::flow::COMMENTS_FILE),
        item.join(crate::flow::OUTBOX).join("**"),
        item.join(crate::flow::DELIVERED).join("**"),
        item.join(crate::itemdoc::HISTORY).join("**"),
        // What sessions may do: no session widens its own agent or the worker's rules.
        store.dockets_dir().join("*").join(crate::agent::AGENTS).join("**"),
        store.dockets_dir().join("*").join(crate::worker::FILE),
    ];
    let v = settings_json(tools, &SessionSettings { agent, bin: &bin, item: &item, data, dirs, locked: &locked });
    write_atomic(&path, &serde_json::to_vec_pretty(&v).unwrap())?;
    Ok(path)
}

/// `items/<slug>/mcp.json`.
pub fn mcp_path(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join("mcp.json")
}

/// Write the `--mcp-config` for the item's session and return its path.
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

    /// The default agent of the item session.
    fn agent() -> Permissions {
        crate::agent::builtin(crate::flow::AGENT).unwrap().permissions
    }

    /// The default planning agent, which changes no code.
    fn planner() -> Permissions {
        crate::agent::builtin(crate::agent::PLAN).unwrap().permissions
    }

    fn run_hook(cmd: &str) -> String {
        run_hook_with(cmd, "")
    }

    /// Run a hook command with `input` (the hook's JSON) on stdin.
    fn run_hook_with(cmd: &str, input: &str) -> String {
        use std::io::Write;
        let mut child = Command::new("/bin/sh")
            .args(["-c", cmd])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stdout).unwrap()
    }

    /// The command of the `n`th hook for `event` in settings `v`.
    fn hook_cmd(v: &serde_json::Value, event: &str, n: usize) -> String {
        v["hooks"][event][0]["hooks"][n]["command"].as_str().unwrap().to_string()
    }

    #[test]
    fn selection_hook_runs_once() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("dk"));
        store.init().unwrap();
        let tools = Tools::current();
        let settings = write_settings(&store, &tools, "s-abc", &agent(), &store.item_dir("s-abc"), &[]).unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let cmd = hook_cmd(&v, "UserPromptSubmit", 0);

        std::fs::write(
            store.item_dir("s-abc").join("selection.json"),
            r#"{"doc":"item.md","heading":"src/a.rs","text":"+let x = retry();"}"#,
        )
        .unwrap();
        let first = run_hook(&cmd);
        assert!(first.contains("+let x = retry();"), "{first}");
        assert!(first.contains("src/a.rs"));
        assert!(!store.item_dir("s-abc").join("selection.json").exists());
        assert_eq!(run_hook(&cmd), "");
    }

    fn settings() -> serde_json::Value {
        settings_with(&agent())
    }

    fn settings_with(agent: &Permissions) -> serde_json::Value {
        let dirs = vec![PathBuf::from("/w/code/wt")];
        let locked = vec![PathBuf::from("/i/item.json")];
        let s = SessionSettings { agent, bin: Path::new("/b"), item: Path::new("/i"), data: Path::new("/d"), dirs: &dirs, locked: &locked };
        settings_json(&Tools::current(), &s)
    }

    fn strs(v: &serde_json::Value) -> Vec<String> {
        v.as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn settings_ask_before_posting() {
        let v = settings();
        assert_eq!(v["permissions"]["defaultMode"], "acceptEdits");
        let ask = strs(&v["permissions"]["ask"]);
        assert!(ask.contains(&"Bash(gh pr comment:*)".into()));
        assert!(ask.contains(&"Bash(git push:*)".into()));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket", "WebSearch"]));
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//i/item.json)", "Write(//i/item.json)", "Read(~/.ssh/**)", "Read(~/.aws/**)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // Each hook is told the item's folder.
        assert!(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap().ends_with(" '/i'"));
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
    fn the_item_session_researches_builds_and_changes_the_doc_only_through_its_tools() {
        let v = settings();
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//d/doc.md)", "Write(//d/doc.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(!deny.iter().any(|r| r.contains("/w/code/wt") || r.starts_with("Web")), "the worktree is writable: {deny:?}");
        assert!(strs(&v["permissions"]["allow"]).contains(&"WebSearch".into()));
        assert!(strs(&v["permissions"]["ask"]).contains(&"WebFetch".into()), "you see each URL");
        // Its shell commands can't write the doc or its history either.
        let sb_deny = strs(&v["sandbox"]["filesystem"]["denyWrite"]);
        assert!(sb_deny.contains(&"/d/doc.md".into()) && sb_deny.contains(&"/i/history.git".into()), "{sb_deny:?}");
        assert!(v["hooks"].get("PreToolUse").is_none(), "nothing locks mid-session");
    }

    #[test]
    fn a_read_only_agent_changes_no_code() {
        let v = settings_with(&planner());
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//w/code/wt/**)", "Write(//w/code/wt/**)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // Its shell commands can't write the worktree either; it's still readable.
        assert_eq!(v["sandbox"]["filesystem"]["allowWrite"], json!([]));
        assert_eq!(v["sandbox"]["filesystem"]["denyWrite"], json!(["/w/code/wt", "/d/doc.md", "/i/history.git"]));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["sandbox"]["failIfUnavailable"], true);
    }

    #[test]
    fn the_default_agents_merge_and_publish_nothing() {
        let build = strs(&settings()["permissions"]["deny"]);
        for r in ["Bash(gh pr merge:*)", "Bash(gh stack merge:*)", "Bash(npm publish:*)", "Bash(gh release create:*)"] {
            assert!(build.contains(&r.to_string()), "{r}: {build:?}");
        }
        let plan = settings_with(&planner());
        let deny = strs(&plan["permissions"]["deny"]);
        for r in ["Bash(git push:*)", "Bash(gh pr create:*)", "Bash(gh pr comment:*)", "Bash(gh pr merge:*)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(strs(&plan["permissions"]["ask"]).contains(&"Bash(gh api:*)".into()));
    }

    #[test]
    fn an_agent_cannot_exceed_what_docket_allows() {
        use crate::agent::{Output, ToolRules};
        // An agent that asks for everything it can name.
        let greedy = Permissions {
            tools: ToolRules {
                allow: ["Bash", "Edit", "Write(//i/item.json)", "Read(~/.ssh/**)", "Bash(gh pr merge:*)"].map(String::from).to_vec(),
                ..Default::default()
            },
            filesystem: Filesystem::Write,
            network: vec!["*".into()],
            secrets: vec!["GITHUB_TOKEN".into(), "GH_TOKEN".into(), "AWS_SECRET_ACCESS_KEY".into()],
            outputs: Output::ALL.to_vec(),
            ..Default::default()
        };
        let v = settings_with(&greedy);
        let allow = strs(&v["permissions"]["allow"]);
        let deny = strs(&v["permissions"]["deny"]);
        let ask = strs(&v["permissions"]["ask"]);
        // Merging, publishing and the rest of the outputs still ask each time.
        assert!(!allow.iter().any(|r| r == "Bash" || r.contains("merge")), "{allow:?}");
        for r in ["Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(git push:*)", "Bash(gh api:*)"] {
            assert!(ask.contains(&r.to_string()), "{r}: {ask:?}");
        }
        // Docket's locks and the secret folders stay denied, and deny beats allow.
        for r in ["Edit(//i/item.json)", "Write(//i/item.json)", "Read(~/.ssh/**)", "Edit(//d/doc.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // The sandbox stays on with no way out.
        let sb = &v["sandbox"];
        assert_eq!((sb["enabled"].clone(), sb["failIfUnavailable"].clone(), sb["allowUnsandboxedCommands"].clone()), (json!(true), json!(true), json!(false)));
        assert_eq!(sb["network"]["strictAllowlist"], true);
        assert_eq!(sb["credentials"]["envVars"], json!([]), "it named both tokens");

        // A plain agent gets nothing it didn't ask for.
        let v = settings_with(&Permissions::default());
        assert_eq!(v["sandbox"]["network"]["allowedDomains"], json!([]));
        assert_eq!(v["sandbox"]["filesystem"]["allowWrite"], json!([]));
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert!(strs(&v["permissions"]["deny"]).contains(&"Edit(//w/code/wt/**)".into()));
    }

    #[test]
    fn the_session_has_its_own_files() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let data = store.item_dir("s-abc");
        let p = write_settings(&store, &tools, "s-abc", &agent(), &data, &[]).unwrap();
        assert_eq!(p.file_name().unwrap(), "settings.json");
        let m = write_mcp_config(&store, "s-abc").unwrap();
        assert_eq!(m.file_name().unwrap(), "mcp.json");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&m).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:s-abc");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        let deny = strs(&v["permissions"]["deny"]);
        let item = store.item_dir("s-abc");
        assert!(deny.contains(&format!("Edit({})", rule_path(&item.join("settings*.json")))), "{deny:?}");
        assert!(deny.contains(&format!("Write({})", rule_path(&item.join("comments.json")))), "{deny:?}");
        assert!(deny.contains(&format!("Write({})", rule_path(&item.join("history.git/**")))), "{deny:?}");
        assert!(!store.bin_dir().join("doc_guard.py").exists());
        // No session can widen its own agent or the worker's rules, in any docket.
        let dockets = store.dockets_dir().join("*");
        for p in [dockets.join("agents/**"), dockets.join("worker.md")] {
            assert!(deny.contains(&format!("Edit({})", rule_path(&p))) && deny.contains(&format!("Write({})", rule_path(&p))), "{p:?}: {deny:?}");
        }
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

        let sb = sandbox_json(&agent(), std::slice::from_ref(&wt));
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
        let settings = write_settings(&store, &tools, "s-abc", &agent(), &store.item_dir("s-abc"), &[]).unwrap();
        std::fs::write(
            store.item_dir("s-abc").join("item.json"),
            r#"{"title":"Fix retry loop","source":"github-prs","id":"o/n#1","tags":{"repo":"o/n"},"userTags":{"jira":"X-1"},"status":"in_progress","sourceState":"closed"}"#,
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        assert!(out.contains("Fix retry loop"));
        assert!(out.contains("jira=X-1"));
        assert!(out.contains("item.md") && out.contains("doc.md"), "{out}");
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

    /// An item in docket `web` with an item doc, and its session's settings.
    fn flow_item(t: &tempfile::TempDir) -> (Store, serde_json::Value) {
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-aaaaaaaaaaaa";
        let mut i = crate::docket::tests::sample_item(slug);
        let data = store.docket_item_dir("web", slug);
        std::fs::create_dir_all(&data).unwrap();
        i.docket = Some(DocketBinding { name: "web".into(), cwd: data.clone(), dirs: vec![] });
        store.write_item(&i).unwrap();
        write_context(&store, slug, i.docket.as_ref(), &[]).unwrap();
        std::fs::write(data.join(crate::itemdoc::DOC), "## Approach\n\nUse middleware.\n").unwrap();
        let p = write_settings(&store, &Tools::current(), slug, &agent(), &data, &[]).unwrap();
        (store, serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap())
    }

    #[test]
    fn comments_reach_the_session_once_whichever_hook_runs() {
        use crate::flow::{self, Author, NewComment};
        let t = tempfile::tempdir().unwrap();
        let (store, v) = flow_item(&t);
        let slug = "manual-aaaaaaaaaaaa";
        flow::start(&store, slug).unwrap();
        flow::claim(&store, slug).unwrap(); // the opening prompt, already typed in
        flow::settle_delivered(&store, slug).unwrap();
        let post = hook_cmd(&v, "PostToolUse", 0);
        assert_eq!(run_hook_with(&post, r#"{"hook_event_name":"PostToolUse"}"#), "", "nothing waiting");

        let th = flow::add_comment(
            &store,
            slug,
            NewComment { quote: "Use middleware".into(), heading: Some("Approach".into()), body: "why?".into(), ..Default::default() },
            Author::You,
        )
        .unwrap();
        flow::submit(&store, slug).unwrap();
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&post, r#"{"hook_event_name":"PostToolUse"}"#)).unwrap();
        let ctx = out["hookSpecificOutput"]["additionalContext"].as_str().unwrap();
        // Python renders it the way Docket does when it types a batch in itself.
        let b: flow::Batch = serde_json::from_slice(&std::fs::read(std::fs::read_dir(flow::delivered_dir(&store, slug)).unwrap().next().unwrap().unwrap().path()).unwrap()).unwrap();
        assert_eq!(ctx, flow::render_batch(&b, &flow::doc_dir(&store, slug)));
        assert!(ctx.contains(&format!("Thread {}", th.id)) && ctx.contains("User [new]: why?"), "{ctx}");
        assert_eq!(run_hook_with(&post, r#"{"hook_event_name":"PostToolUse"}"#), "", "delivered once");
        assert!(flow::settle_delivered(&store, slug).unwrap());

        // Trying to stop with comments waiting sends Claude back to answer them.
        flow::reply(&store, slug, &th.id, "and log it", Author::You).unwrap();
        flow::submit(&store, slug).unwrap();
        let stop = hook_cmd(&v, "Stop", 0);
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&stop, r#"{"hook_event_name":"Stop"}"#)).unwrap();
        assert_eq!(out["decision"], "block");
        assert!(out["reason"].as_str().unwrap().contains("User [new]: and log it"));
        assert_eq!(run_hook_with(&stop, r#"{"hook_event_name":"Stop","stop_hook_active":true}"#), "", "and then lets it stop");

        // With a prompt; and a session from before, whose hooks still name it `plan`, gets them too.
        flow::reply(&store, slug, &th.id, "one more", Author::You).unwrap();
        flow::submit(&store, slug).unwrap();
        let prompt = hook_cmd(&v, "UserPromptSubmit", 1);
        assert!(run_hook_with(&prompt, r#"{"hook_event_name":"UserPromptSubmit"}"#).contains("one more"));
        flow::reply(&store, slug, &th.id, "last", Author::You).unwrap();
        flow::submit(&store, slug).unwrap();
        assert!(run_hook_with(&format!("{post} plan"), r#"{"hook_event_name":"PostToolUse"}"#).contains("last"));
    }

    #[test]
    fn session_start_gives_the_session_its_job() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let item = store.item_dir("s-abc");
        std::fs::create_dir_all(&item).unwrap();
        std::fs::write(item.join("item.json"), r#"{"title":"Fix retry loop","status":"in_progress"}"#).unwrap();
        let p = write_settings(&store, &tools, "s-abc", &agent(), &item, &[]).unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        // Where the item doc is, so prompts can just say "the item doc", and how to change it.
        assert!(out.contains(&format!("The item doc is {}", item.join("doc.md").display())), "{out}");
        assert!(out.contains("`edit_doc`") && out.contains("`write_doc`") && out.contains("`read_doc`"), "{out}");
        assert!(out.contains("## Existing work") && out.contains("gh pr checkout"), "{out}");
        assert!(out.contains("kind=\"question\"") && out.contains("conclusions"), "{out}");
        assert!(out.contains("`reply_comment`") && out.contains("Only the user resolves"), "{out}");
        // No GitHub tags: nothing to say about existing PRs.
        assert!(!out.contains("closedByPullRequestsReferences") && !out.contains("Existing work on"), "{out}");
    }

    #[test]
    fn the_session_knows_where_to_find_existing_prs() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let item = store.item_dir("s-abc");
        std::fs::create_dir_all(&item).unwrap();
        let context = |tags: &str| {
            std::fs::write(item.join("item.json"), format!(r#"{{"title":"T","tags":{tags}}}"#)).unwrap();
            let p = write_settings(&store, &tools, "s-abc", &agent(), &item, &[]).unwrap();
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap();
            run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap())
        };
        let issue = context(r#"{"repo":"acme/web","issue":"42","kind":"issue"}"#);
        assert!(issue.contains("Existing work on issue #42 in acme/web"), "{issue}");
        assert!(issue.contains("gh issue view 42 -R acme/web --json closedByPullRequestsReferences"), "{issue}");
        assert!(issue.contains("repos/acme/web/issues/42/timeline") && issue.contains("gh pr diff <number> -R acme/web"), "{issue}");
        let pr = context(r#"{"repo":"acme/web","pr":"7","kind":"pr"}"#);
        assert!(pr.contains("this item is pull request #7 in acme/web") && pr.contains("gh pr diff 7 -R acme/web"), "{pr}");
    }
}
