//! Per-item Claude Code `settings.json`: hooks that add context and the saved highlight,
//! permission rules that make anything that posts or pushes ask first, and the item's
//! `mcp.json`, which gives it Docket's tools for its own item (see `mcp.rs`).
//!
//! What a session may do comes from its agent (`agent.rs`): tool rules, workspace access, network,
//! secrets and outputs. Docket adds a baseline the agent can't turn off, and the flow role adds which
//! doc the session owns (the planning session can't edit the Artifact, nor the build session the plan).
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
//!   `worker.md`, so a session can't widen its own agent.
//! - On Linux the sandbox needs `bubblewrap` and `socat`.
//!
//! Gotcha: the session can still use the user's GitHub login, and the default agents have GitHub on
//! their network list, so a hijacked session could send data out through GitHub.
use crate::settings_session::rule_path;
use crate::store::{Store, DocketBinding, write_atomic};
use crate::docket::Prepared;
use crate::tools::Tools;
use crate::flow::Mode;
use crate::agent::{Filesystem, Permissions};
use serde_json::json;
use std::io;
use std::path::{Path, PathBuf};

const SELECTION_HOOK: &str = include_str!("../hooks/selection_hook.py");
const SESSION_START: &str = include_str!("../hooks/session_start.py");
const COMMENTS_HOOK: &str = include_str!("../hooks/comments_hook.py");
const DOC_GUARD: &str = include_str!("../hooks/doc_guard.py");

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
    write_atomic(&bin.join("doc_guard.py"), DOC_GUARD.as_bytes())?;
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

/// Settings for one of the item's two sessions.
pub struct SessionSettings<'a> {
    /// Its flow role: which doc it owns, and which comments its hooks deliver.
    pub mode: Mode,
    /// What its agent may do.
    pub agent: &'a Permissions,
    /// Hook scripts' folder.
    pub bin: &'a Path,
    /// Docket's item folder (`items/<slug>`), which the hooks read.
    pub item: &'a Path,
    /// The item's data folder, Claude's working directory, where `plan.md` and `artifact.md` live.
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
        json!({ "type": "command", "command": format!("{} {}", hook_command(tools, &s.bin.join(script), s.item), s.mode.as_str()) })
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
    // The doc the other session owns.
    let other = match s.mode {
        Mode::Plan => crate::flow::ARTIFACT,
        Mode::Build => crate::flow::PLAN,
    };
    deny.extend(edit_rules(&s.data.join(other)));
    deny.extend(SECRET_READS.iter().map(|r| r.to_string()));
    json!({
        "hooks": {
            "SessionStart": hook("session_start.py"),
            // The saved highlight, and comments submitted in Docket (see `delivery`).
            "UserPromptSubmit": json!([{ "hooks": [cmd("selection_hook.py"), cmd("comments_hook.py")] }]),
            "PostToolUse": hook("comments_hook.py"),
            "Stop": hook("comments_hook.py"),
            "PreToolUse": json!([{ "matcher": "Edit|Write|MultiEdit|NotebookEdit", "hooks": [cmd("doc_guard.py")] }]),
        },
        "permissions": {
            "defaultMode": "acceptEdits",
            "allow": allow,
            "ask": ask,
            "deny": deny,
            "additionalDirectories": s.dirs,
        },
        "sandbox": sandbox_json(s.agent, s.dirs),
    })
}

/// `items/<slug>/settings.<mode>.json`.
pub fn settings_path(store: &Store, slug: &str, mode: Mode) -> PathBuf {
    store.item_dir(slug).join(format!("settings.{}.json", mode.as_str()))
}

