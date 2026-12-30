//! Per-item Claude Code `settings.json`: hooks that add context and the saved highlight,
//! permission rules that make anything that posts or pushes ask first, and the item's
//! `mcp.json`, which gives it Docket's tools for its own item (see `mcp.rs`).
//!
//! What a session may do comes from its agent (`agent.rs`): its tools, and its Claude settings
//! (`agents/<name>/settings.json`), with its workspace's layered on (`workspace.rs` defines how the
//! layers combine). Docket merges a baseline over those that neither can turn off. "The agent" below
//! means the agent with that layer.
//!
//! The permission mode is the item's, not the agent's: Claude's `plan` until you approve the plan,
//! then the mode you approved it with (`acceptEdits` or `default`, see `flow.rs`). An agent's own
//! `defaultMode` is ignored, and `bypassPermissions` is never used.
//!
//! # Sandbox
//!
//! Item sessions run in Claude Code's built-in sandbox with no way out (`failIfUnavailable`, no
//! unsandboxed retries), so shell commands run without prompting.
//! - **Network:** only the agent's `sandbox.network.allowedDomains` (`strictAllowlist`). `WebSearch` and `WebFetch`
//!   follow the permission rules, not this list.
//! - **Secrets:** `GITHUB_TOKEN` and `GH_TOKEN` are hidden unless the agent's
//!   `sandbox.credentials.envVars` lists them (`gh`'s own login still works), and `~/.ssh` and
//!   `~/.aws` are always blocked.
//! - **Reads:** only the item's folders: its data folder and its workspace's directories
//!   (e.g. the repo's worktree). Claude's file tools refuse a path elsewhere
//!   (`blockFileToolReadsOutsideWorkingDirectories`). For shell commands the sandbox denies the
//!   home folder (`denyRead`) and lists what's open in it (`allowRead`). Not
//!   `blockReadsOutsideWorkingDirectories`: it asks about every shell command whose paths it can't
//!   check up front (a `cd`, a subshell), which a hook can't answer, so sessions stalled on a dialog
//!   while planning. Shell commands also read
//!   [`TOOL_CONFIGS`] (`gh`'s login, in its config and the login keychain, its extensions such as
//!   `gh stack`, and git's config), the
//!   package caches and the clone's shared `.git`. An agent that
//!   needs more, such as a toolchain in the home folder, lists it in its settings'
//!   `sandbox.filesystem.allowRead`.
//! - **Writes:** the item's folder. If the agent has `Edit` or `Write`, also its worktrees, the clone's shared
//!   `.git` (not its hooks or config) so commits work, and the package managers' download caches.
//! - **Locked:** the item's Docket files, its Claude settings and the guidance Docket put in its
//!   `.claude/`, every agent and every workspace's own files, so a session can't widen what it may do. The item doc (`doc.md`), the plan
//!   (`plan.md`), the brief (`brief.md`) and their history too, for its tools as well as its shell
//!   commands: Claude changes the docs only through the MCP tools, which record each change as a
//!   version, and the brief is the user's alone (see `itemdoc.rs`).
//! - **Git remotes:** GitHub remotes go over HTTPS with `gh`'s login, not SSH ([`git_env`]).
//! - On Linux the sandbox needs `bubblewrap` and `socat`.
//!
//! # Hooks
//!
//! Docket's hooks run after any the agent's settings add. Every session gets a `PreToolUse` on
//! `Bash` (`bash_hook.py`). It asks before any `gh api` call that writes, so an agent may allow
//! `Bash(gh api:*)` for reading: a hook's `ask` beats an allow rule. It allows a command whose
//! commands it can see, because Claude otherwise asks before any command with a variable or a loop,
//! sandbox or not; deny and ask rules still apply over a hook's `allow`. The item's session also
//! gets `SessionStart` (the item's context), `UserPromptSubmit` (the saved highlight, comments),
//! and `PreToolUse` and `PermissionRequest` on `ExitPlanMode` (`plan_hook.py`). Before you approve,
//! it hands the plan to Docket, which records it as `plan.md` by Claude (`itemdoc::PRESENTED`), and
//! declines the call, so the plan waits for you in Docket instead of in Claude's dialog. Once you
//! approve, the session calls it again and the hook answers Claude's approval for you, switching
//! the same session to the mode you chose (`setMode`). Neither a PreToolUse allow nor an allow rule
//! can change the mode; only a PermissionRequest answer can.
//!
//! Gotcha: the session can still use the user's GitHub login, and the default agents have GitHub on
//! their network list, so a hijacked session could send data out through GitHub.
use crate::store::{Store, DocketBinding, write_atomic};
use crate::docket::Prepared;
use crate::tools::Tools;
use crate::agent::{Agent, Output, HIDDEN_ENV};
use serde_json::{json, Value};
use std::io;
use std::path::{Path, PathBuf};

const SELECTION_HOOK: &str = include_str!("../hooks/selection_hook.py");
const SESSION_START: &str = include_str!("../hooks/session_start.py");
const COMMENTS_HOOK: &str = include_str!("../hooks/comments_hook.py");
const BASH_HOOK: &str = include_str!("../hooks/bash_hook.py");
const PLAN_HOOK: &str = include_str!("../hooks/plan_hook.py");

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