/// Write the settings for one of the item's sessions, running `agent`, and return their path.
pub fn write_settings(store: &Store, tools: &Tools, slug: &str, agent: &Permissions, data: &Path, dirs: &[PathBuf], mode: Mode) -> io::Result<PathBuf> {
    let bin = install_scripts(store)?;
    let item = store.item_dir(slug);
    std::fs::create_dir_all(item.join("notes"))?;
    let path = settings_path(store, slug, mode);
    let locked = vec![
        item.join("item.json"),
        store.dockets_dir().join("*").join("items").join(slug).join("item.json"),
        // Its own Claude config, and the other session's.
        item.join("settings*.json"),
        item.join("mcp*.json"),
        // The item's flow: Docket alone writes these (see `flow`).
        item.join(crate::flow::FLOW_FILE),
        item.join(crate::flow::COMMENTS_FILE),
        item.join(crate::flow::OUTBOX).join("**"),
        item.join(crate::flow::DELIVERED).join("**"),
        // What sessions may do: no session widens its own agent or the worker's rules.
        store.dockets_dir().join("*").join(crate::agent::AGENTS).join("**"),
        store.dockets_dir().join("*").join(crate::worker::FILE),
    ];
    let v = settings_json(tools, &SessionSettings { mode, agent, bin: &bin, item: &item, data, dirs, locked: &locked });
    write_atomic(&path, &serde_json::to_vec_pretty(&v).unwrap())?;
    Ok(path)
}

/// `items/<slug>/mcp.<mode>.json`.
pub fn mcp_path(store: &Store, slug: &str, mode: Mode) -> PathBuf {
    store.item_dir(slug).join(format!("mcp.{}.json", mode.as_str()))
}