/// What tools read in the home folder outside the item's folders: `gh`'s login and git's config.
/// With reads kept to the working directories, a shell command can read only these, the package
/// caches and the clone's shared `.git` besides (see [`sandbox_json`]).
///
/// `gh` keeps its token in the macOS login keychain, which it opens as a file, so without
/// `login.keychain-db` it reports its token invalid. Only that file, not the folder: other
/// keychains stay closed, and the keychain's own access rules still decide which items a
/// program may read.
pub const TOOL_CONFIGS: &[&str] =
    &[".config/gh", ".local/share/gh", ".gitconfig", ".config/git", "Library/Keychains/login.keychain-db"];

/// Environment for an item session's git: GitHub remotes go over HTTPS with `gh`'s login instead
/// of SSH, which the sandbox blocks (`~/.ssh` is never readable). The session can already use that
/// login through `gh`, so this opens nothing new. Set through `GIT_CONFIG_*`, so the user's git
/// config and the clone's stay as they are. Pushing still asks (`Bash(git push:*)`).
pub fn git_env(tools: &Tools) -> Vec<(String, String)> {
    let gh = tools.which("gh").map(|p| p.display().to_string()).unwrap_or_else(|| "gh".into());
    let pairs = [
        ("url.https://github.com/.insteadOf", "git@github.com:".to_string()),
        ("url.https://github.com/.insteadOf", "ssh://git@github.com/".to_string()),
        // An empty helper first clears any other helper for GitHub, as `gh auth setup-git` does.
        ("credential.https://github.com.helper", String::new()),
        ("credential.https://github.com.helper", format!("!{} auth git-credential", sh_quote(&gh))),
    ];
    let mut env = vec![("GIT_CONFIG_COUNT".to_string(), pairs.len().to_string())];
    for (i, (k, v)) in pairs.into_iter().enumerate() {
        env.push((format!("GIT_CONFIG_KEY_{i}"), k.to_string()));
        env.push((format!("GIT_CONFIG_VALUE_{i}"), v));
    }
    env
}

/// Secrets kept from the session's own Read tool (the sandbox already hides them from commands).
pub const SECRET_READS: &[&str] = &["Read(~/.ssh/**)", "Read(~/.aws/**)"];

/// Claude Code's form for an absolute path in a permission rule: `//abs/path`.
pub fn rule_path(p: &Path) -> String {
    format!("/{}", p.display())
}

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
    write_atomic(&bin.join("bash_hook.py"), BASH_HOOK.as_bytes())?;
    write_atomic(&bin.join("plan_hook.py"), PLAN_HOOK.as_bytes())?;
    // Hooks of older sessions may still name these.
    let _ = std::fs::remove_file(bin.join("doc_guard.py"));
    let _ = std::fs::remove_file(bin.join("gh_api_hook.py"));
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

/// Docket's part of the sandbox for an item session running `agent`: required (no unsandboxed
/// fallback), shell commands auto-allowed inside it, a strict network list (the agent's
/// `allowedDomains` add to it), and [`HIDDEN_ENV`] kept out unless the agent's
/// `credentials.envVars` names them. If the agent writes its workspace, `dirs` (the item's
/// worktree, or its workspace's folder) and the shared `.git` of each are writable, so commits work,
/// except a `.git`'s hooks and config, which could run code later. Otherwise `dirs` can't be written.
pub fn sandbox_json(agent: &Agent, dirs: &[PathBuf]) -> Value {
    let home = std::env::var_os("HOME").filter(|h| !h.is_empty()).map(PathBuf::from);
    // Shell commands read only the working directories and these (reads are kept to the item's folders).
    let mut read: Vec<PathBuf> = dirs.iter().filter_map(|d| common_git_dir(d)).collect();
    if let Some(home) = &home {
        read.extend(TOOL_CONFIGS.iter().map(|c| home.join(c)));
        read.extend(package_caches(home));
    }
    let (allow, deny): (Vec<PathBuf>, Vec<PathBuf>) = if agent.writes_workspace() {
        let git: Vec<PathBuf> = dirs.iter().filter_map(|d| common_git_dir(d)).collect();
        let mut allow: Vec<PathBuf> = dirs.to_vec();
        allow.extend(git.iter().cloned());
        if let Some(home) = std::env::var_os("HOME").filter(|h| !h.is_empty()) {
            allow.extend(package_caches(Path::new(&home)));
        }
        // A workspace's own folder can be a repo itself (one with nothing committed).
        let own = dirs.iter().map(|d| d.join(".git")).filter(|g| g.is_dir());
        (allow, git.iter().cloned().chain(own).flat_map(|g| [g.join("hooks"), g.join("config")]).collect())
    } else {
        (vec![], dirs.to_vec())
    };
    let named = |v: &str| {
        agent.settings["sandbox"]["credentials"]["envVars"].as_array().into_iter().flatten().any(|e| e["name"] == v)
    };
    let env: Vec<Value> = HIDDEN_ENV.iter().filter(|v| !named(v)).map(|v| json!({ "name": v, "mode": "deny" })).collect();
    json!({
        "enabled": true,
        "autoAllowBashIfSandboxed": true,
        "failIfUnavailable": true,
        "allowUnsandboxedCommands": false,
        "network": { "allowedDomains": [], "strictAllowlist": true },
        "credentials": { "envVars": env },
        "filesystem": { "denyRead": home.iter().collect::<Vec<_>>(), "allowRead": read, "allowWrite": allow, "denyWrite": deny },
    })
}

/// `over` merged into `under`: objects key by key, arrays as a union (`under`'s first), and
/// anything else replaced by `over`.
pub fn merge(under: &mut Value, over: Value) {
    match (under, over) {
        (Value::Object(a), Value::Object(b)) => {
            for (k, v) in b {
                match a.get_mut(&k) {
                    Some(x) => merge(x, v),
                    None => {
                        a.insert(k, v);
                    }
                }
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            for v in b {
                if !a.contains(&v) {
                    a.push(v);
                }
            }
        }
        (a, b) => *a = b,
    }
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
    /// The agent it runs.
    pub agent: &'a Agent,
    /// Hook scripts' folder.
    pub bin: &'a Path,
    /// Docket's item folder (`items/<slug>`), which the hooks read.
    pub item: &'a Path,
    /// The item's data folder, Claude's working directory, where the item doc lives.
    pub data: &'a Path,
    /// The directories its workspace prepared (e.g. a git worktree).
    pub dirs: &'a [PathBuf],
    /// Files the session may read but not edit or write.
    pub locked: &'a [PathBuf],
    /// Claude's permission mode: `plan` until the plan is approved, then the approved one.
    pub mode: &'a str,
}

/// Claude settings for an item session: its agent's settings with Docket's baseline merged over
/// them ([`merge`]). `dirs` become `permissions.additionalDirectories`: file access only; unlike
/// `--add-dir`, no skills or agents load from them. `locked` are its `item.json` (and the copy in
/// its docket), which change through the MCP tools, Docket's flow state, its own Claude config, and
/// every agent and workspace.
///
/// Deny wins over ask and allow in Claude Code, so no agent can unlock what Docket locks. Docket's
/// scalars win too (the sandbox stays on, and the permission mode is `default`, never bypassed), and the agent
/// can't turn hooks off. Merging and publishing always ask: allow rules that would cover them are
/// dropped. Pushing, opening PRs and commenting ask unless the agent's rules name them.
pub fn settings_json(tools: &Tools, s: &SessionSettings) -> Value {
    let cmd = |script: &str| {
        json!({ "type": "command", "command": hook_command(tools, &s.bin.join(script), s.item) })
    };
    let hook = |script: &str| json!([{ "hooks": [cmd(script)] }]);
    // Claude Code's Edit rules cover every file-editing tool; a Write rule never matches.
    let edit_rules = |p: &Path| [format!("Edit({})", rule_path(p))];
    let rules = s.agent.rules();
    let named = |r: &&str| [&rules.allow, &rules.ask, &rules.deny].iter().any(|l| l.iter().any(|x| x == r));
    let mut ask: Vec<String> = Vec::new();
    for o in Output::ALL {
        let always = Output::EXPLICIT.contains(&o);
        ask.extend(o.rules().iter().filter(|r| always || !named(r)).map(|r| r.to_string()));
    }
    // Edits in its own folders need no dialog, for an agent that writes its workspace: allow rules
    // for exactly those folders, rather than `defaultMode: acceptEdits`, which accepts edits in any
    // folder the session can reach. Locked files are denied, and deny wins.
    let mut allow = crate::mcp::allow_rules();
    if s.agent.writes_workspace() {
        allow.extend(std::iter::once(s.data).chain(s.dirs.iter().map(PathBuf::as_path)).flat_map(|d| edit_rules(&d.join("**"))));
    }
    let mut deny: Vec<String> = s.locked.iter().flat_map(|p| edit_rules(p)).collect();
    if !s.agent.writes_workspace() {
        deny.extend(s.dirs.iter().flat_map(|d| edit_rules(&d.join("**"))));
    }
    // The item doc and the plan change only through the MCP tools, and the brief is the user's alone.
    let doc = s.data.join(crate::itemdoc::DOC);
    let brief = s.data.join(crate::itemdoc::BRIEF);
    let plan = s.data.join(crate::itemdoc::PLAN);
    let presented = s.data.join(crate::itemdoc::PRESENTED);
    deny.extend(edit_rules(&doc));
    // The guidance Docket installs (`workspace::install_guidance`).
    let claude = s.data.join(".claude");
    deny.extend(edit_rules(&claude.join("**")));
    deny.extend(edit_rules(&presented));
    deny.extend(edit_rules(&brief));
    deny.extend(edit_rules(&plan));
    deny.extend(SECRET_READS.iter().map(|r| r.to_string()));
    let mut sandbox = sandbox_json(s.agent, s.dirs);
    // The home folder is denied to shell commands; the item's own folders are open.
    if let Some(r) = sandbox["filesystem"]["allowRead"].as_array_mut() {
        for d in [s.data, s.item].into_iter().chain(s.dirs.iter().map(PathBuf::as_path)) {
            r.insert(0, json!(d));
        }
    }
    if let Some(d) = sandbox["filesystem"]["denyWrite"].as_array_mut() {
        d.push(json!(doc));
        d.push(json!(claude));
        d.push(json!(brief));
        d.push(json!(plan));
        d.push(json!(presented));
        d.push(json!(s.item.join(crate::itemdoc::HISTORY)));
    }
    // A `gh api` call that writes asks, even when the agent allows `gh api`; a command whose
    // commands can be seen runs without Claude's dialog for variables and loops.
    let bash = json!({ "matcher": "Bash", "hooks": [cmd("bash_hook.py")] });
    // The plan Claude presents becomes the Plan doc, and waits for you there; once you approve it,
    // the same hook approves Claude's dialog in the mode you chose.
    let plan_hook = json!({ "matcher": "ExitPlanMode", "hooks": [cmd("plan_hook.py")] });
    let hooks = json!({
        "SessionStart": hook("session_start.py"),
        // The saved highlight, and comments submitted in Docket (see `delivery`).
        "UserPromptSubmit": json!([{ "hooks": [cmd("selection_hook.py"), cmd("comments_hook.py")] }]),
        "PreToolUse": [bash, plan_hook.clone()],
        "PermissionRequest": [plan_hook],
        "PostToolUse": hook("comments_hook.py"),
        "Stop": hook("comments_hook.py"),
    });
    let base = json!({
        "hooks": hooks,
        // Claude writes its plan file in plan mode; keep it in the data folder it can reach.
        "plansDirectory": ".plans",
        "permissions": {
            "defaultMode": s.mode,
            // Reads stay in the item's folders: see the module doc.
            "blockFileToolReadsOutsideWorkingDirectories": true,
            "allow": allow,
            "ask": ask,
            "deny": deny,
            "additionalDirectories": s.dirs,
        },
        "sandbox": sandbox,
    });
    let mut v = if s.agent.settings.is_object() { s.agent.settings.clone() } else { json!({}) };
    if let Some(o) = v.as_object_mut() {
        o.remove("disableAllHooks");
    }
    merge(&mut v, base);
    if let Some(allow) = v["permissions"]["allow"].as_array_mut() {
        allow.retain(|r| !r.as_str().is_some_and(|r| crate::agent::covers(r, &Output::EXPLICIT)));
    }
    v
}

/// `items/<slug>/settings.json`.
pub fn settings_path(store: &Store, slug: &str) -> PathBuf {
    store.item_dir(slug).join("settings.json")
}

/// Write the settings for the item's session, running `agent`, and return their path. Its
/// permission mode is the item's: `plan` until you approve the plan (`flow::Flow::mode`).
pub fn write_settings(store: &Store, tools: &Tools, slug: &str, agent: &Agent, data: &Path, dirs: &[PathBuf]) -> io::Result<PathBuf> {
    let bin = install_scripts(store)?;
    let item = store.item_dir(slug);
    std::fs::create_dir_all(item.join("notes"))?;
    let path = settings_path(store, slug);
    let mode = crate::flow::read(store, slug).mode.unwrap_or_else(|| "plan".into());
    let locked = vec![
        item.join("item.json"),
        store.dockets_dir().join("*").join("items").join(slug).join("item.json"),
        // Its own Claude config, and any left from the two sessions items had before.
        item.join("settings*.json"),
        item.join("mcp*.json"),
        // The item's flow: Docket alone writes it (see `flow`).
        item.join(crate::flow::FLOW_FILE),
        item.join(crate::flow::COMMENTS_FILE),
        item.join(crate::flow::OUTBOX).join("**"),
        item.join(crate::flow::DELIVERED).join("**"),
        item.join(crate::itemdoc::HISTORY).join("**"),
        // What sessions may do: no session widens its own agent or its workspace's rules.
        crate::agent::dir(store).join("**"),
        store.workspaces_dir().join("*").join("workspace.json"),
        store.workspaces_dir().join("*").join(crate::workspace::SETTINGS),
        store.workspaces_dir().join("*").join(crate::workspace::GUIDANCE),
        store.workspaces_dir().join("*").join(crate::workspace::RULES).join("**"),
        store.workspaces_dir().join("*").join(crate::workspace::SKILLS).join("**"),
    ];
    let s = SessionSettings { agent, bin: &bin, item: &item, data, dirs, locked: &locked, mode: &mode };
    let v = settings_json(tools, &s);
    if let Some(p) = path.parent() {
        std::fs::create_dir_all(p)?;
    }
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
/// folder is and what its workspace prepared for it.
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
    fn agent() -> Agent {
        crate::agent::builtin(crate::agent::BUILD).unwrap()
    }

    /// An agent that changes no code.
    fn planner() -> Agent {
        crate::agent::parse("look", "---\ndisallowedTools: Edit, Write, NotebookEdit\n---\nLook.", Some(r#"{"permissions":{"allow":["Bash(gh api:*)"],"deny":["Bash(git push:*)","Bash(gh pr create:*)","Bash(gh pr comment:*)"]}}"#)).unwrap()
    }

    /// An agent with these settings and Claude's default tools.
    fn with_settings(v: Value) -> Agent {
        crate::agent::parse("x", "Do it.", Some(&v.to_string())).unwrap()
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

    fn settings_with(agent: &Agent) -> serde_json::Value {
        settings_as(agent, "default")
    }

    fn settings_as(agent: &Agent, mode: &str) -> serde_json::Value {
        let dirs = vec![PathBuf::from("/w/code/wt")];
        let locked = vec![PathBuf::from("/i/item.json")];
        let s = SessionSettings { agent, bin: Path::new("/b"), item: Path::new("/i"), data: Path::new("/d"), dirs: &dirs, locked: &locked, mode };
        settings_json(&Tools::current(), &s)
    }

    #[test]
    fn reads_stay_in_the_items_folders() {
        for mode in ["plan", "default"] {
            let v = settings_as(&agent(), mode);
            assert_eq!(v["permissions"]["blockFileToolReadsOutsideWorkingDirectories"], true);
            assert!(v["permissions"].get("blockReadsOutsideWorkingDirectories").is_none(), "it asks about any `cd`: {v}");
            let home = std::env::var("HOME").unwrap();
            assert_eq!(v["sandbox"]["filesystem"]["denyRead"], json!([home]), "shell commands read none of home…");
            assert_eq!(v["permissions"]["additionalDirectories"], json!(["/w/code/wt"]));
            assert!(!strs(&v["permissions"]["allow"]).iter().any(|r| r.starts_with("Read(")), "no read allowed beyond them");
            let read = strs(&v["sandbox"]["filesystem"]["allowRead"]);
            for d in ["/w/code/wt", "/d", "/i"] {
                assert!(read.contains(&d.to_string()), "…but the item's folders: {read:?}");
            }
            assert!(read.iter().any(|p| p.ends_with("/.config/gh")), "gh's login: {read:?}");
            assert!(read.iter().any(|p| p.ends_with("/Library/Keychains/login.keychain-db")), "gh's token: {read:?}");
            assert!(!read.iter().any(|p| p.ends_with("/Library/Keychains")), "not every keychain");
            assert!(!read.iter().any(|p| p.ends_with("/.ssh") || p.ends_with("/.aws")));
        }
    }

    fn strs(v: &serde_json::Value) -> Vec<String> {
        v.as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn settings_ask_before_posting() {
        let v = settings();
        // Not acceptEdits: in that mode Claude asks about any shell command with a variable or loop,
        // even in the sandbox, which stops an agent's first `R=o/r; gh … $R`.
        assert_eq!(v["permissions"]["defaultMode"], "default");
        let allow = strs(&v["permissions"]["allow"]);
        for r in ["Edit(//d/**)", "Edit(//w/code/wt/**)"] {
            assert!(allow.contains(&r.to_string()), "its folders' edits need no dialog: {allow:?}");
        }
        let ask = strs(&v["permissions"]["ask"]);
        assert!(ask.contains(&"Bash(gh pr comment:*)".into()));
        assert!(!ask.contains(&"Bash(git push:*)".into()), "the build agent allows pushing");
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(
            v["permissions"]["allow"],
            json!([
                "WebSearch",
                "Bash(gh api:*)",
                "Bash(git push:*)",
                "Bash(gh pr create:*)",
                "Bash(gh pr edit:*)",
                "Bash(gh stack submit:*)",
                "Bash(gh stack push:*)",
                "mcp__docket",
                "Edit(//d/**)",
                "Edit(//w/code/wt/**)"
            ])
        );
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//i/item.json)", "Read(~/.ssh/**)", "Read(~/.aws/**)"] {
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
    fn git_in_the_session_reaches_github_over_https_with_gh_and_gh_stack_loads() {
        let t = tempfile::tempdir().unwrap();
        let git = |args: &[&str]| {
            let o = std::process::Command::new("git").args(args).current_dir(t.path()).envs(git_env(&Tools::current())).output().unwrap();
            String::from_utf8_lossy(&o.stdout).trim().to_string()
        };
        git(&["init", "-q"]);
        git(&["remote", "add", "origin", "git@github.com:acme/api.git"]);
        assert_eq!(git(&["ls-remote", "--get-url", "origin"]), "https://github.com/acme/api.git", "not SSH, which the sandbox blocks");
        let helpers = git(&["config", "--get-all", "credential.https://github.com.helper"]);
        assert!(helpers.ends_with("auth git-credential"), "{helpers}");
        // gh's extensions (gh stack) are readable to shell commands.
        assert!(TOOL_CONFIGS.contains(&".local/share/gh"));
    }

    #[test]
    fn the_item_session_researches_builds_and_changes_the_doc_only_through_its_tools() {
        let v = settings();
        let deny = strs(&v["permissions"]["deny"]);
        for r in ["Edit(//d/doc.md)", "Edit(//d/brief.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(!deny.iter().any(|r| r.contains("/w/code/wt") || r.starts_with("Web")), "the worktree is writable: {deny:?}");
        assert!(strs(&v["permissions"]["allow"]).contains(&"WebSearch".into()));
        assert!(strs(&v["permissions"]["ask"]).contains(&"WebFetch".into()), "you see each URL");
        // Its shell commands can't write the doc or its history either.
        let sb_deny = strs(&v["sandbox"]["filesystem"]["denyWrite"]);
        assert!(sb_deny.contains(&"/d/doc.md".into()) && sb_deny.contains(&"/d/brief.md".into()) && sb_deny.contains(&"/i/history.git".into()), "{sb_deny:?}");
        let pre = &v["hooks"]["PreToolUse"];
        assert_eq!((pre[0]["matcher"].as_str(), pre[1]["matcher"].as_str()), (Some("Bash"), Some("ExitPlanMode")), "{pre}");
        assert!(pre[1]["hooks"][0]["command"].as_str().unwrap().contains("plan_hook.py"), "{pre}");
        assert_eq!(v["hooks"]["PermissionRequest"], json!([pre[1]]), "the same hook answers Claude's plan approval");
    }

    #[test]
    fn a_read_only_agent_changes_no_code() {
        let v = settings_with(&planner());
        let deny = strs(&v["permissions"]["deny"]);
        assert!(!strs(&v["permissions"]["allow"]).iter().any(|r| r.starts_with("Edit(")), "no edits allowed");
        for r in ["Edit(//w/code/wt/**)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // Its shell commands can't write the worktree either; it's still readable.
        assert_eq!(v["sandbox"]["filesystem"]["allowWrite"], json!([]));
        assert_eq!(v["sandbox"]["filesystem"]["denyWrite"], json!(["/w/code/wt", "/d/doc.md", "/d/.claude", "/d/brief.md", "/d/plan.md", "/d/.presented-plan.md", "/i/history.git"]));
        assert_eq!(v["permissions"]["additionalDirectories"][0], "/w/code/wt");
        assert_eq!(v["sandbox"]["failIfUnavailable"], true);
    }

    #[test]
    fn agents_merge_and_publish_nothing_unasked() {
        let build = settings();
        let (ask, deny) = (strs(&build["permissions"]["ask"]), strs(&build["permissions"]["deny"]));
        for r in ["Bash(gh pr merge:*)", "Bash(gh stack merge:*)", "Bash(npm publish:*)", "Bash(gh release create:*)"] {
            assert!(ask.contains(&r.to_string()) && !deny.contains(&r.to_string()), "{r}: {ask:?}");
        }
        let plan = settings_with(&planner());
        let deny = strs(&plan["permissions"]["deny"]);
        for r in ["Bash(git push:*)", "Bash(gh pr create:*)", "Bash(gh pr comment:*)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        assert!(strs(&plan["permissions"]["ask"]).contains(&"Bash(gh pr merge:*)".into()));
        // Both read GitHub's API without a dialog; the hook asks before a call that writes.
        assert!(strs(&plan["permissions"]["allow"]).contains(&"Bash(gh api:*)".into()));
        assert!(!strs(&plan["permissions"]["ask"]).contains(&"Bash(gh api:*)".into()));
    }

    #[test]
    fn the_session_runs_in_the_items_mode_not_its_agents() {
        for m in ["plan", "acceptEdits", "default"] {
            let v = settings_as(&with_settings(json!({ "permissions": { "defaultMode": "bypassPermissions" } })), m);
            assert_eq!(v["permissions"]["defaultMode"], m);
        }
        // Plans are written in the item's data folder, which the session can reach.
        assert_eq!(settings()["plansDirectory"], ".plans");
    }

    #[test]
    fn the_plan_claude_presents_becomes_the_plan_doc_and_waits_for_you() {
        let t = tempfile::tempdir().unwrap();
        let (store, v) = flow_item(&t);
        let data = store.docket_item_dir("web", "manual-aaaaaaaaaaaa");
        let pre = v["hooks"]["PreToolUse"][1]["hooks"][0]["command"].as_str().unwrap().to_string();
        let event = json!({ "hook_event_name": "PreToolUse", "tool_name": "ExitPlanMode", "tool_input": { "plan": "# Plan\n\nDo it." } });
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&pre, &event.to_string())).unwrap();
        // Docket records it as Claude's version of the plan (`itemdoc::record_external`).
        assert_eq!(std::fs::read_to_string(data.join(crate::itemdoc::PRESENTED)).unwrap(), "# Plan\n\nDo it.\n");
        assert_eq!(out["hookSpecificOutput"]["permissionDecision"], "deny");
        assert!(out["hookSpecificOutput"]["permissionDecisionReason"].as_str().unwrap().contains("wait"), "{out}");
        // An empty plan is sent back.
        let event = json!({ "hook_event_name": "PreToolUse", "tool_name": "ExitPlanMode", "tool_input": { "plan": " " } });
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&pre, &event.to_string())).unwrap();
        assert_eq!(out["hookSpecificOutput"]["permissionDecision"], "deny");
        assert_eq!(std::fs::read_to_string(data.join(crate::itemdoc::PRESENTED)).unwrap(), "# Plan\n\nDo it.\n", "kept");
        // Before you approve, Claude's approval step isn't answered (it never gets there anyway).
        let ask = json!({ "hook_event_name": "PermissionRequest", "tool_name": "ExitPlanMode", "tool_input": { "plan": "# Plan" } });
        assert_eq!(run_hook_with(&pre, &ask.to_string()).trim(), "");
    }

    #[test]
    fn once_you_approve_the_same_session_leaves_plan_mode_in_your_mode() {
        let t = tempfile::tempdir().unwrap();
        let (store, v) = flow_item(&t);
        let slug = "manual-aaaaaaaaaaaa";
        let data = store.docket_item_dir("web", slug);
        std::fs::write(crate::flow::doc_dir(&store, slug).join(crate::itemdoc::PLAN), "# Plan\n").unwrap();
        crate::flow::approve(&store, slug, crate::flow::Approval::AcceptEdits).unwrap();
        let cmd = v["hooks"]["PermissionRequest"][0]["hooks"][0]["command"].as_str().unwrap().to_string();
        let input = json!({ "plan": "# Plan\n\nDo it.", "planFilePath": "/d/.plans/p.md" });
        // PreToolUse lets the call through, and doesn't present it again.
        let pre = json!({ "hook_event_name": "PreToolUse", "tool_name": "ExitPlanMode", "tool_input": input });
        assert_eq!(run_hook_with(&cmd, &pre.to_string()).trim(), "");
        assert!(!data.join(crate::itemdoc::PRESENTED).exists());
        // PermissionRequest approves it, with its own input, and switches the session's mode.
        let ask = json!({ "hook_event_name": "PermissionRequest", "tool_name": "ExitPlanMode", "tool_input": input });
        let out: serde_json::Value = serde_json::from_str(&run_hook_with(&cmd, &ask.to_string())).unwrap();
        let d = &out["hookSpecificOutput"]["decision"];
        assert_eq!(d["behavior"], "allow");
        assert_eq!(d["updatedInput"], input);
        assert_eq!(d["updatedPermissions"], json!([{ "type": "setMode", "mode": "acceptEdits", "destination": "session" }]));
    }

    #[test]
    fn an_agent_cannot_exceed_what_docket_allows() {
        // An agent that asks for everything it can name.
        let greedy = with_settings(json!({
            "permissions": {
                "defaultMode": "bypassPermissions",
                "allow": ["Bash", "Edit", "Write(//i/item.json)", "Read(~/.ssh/**)", "Bash(gh pr merge:*)", "Bash(git push:*)", "Bash(npm test:*)"],
            },
            "sandbox": {
                "enabled": false,
                "allowUnsandboxedCommands": true,
                "network": { "allowedDomains": ["*"], "strictAllowlist": false },
                "credentials": { "envVars": [{ "name": "GITHUB_TOKEN", "mode": "mask" }, { "name": "GH_TOKEN", "mode": "mask" }] },
            },
            "disableAllHooks": true,
        }));
        let v = settings_with(&greedy);
        let allow = strs(&v["permissions"]["allow"]);
        let deny = strs(&v["permissions"]["deny"]);
        let ask = strs(&v["permissions"]["ask"]);
        assert_eq!(v["permissions"]["defaultMode"], "default", "bypassPermissions is dropped");
        // Merging and publishing still ask each time; pushing is the agent's call.
        assert!(!allow.iter().any(|r| r == "Bash" || r.contains("merge")), "{allow:?}");
        assert!(allow.contains(&"Bash(git push:*)".into()) && allow.contains(&"Bash(npm test:*)".into()));
        for r in ["Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(gh pr create:*)"] {
            assert!(ask.contains(&r.to_string()), "{r}: {ask:?}");
        }
        assert!(!ask.contains(&"Bash(git push:*)".into()), "it named push");
        // Docket's locks and the secret folders stay denied, and deny beats allow.
        for r in ["Edit(//i/item.json)", "Read(~/.ssh/**)", "Edit(//d/doc.md)"] {
            assert!(deny.contains(&r.to_string()), "{r}: {deny:?}");
        }
        // The sandbox stays on with no way out, and hooks stay on.
        let sb = &v["sandbox"];
        assert_eq!((sb["enabled"].clone(), sb["failIfUnavailable"].clone(), sb["allowUnsandboxedCommands"].clone()), (json!(true), json!(true), json!(false)));
        assert_eq!(sb["network"]["strictAllowlist"], true);
        assert_eq!(sb["credentials"]["envVars"], json!([{ "name": "GITHUB_TOKEN", "mode": "mask" }, { "name": "GH_TOKEN", "mode": "mask" }]), "it named both tokens");
        assert!(v.get("disableAllHooks").is_none());
        assert!(v["hooks"]["PreToolUse"].is_array());

        // A plain agent gets nothing it didn't ask for.
        let v = settings_with(&with_settings(json!({})));
        assert_eq!(v["sandbox"]["network"]["allowedDomains"], json!([]));
        assert_eq!(v["permissions"]["allow"], json!(["mcp__docket", "Edit(//d/**)", "Edit(//w/code/wt/**)"]), "only its own folders");
        assert!(strs(&v["permissions"]["ask"]).contains(&"Bash(git push:*)".into()), "outputs ask by default");
        assert_eq!(v["sandbox"]["credentials"]["envVars"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn an_agents_own_settings_and_hooks_come_through() {
        let v = settings_with(&with_settings(json!({
            "env": { "RUST_LOG": "debug" },
            "hooks": { "PreToolUse": [{ "matcher": "Edit", "hooks": [{ "type": "command", "command": "fmt" }] }] },
            "sandbox": { "network": { "allowedDomains": ["example.com"] } },
        })));
        assert_eq!(v["env"]["RUST_LOG"], "debug");
        assert_eq!(v["hooks"]["PreToolUse"].as_array().unwrap().len(), 3, "its hook and Docket's two");
        assert_eq!(v["sandbox"]["network"]["allowedDomains"], json!(["example.com"]));
    }

    #[test]
    fn bash_hook_allows_what_it_sees_and_gh_api_writes_ask() {
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("hooks/bash_hook.py");
        let run = |cmd: &str| {
            let input = json!({ "tool_name": "Bash", "tool_input": { "command": cmd } }).to_string();
            run_hook_with(&format!("python3 {}", sh_quote(&script.to_string_lossy())), &input)
        };
        let decision = |out: &str| format!(r#""permissionDecision": "{}""#, out);
        // Variables and loops Claude would stop on, with every command in plain sight.
        for seen in [
            "gh api repos/o/r/pulls --jq '.[].title'",
            "gh api -X GET search/issues -f q=repo:o/r",
            "cd x && gh api graphql -f query='query { viewer { login } }'",
            "git log | head",
            "R=o/r\ngh issue view 67 -R $R --json title\ngh api repos/$R/issues/67/timeline --paginate",
            "for i in 1 2; do gh issue view $i -R o/r --json state; done",
            "git log > $OUT 2>&1",
            "cat > notes/x.md <<'EOF'\nit's $(data)\nEOF\ngh api repos/o/r/issues --jq '.[].title'",
            "cat <<-EOF\n\tit's\n\tEOF\nls",
        ] {
            let out = run(seen);
            assert!(out.contains(&decision("allow")), "{seen}: {out}");
        }
        // A variable or a runner could hide a command a rule is meant to catch: Claude decides.
        for unseen in ["X=$(echo merge); gh pr $X 1", "git $(echo push)", "$CMD x", "eval \"$C\"", "echo x | xargs rm", "cat <<EOF\n$(gh pr merge 1)\nEOF"] {
            assert_eq!(run(unseen), "", "{unseen}");
        }
        for write in [
            "gh api repos/o/r/issues/1/comments -f body=hi",
            "gh api -XPOST repos/o/r/issues",
            "gh api --method=PATCH repos/o/r",
            "gh api -X $M repos/o/r",
            "gh api graphql -f query='mutation { addStar }'",
            "echo $(gh api -X DELETE repos/o/r) | cat",
            "gh api repos/o/r --input body.json",
            "gh api 'unterminated",
            "sh -c 'gh api -X POST repos/o/r'",
            "bash <<'EOF'\ngh api -X POST repos/o/r\nEOF",
        ] {
            let out = run(write);
            assert!(out.contains(&decision("ask")), "{write}: {out}");
        }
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
        assert!(store.bin_dir().join("bash_hook.py").exists());
        let m = write_mcp_config(&store, "s-abc").unwrap();
        assert_eq!(m.file_name().unwrap(), "mcp.json");
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&m).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:s-abc");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        let deny = strs(&v["permissions"]["deny"]);
        let item = store.item_dir("s-abc");
        assert!(deny.contains(&format!("Edit({})", rule_path(&item.join("settings*.json")))), "{deny:?}");
        assert!(deny.contains(&format!("Edit({})", rule_path(&item.join("comments.json")))), "{deny:?}");
        assert!(deny.contains(&format!("Edit({})", rule_path(&item.join("history.git/**")))), "{deny:?}");
        assert!(!deny.iter().any(|r| r.starts_with("Write(")), "Edit rules cover Write; Write rules never match: {deny:?}");
        assert!(!store.bin_dir().join("doc_guard.py").exists());
        // No session can widen its own agent, in any docket.
        let p = crate::agent::dir(&store).join("**");
        assert!(deny.contains(&format!("Edit({})", rule_path(&p))), "{p:?}: {deny:?}");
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
        assert!(out.contains("item.md") && out.contains("doc.md") && out.contains("brief.md"), "{out}");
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
        assert!(out.contains("## Existing work"), "{out}");
        assert!(out.contains(&format!("The plan is {}", item.join("plan.md").display())) && out.contains("ExitPlanMode"), "{out}");
        assert!(!out.contains("worker") && !out.contains("propose_plan") && !out.contains("start_agent"), "{out}");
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
        assert!(issue.contains("gh pr list -R acme/web --state all --search 42") && issue.contains("gh pr diff <number> -R acme/web"), "{issue}");
        let pr = context(r#"{"repo":"acme/web","pr":"7","kind":"pr"}"#);
        assert!(pr.contains("this item is pull request #7 in acme/web") && pr.contains("gh pr diff 7 -R acme/web"), "{pr}");
    }
}