/// Write the `--mcp-config` for one of the item's sessions and return its path.
pub fn write_mcp_config(store: &Store, slug: &str, mode: Mode) -> io::Result<PathBuf> {
    let path = mcp_path(store, slug, mode);
    crate::mcp::write_config(store, &path, &crate::mcp::Caller::ItemAs(slug.into(), mode))?;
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

    /// The default agent of the session in `mode`.
    fn agent_for(mode: Mode) -> Permissions {
        crate::agent::builtin(mode.as_str()).unwrap().permissions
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
        let settings = write_settings(&store, &tools, "s-abc", &agent_for(Mode::Plan), &store.item_dir("s-abc"), &[], Mode::Plan).unwrap();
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

    fn settings(mode: Mode) -> serde_json::Value {
        settings_with(mode, &agent_for(mode))
    }

    fn settings_with(mode: Mode, agent: &Permissions) -> serde_json::Value {
        let dirs = vec![PathBuf::from("/w/code/wt")];
        let locked = vec![PathBuf::from("/i/item.json")];
        let s = SessionSettings { mode, agent, bin: Path::new("/b"), item: Path::new("/i"), data: Path::new("/d"), dirs: &dirs, locked: &locked };
        settings_json(&Tools::current(), &s)
    }

    fn strs(v: &serde_json::Value) -> Vec<String> {
        v.as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn settings_ask_before_posting() {
        let v = settings(Mode::Build);
        assert_eq!(v["permissions"]["defaultMode"], "acceptEdits");
        let ask = strs(&v["permissions"]["ask"]);
        assert!(ask.contains(&"Bash(gh pr comment:*)".into()));
        assert!(ask.contains(&"Bash(git push:*)".into()));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//i/item.json)", "Write(//i/item.json)", "Read(~/.ssh/**)", "Read(~/.aws/**)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // Each hook knows which session it runs for.
        assert!(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap().ends_with(" build"));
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
    fn the_build_session_builds_offline_and_leaves_the_plan_alone() {
        let v = settings(Mode::Build);
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["WebSearch", "WebFetch", "Edit(//d/plan.md)", "Write(//d/plan.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(!deny.iter().any(|r| r.contains("/w/code/wt")), "the worktree is writable: {deny:?}");
        assert!(!deny.iter().any(|r| r.contains("artifact.md")), "{deny:?}");
    }

    #[test]
    fn the_planning_session_researches_but_changes_no_code() {
        let v = settings(Mode::Plan);
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//w/code/wt/**)", "Write(//w/code/wt/**)", "Edit(//d/artifact.md)", "Write(//d/artifact.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(!deny.iter().any(|r| r.contains("plan.md") || r.starts_with("Web")), "{deny:?}");
        assert!(strs(&v["permissions"]["allow"]).contains(&"WebSearch".into()));
        assert!(strs(&v["permissions"]["ask"]).contains(&"WebFetch".into()), "you see each URL");
        // Its shell commands can't write the worktree either; it's still readable.
        assert_eq!(v["sandbox"]["filesystem"]["allowWrite"], json!([]));
        assert_eq!(v["sandbox"]["filesystem"]["denyWrite"], json!(["/w/code/wt"]));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["sandbox"]["failIfUnavailable"], true);
    }

    #[test]
    fn the_default_agents_merge_and_publish_nothing() {
        let build = strs(&settings(Mode::Build)["permissions"]["deny"]);
        for r in ["Bash(gh pr merge:*)", "Bash(gh stack merge:*)", "Bash(npm publish:*)", "Bash(gh release create:*)"] {
            assert!(build.contains(&r.to_string()), "{r}: {build:?}");
        }
        let plan = settings(Mode::Plan);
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
        let v = settings_with(Mode::Build, &greedy);
        let allow = strs(&v["permissions"]["allow"]);
        let deny = strs(&v["permissions"]["deny"]);
        let ask = strs(&v["permissions"]["ask"]);
        // Merging, publishing and the rest of the outputs still ask each time.
        assert!(!allow.iter().any(|r| r == "Bash" || r.contains("merge")), "{allow:?}");
        for r in ["Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(git push:*)", "Bash(gh api:*)"] {
            assert!(ask.contains(&r.to_string()), "{r}: {ask:?}");
        }
        // Docket's locks and the secret folders stay denied, and deny beats allow.
        for r in ["Edit(//i/item.json)", "Write(//i/item.json)", "Read(~/.ssh/**)", "Edit(//d/plan.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // The sandbox stays on with no way out.
        let sb = &v["sandbox"];
        assert_eq!((sb["enabled"].clone(), sb["failIfUnavailable"].clone(), sb["allowUnsandboxedCommands"].clone()), (json!(true), json!(true), json!(false)));
        assert_eq!(sb["network"]["strictAllowlist"], true);
        assert_eq!(sb["credentials"]["envVars"], json!([]), "it named both tokens");

        // A plain agent gets nothing it didn't ask for.
        let v = settings_with(Mode::Build, &Permissions::default());
        assert_eq!(v["sandbox"]["network"]["allowedDomains"], json!([]));
        assert_eq!(v["sandbox"]["filesystem"]["allowWrite"], json!([]));
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket"]));
        assert!(strs(&v["permissions"]["deny"]).contains(&"Edit(//w/code/wt/**)".into()));
    }

    #[test]
    fn each_session_has_its_own_files() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let data = store.item_dir("s-abc");
        let p = write_settings(&store, &tools, "s-abc", &agent_for(Mode::Plan), &data, &[], Mode::Plan).unwrap();
        let b = write_settings(&store, &tools, "s-abc", &agent_for(Mode::Build), &data, &[], Mode::Build).unwrap();
        assert_eq!((p.file_name().unwrap(), b.file_name().unwrap()), ("settings.plan.json".as_ref(), "settings.build.json".as_ref()));
        let m = write_mcp_config(&store, "s-abc", Mode::Build).unwrap();
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&m).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:s-abc:build");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        let deny = strs(&v["permissions"]["deny"]);
        let item = store.item_dir("s-abc");
        assert!(deny.contains(&format!("Edit({})", rule_path(&item.join("settings*.json")))), "{deny:?}");
        assert!(deny.contains(&format!("Write({})", rule_path(&item.join("comments.json")))), "{deny:?}");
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

        let sb = sandbox_json(&agent_for(Mode::Build), std::slice::from_ref(&wt));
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
        let settings = write_settings(&store, &tools, "s-abc", &agent_for(Mode::Plan), &store.item_dir("s-abc"), &[], Mode::Plan).unwrap();
        std::fs::write(
            store.item_dir("s-abc").join("item.json"),
            r#"{"title":"Fix retry loop","source":"github-prs","id":"o/n#1","tags":{"repo":"o/n"},"userTags":{"jira":"X-1"},"status":"in_progress","sourceState":"closed"}"#,
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        assert!(out.contains("Fix retry loop"));
        assert!(out.contains("jira=X-1"));
        assert!(out.contains("item.md"));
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

    /// An item in docket `web` with a plan, and the settings of its `mode` session.
    fn flow_item(t: &tempfile::TempDir, mode: Mode) -> (Store, serde_json::Value) {
        let store = Store::new(t.path());
        store.init().unwrap();
        let slug = "manual-aaaaaaaaaaaa";
        let mut i = crate::docket::tests::sample_item(slug);
        let data = store.docket_item_dir("web", slug);
        std::fs::create_dir_all(&data).unwrap();
        i.docket = Some(DocketBinding { name: "web".into(), cwd: data.clone(), dirs: vec![] });
        store.write_item(&i).unwrap();
        write_context(&store, slug, i.docket.as_ref(), &[]).unwrap();
        let p = write_settings(&store, &Tools::current(), slug, &agent_for(mode), &data, &[], mode).unwrap();
        (store, serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap())
    }

    #[test]
    fn comments_reach_the_session_once_whichever_hook_runs() {
        use crate::flow::{self, Author, NewComment};
        let t = tempfile::tempdir().unwrap();
        let (store, v) = flow_item(&t, Mode::Plan);
        let slug = "manual-aaaaaaaaaaaa";
        flow::start_plan(&store, slug).unwrap();
        flow::claim(&store, slug, Mode::Plan).unwrap(); // the opening prompt, already typed in
        flow::settle_delivered(&store, slug).unwrap();
        let post = hook_cmd(&v, "PostToolUse", 0);
        assert_eq!(run_hook_with(&post, r#"{"hook_event_name":"PostToolUse"}"#), "", "nothing waiting");

        let th = flow::add_comment(
            &store,
            slug,
            NewComment { doc: "plan.md".into(), quote: "Use middleware".into(), heading: Some("Approach".into()), body: "why?".into(), ..Default::default() },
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

        // The build session's hook doesn't take the planner's comments.
        flow::reply(&store, slug, &th.id, "one more", Author::You).unwrap();
        flow::submit(&store, slug).unwrap();
        let build_post = post.replace(" plan", " build");
        assert_eq!(run_hook_with(&build_post, r#"{"hook_event_name":"PostToolUse"}"#), "");
        let prompt = hook_cmd(&v, "UserPromptSubmit", 1);
        assert!(run_hook_with(&prompt, r#"{"hook_event_name":"UserPromptSubmit"}"#).contains("one more"));
    }

    #[test]
    fn the_plan_locks_for_a_planning_session_that_is_still_running() {
        let t = tempfile::tempdir().unwrap();
        let (store, v) = flow_item(&t, Mode::Plan);
        let slug = "manual-aaaaaaaaaaaa";
        assert_eq!(v["hooks"]["PreToolUse"][0]["matcher"], "Edit|Write|MultiEdit|NotebookEdit");
        let guard = v["hooks"]["PreToolUse"][0]["hooks"][0]["command"].as_str().unwrap().to_string();
        let data = crate::flow::doc_dir(&store, slug);
        let edit = |p: &str| json!({ "hook_event_name": "PreToolUse", "cwd": data, "tool_name": "Edit", "tool_input": { "file_path": p } }).to_string();
        crate::flow::start_plan(&store, slug).unwrap();
        std::fs::write(data.join("plan.md"), "# Plan\n").unwrap();
        assert_eq!(run_hook_with(&guard, &edit("plan.md")), "", "editable while planning");
        crate::flow::implement(&store, slug, true).unwrap().unwrap();
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&guard, &edit(&data.join("plan.md").display().to_string()))).unwrap();
        assert_eq!(out["hookSpecificOutput"]["permissionDecision"], "deny");
        assert_eq!(run_hook_with(&guard, &edit("notes/a.md")), "", "other files are fine");
    }

    #[test]
    fn session_start_gives_each_session_its_job() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let item = store.item_dir("s-abc");
        std::fs::create_dir_all(&item).unwrap();
        std::fs::write(item.join("item.json"), r#"{"title":"Fix retry loop","status":"in_progress"}"#).unwrap();
        let cmd = |mode| {
            let p = write_settings(&store, &tools, "s-abc", &agent_for(mode), &item, &[], mode).unwrap();
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap();
            v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap().to_string()
        };
        let plan = run_hook(&cmd(Mode::Plan));
        assert!(plan.contains("planning session") && plan.contains("Change no code"), "{plan}");
        assert!(plan.contains(&item.join("plan.md").display().to_string()), "{plan}");
        assert!(plan.contains("won't have your context"), "{plan}");
        assert!(plan.contains("## Existing work") && plan.contains("don't fetch or check out branches"), "{plan}");
        let build = run_hook(&cmd(Mode::Build));
        assert!(build.contains("Existing work") && build.contains("gh pr checkout"), "{build}");
        assert!(build.contains("build session") && build.contains("artifact.md"), "{build}");
        assert!(build.contains("Changed from the plan") && build.contains("kind=\"question\""), "{build}");
        for out in [&plan, &build] {
            assert!(out.contains("`reply_comment`") && out.contains("Only the user resolves"), "{out}");
        }

        // Both know where the plan and the Artifact are, so prompts can just say "the plan".
        for out in [&plan, &build] {
            assert!(out.contains(&format!("The item's plan is {}", item.join("plan.md").display())), "{out}");
        }
        // No GitHub tags: nothing to say about existing PRs.
        assert!(!plan.contains("closedByPullRequestsReferences") && !plan.contains("Existing work on"), "{plan}");

        // Once the plan is locked, the planning session is told so.
        std::fs::write(item.join("flow.json"), r#"{"stage":"build"}"#).unwrap();
        let plan = run_hook(&cmd(Mode::Plan));
        assert!(plan.contains("locked"), "{plan}");
    }

    #[test]
    fn the_planning_session_knows_where_to_find_existing_prs() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let item = store.item_dir("s-abc");
        std::fs::create_dir_all(&item).unwrap();
        let context = |tags: &str, mode| {
            std::fs::write(item.join("item.json"), format!(r#"{{"title":"T","tags":{tags}}}"#)).unwrap();
            let p = write_settings(&store, &tools, "s-abc", &agent_for(mode), &item, &[], mode).unwrap();
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap();
            run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap())
        };
        let issue = context(r#"{"repo":"acme/web","issue":"42","kind":"issue"}"#, Mode::Plan);
        assert!(issue.contains("Existing work on issue #42 in acme/web"), "{issue}");
        assert!(issue.contains("gh issue view 42 -R acme/web --json closedByPullRequestsReferences"), "{issue}");
        assert!(issue.contains("repos/acme/web/issues/42/timeline") && issue.contains("gh pr diff <number> -R acme/web"), "{issue}");
        let pr = context(r#"{"repo":"acme/web","pr":"7","kind":"pr"}"#, Mode::Plan);
        assert!(pr.contains("this item is pull request #7 in acme/web") && pr.contains("gh pr diff 7 -R acme/web"), "{pr}");
        // The build session follows the plan instead of searching.
        let build = context(r#"{"repo":"acme/web","issue":"42","kind":"issue"}"#, Mode::Build);
        assert!(!build.contains("closedByPullRequestsReferences"), "{build}");
    }
}
