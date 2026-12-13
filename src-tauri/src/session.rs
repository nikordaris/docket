//! Opening an item: its workspace directory, settings, Herdr workspace and Claude agent.
use crate::hooks;
use crate::store::{Status, Store, DocketBinding};
use crate::tools::Tools;
use crate::docket::{self, DocketError};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Session {
    pub agent: String,
    pub cwd: PathBuf,
}

#[derive(Debug, thiserror::Error)]
pub enum OpenError {
    #[error("no item `{0}`")]
    NoItem(String),
    #[error(transparent)]
    Workspace(#[from] DocketError),
    #[error("herdr: {0}")]
    Herdr(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

/// The Herdr operations Docket needs.
pub trait Herdr: Send + Sync {
    fn ensure_server(&self) -> Result<(), String>;
    fn agent_exists(&self, name: &str) -> bool;
    /// Close any workspace with this label (left over from an agent that has gone).
    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String>;
    /// Returns the root pane id.
    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String>;
    fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String>;
}

/// Herdr session from `$DOCKET_HERDR_SESSION` (set by `npm run dev` so a dev build never touches
/// the installed app's agents); `None` means Herdr's default session.
pub fn session_from_env() -> Option<String> {
    std::env::var("DOCKET_HERDR_SESSION").ok().filter(|s| !s.is_empty())
}

/// `dk-<hash>` from `<source>-<hash>`.
pub fn agent_name(slug: &str) -> String {
    format!("dk-{}", slug.rsplit('-').next().unwrap_or(slug))
}

/// Open (or attach to) the item's Claude session, in its docket. The docket's workspace plugins
/// prepare the item's directories now (e.g. a git worktree). An item in no docket (from before
/// sources belonged to dockets, with its source gone) runs in its own folder.
pub fn open_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    open(store, tools, herdr, slug)
}

/// End the item's session. Each workspace plugin then releases what it made for the item (the git
/// plugin removes the worktree; commits stay on their branch). The item stays in its
/// docket, with its folder and notes, and the next open prepares it again.
/// The session is always ended. If a plugin fails to release its directories, the item keeps them
/// on record (so ending again retries the cleanup) unless `force`; the failures are returned either way.
pub fn close_item(store: &Store, herdr: &dyn Herdr, slug: &str, force: bool) -> Result<Vec<String>, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    herdr.ensure_server().map_err(OpenError::Herdr)?;
    // Closing the item's Herdr workspace ends its agent (and frees the worktree).
    herdr.close_workspaces_labeled(slug).map_err(OpenError::Herdr)?;
    let errors = match &item.docket {
        Some(b) => docket::release(store, &b.name, &item),
        None => vec![],
    };
    let released = errors.is_empty() || force;
    store.update_item(slug, |now| {
        let mut r = now?;
        r.session = None;
        if released {
            if let Some(b) = &mut r.docket {
                b.dirs.clear();
            }
        }
        Some(r)
    })?;
    if released {
        let _ = std::fs::remove_file(store.item_dir(slug).join("context.json"));
    }
    Ok(errors)
}

fn open(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    let item_dir = store.item_dir(slug);
    let name = agent_name(slug);

    let ws_name = item.docket.as_ref().map(|b| b.name.clone());
    let (cwd, prepared) = match &ws_name {
        Some(w) => {
            let a = docket::attach(store, w, &item)?;
            (a.cwd, a.prepared)
        }
        None => (item_dir.clone(), vec![]),
    };
    let dirs: Vec<PathBuf> = prepared.iter().flat_map(|p| p.dirs.clone()).collect();
    let binding = ws_name.map(|w| DocketBinding { name: w, cwd: cwd.clone(), dirs: dirs.clone() });
    hooks::write_context(store, slug, binding.as_ref(), &prepared)?;

    herdr.ensure_server().map_err(OpenError::Herdr)?;
    if !herdr.agent_exists(&name) {
        let settings = hooks::write_settings(store, tools, slug, &dirs)?;
        let mcp = hooks::write_mcp_config(store, slug)?;
        herdr.close_workspaces_labeled(slug).map_err(OpenError::Herdr)?;
        let env = vec![("DOCKET_ITEM".to_string(), item_dir.display().to_string())];
        let pane = herdr.create_workspace(&cwd, slug, &env).map_err(OpenError::Herdr)?;
        // Plugin directories come in through the settings' additionalDirectories (file access
        // only), not --add-dir, which would also load skills and agents found there.
        // --mcp-config takes several values, so a flag must follow it.
        let args = vec![
            "--mcp-config".into(),
            mcp.display().to_string(),
            "--settings".into(),
            settings.display().to_string(),
            "--remote-control".into(),
            item.title.clone(),
        ];
        herdr.start_agent(&name, &pane, &args).map_err(OpenError::Herdr)?;
    }
    // Starting work on it puts it in progress, whatever it was (opening a done or declined item
    // revives it). Ending the session later leaves the status alone.
    if item.session.as_deref() != Some(&name) || item.docket != binding || item.status != Status::InProgress {
        store.update_item(slug, |now| {
            let mut r = now?;
            r.session = Some(name.clone());
            r.docket = binding.clone();
            r.status = Status::InProgress;
            Some(r)
        })?;
    }
    Ok(Session { agent: name, cwd })
}

/// How long to wait for a new pane's shell to reach its prompt.
/// Prompts like starship can take a while to draw in a big repo.
const PANE_READY_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

/// Run `start` (a Herdr `agent start`), retrying while the pane is still busy. A new pane's login
/// shell takes a moment to reach its prompt, and until then Herdr answers `agent_pane_busy`.
fn start_when_ready(
    mut start: impl FnMut() -> Result<(), String>,
    wait: std::time::Duration,
    every: std::time::Duration,
) -> Result<(), String> {
    let deadline = std::time::Instant::now() + wait;
    loop {
        match start() {
            Ok(()) => return Ok(()),
            // Claude is waiting on a dialog (e.g. folder trust); the agent exists and the chat
            // panel shows the dialog.
            Err(e) if e.starts_with("agent_not_ready") => return Ok(()),
            Err(e) if e.starts_with("agent_pane_busy") && std::time::Instant::now() < deadline => {
                std::thread::sleep(every)
            }
            Err(e) => return Err(e),
        }
    }
}

/// A Herdr CLI reply. Results come as JSON on stdout; errors as `{"error":{"code","message"}}`,
/// on stderr. Errors become `"<code>: <message>"` so callers can match on the code.
fn parse_reply(ok: bool, stdout: &str, stderr: &str) -> Result<serde_json::Value, String> {
    let json = |s: &str| serde_json::from_str::<serde_json::Value>(s.trim()).ok();
    let v = json(stdout).filter(|v| !v.is_null()).or_else(|| json(stderr)).unwrap_or(serde_json::Value::Null);
    if ok && v.get("error").is_none() {
        return Ok(v);
    }
    let code = v["error"]["code"].as_str().unwrap_or("");
    Err(match v["error"]["message"].as_str() {
        Some(msg) if !code.is_empty() => format!("{code}: {msg}"),
        Some(msg) => msg.to_string(),
        None => format!("{} {}", stdout.trim(), stderr.trim()).trim().to_string(),
    })
}

/// The real Herdr, through its CLI.
pub struct HerdrCli {
    pub tools: Tools,
    /// Herdr session name; `None` is Herdr's default session (shared with the Herdr TUI).
    pub session: Option<String>,
}

impl HerdrCli {
    fn herdr(&self) -> std::process::Command {
        let mut c = self.tools.cmd("herdr");
        if let Some(s) = &self.session {
            c.args(["--session", s]);
        }
        c
    }

    fn run(&self, args: &[&str]) -> Result<serde_json::Value, String> {
        let o = self.herdr().args(args).output().map_err(|e| format!("cannot run herdr: {e}"))?;
        parse_reply(o.status.success(), &String::from_utf8_lossy(&o.stdout), &String::from_utf8_lossy(&o.stderr))
    }

    fn server_running(&self) -> bool {
        self.herdr()
            .args(["status", "server"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("status: running"))
            .unwrap_or(false)
    }
}

impl Herdr for HerdrCli {
    fn ensure_server(&self) -> Result<(), String> {
        if self.server_running() {
            return Ok(());
        }
        // `herdr server` runs the headless server in the foreground. Start it detached, in its
        // own process group, so it keeps running after Docket quits; then wait until it answers.
        let mut c = self.herdr();
        c.arg("server")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            c.process_group(0);
        }
        let mut child = c.spawn().map_err(|e| format!("cannot start herdr server: {e}"))?;
        // Reap it whenever it exits so it never lingers as a zombie.
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        for _ in 0..100 {
            if self.server_running() {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        Err("the Herdr server did not start; run `herdr status` in a terminal".into())
    }

    fn agent_exists(&self, name: &str) -> bool {
        self.run(&["agent", "get", name]).is_ok()
    }

    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String> {
        let v = self.run(&["workspace", "list"])?;
        let list = v["result"]["workspaces"].as_array().cloned().unwrap_or_default();
        for w in list {
            if w["label"].as_str() == Some(label) {
                if let Some(id) = w["workspace_id"].as_str() {
                    self.run(&["workspace", "close", id])?;
                }
            }
        }
        Ok(())
    }

    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String> {
        let cwd = cwd.display().to_string();
        let envs: Vec<String> = env.iter().map(|(k, v)| format!("{k}={v}")).collect();
        let mut args = vec!["workspace", "create", "--cwd", &cwd, "--label", label, "--no-focus"];
        for e in &envs {
            args.push("--env");
            args.push(e);
        }
        let v = self.run(&args)?;
        v["result"]["root_pane"]["pane_id"].as_str().map(str::to_string).ok_or_else(|| "no pane id in herdr reply".into())
    }

    fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String> {
        let mut a: Vec<&str> = vec!["agent", "start", name, "--kind", "claude", "--pane", pane, "--timeout", "60000", "--"];
        a.extend(args.iter().map(String::as_str));
        start_when_ready(|| self.run(&a).map(|_| ()), PANE_READY_WAIT, std::time::Duration::from_millis(200))
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::store::{ItemRecord, SourceState};
    use std::sync::Mutex;

    #[derive(Default)]
    pub(crate) struct FakeHerdr {
        pub(crate) agents: Mutex<Vec<String>>,
        pub(crate) calls: Mutex<Vec<String>>,
    }

    impl Herdr for FakeHerdr {
        fn ensure_server(&self) -> Result<(), String> {
            Ok(())
        }
        fn agent_exists(&self, name: &str) -> bool {
            self.agents.lock().unwrap().iter().any(|a| a == name)
        }
        fn close_workspaces_labeled(&self, label: &str) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("close {label}"));
            self.agents.lock().unwrap().clear();
            Ok(())
        }
        fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String> {
            self.calls.lock().unwrap().push(format!("create {label} {} {}", cwd.display(), env[0].0));
            Ok("w1:p1".into())
        }
        fn start_agent(&self, name: &str, pane: &str, args: &[String]) -> Result<(), String> {
            self.calls.lock().unwrap().push(format!("start {name} {pane} {}", args.join(" ")));
            self.agents.lock().unwrap().push(name.into());
            Ok(())
        }
    }

    fn item(store: &Store, slug: &str, session: Option<&str>) {
        store
            .write_item(&ItemRecord {
                slug: slug.into(),
                source: "manual".into(),
                id: "x".into(),
                title: "Look at this".into(),
                updated_at: "2026-12-10".into(),
                tags: Default::default(),
                user_tags: Default::default(),
                payload: serde_json::Value::Null,
                status: Status::Triage,
                source_state: SourceState::Open,
                session: session.map(str::to_string),
                docket: None,
            })
            .unwrap();
    }

    #[test]
    fn missing_agent_is_recreated() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", Some("dk-0123456789ab"));
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(s.agent, "dk-0123456789ab");
        assert_eq!(s.cwd, store.item_dir("manual-0123456789ab"));
        let calls = herdr.calls.lock().unwrap().clone();
        assert_eq!(calls.len(), 3, "{calls:?}");
        assert!(calls[1].starts_with("create manual-0123456789ab"));
        assert!(calls[2].contains("--settings") && calls[2].contains("--remote-control Look at this"));
        assert!(store.item_dir("manual-0123456789ab").join("settings.json").exists());
        let mcp = store.item_dir("manual-0123456789ab").join("mcp.json");
        assert!(calls[2].contains(&format!("--mcp-config {} --settings", mcp.display())), "{}", calls[2]);
        let cfg: serde_json::Value = serde_json::from_slice(&std::fs::read(&mcp).unwrap()).unwrap();
        assert_eq!(cfg["mcpServers"]["docket"]["args"][4], "item:manual-0123456789ab");

        // Second open finds the live agent and starts nothing.
        open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(herdr.calls.lock().unwrap().len(), 3);
    }

    /// Put the item in docket `ws`, as sync does: bound, nothing prepared.
    fn in_docket(store: &Store, slug: &str, ws: &str) {
        let mut it = store.read_item(slug).unwrap().unwrap();
        it.docket = Some(DocketBinding { name: ws.into(), cwd: store.docket_item_dir(ws, slug), dirs: vec![] });
        store.write_item(&it).unwrap();
    }

    #[test]
    fn opening_prepares_the_item_in_its_own_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        assert!(!store.docket_dir("docket").join("code/wt/one").exists(), "nothing prepared before opening");
        let herdr = FakeHerdr::default();
        let s = open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        // Claude starts in the item's data folder in the docket; the plugin's worktree is an
        // additional directory in the settings, not --add-dir.
        let want = store.docket_item_dir("docket", slug).canonicalize().unwrap();
        assert_eq!(s.cwd, want);
        let wt = store.docket_dir("docket").join("code/wt/one").canonicalize().unwrap();
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), &b.cwd, &b.dirs), ("docket", &want, &vec![wt.clone()]));
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls[1].starts_with(&format!("create {slug} {}", want.display())), "{calls:?}");
        assert!(!calls[2].contains("--add-dir"), "{calls:?}");
        let settings: serde_json::Value =
            serde_json::from_slice(&std::fs::read(store.item_dir(slug).join("settings.json")).unwrap()).unwrap();
        assert_eq!(settings["permissions"]["additionalDirectories"][0], wt.display().to_string());
        let ctx = std::fs::read_to_string(store.item_dir(slug).join("context.json")).unwrap();
        assert!(ctx.contains("repo at wt/one"), "{ctx}");
    }

    #[test]
    fn ending_the_session_releases_dirs_and_keeps_the_item_in_its_docket() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        std::fs::write(store.docket_item_dir("docket", slug).join("notes/a.md"), "kept").unwrap();

        assert_eq!(store.read_item(slug).unwrap().unwrap().status, Status::InProgress, "opening starts work");
        assert!(close_item(&store, &herdr, slug, false).unwrap().is_empty());
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.status, Status::InProgress, "ending the session keeps it in progress");
        let b = it.docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0));
        assert!(herdr.agents.lock().unwrap().is_empty());
        // The plugin's directory for the item is gone; notes stay. Opening again prepares it again.
        assert!(!store.docket_dir("docket").join("code/wt/one").exists());
        assert!(store.docket_item_dir("docket", slug).join("notes/a.md").exists());
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        assert!(store.docket_dir("docket").join("code/wt/one").exists());
    }

    #[test]
    fn failed_cleanup_keeps_the_dirs_on_record_unless_forced() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        docket::tests::ready_docket(&store, "docket");
        let slug = "manual-0123456789ab";
        item(&store, slug, None);
        in_docket(&store, slug, "docket");
        let herdr = FakeHerdr::default();
        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        std::fs::write(store.root.join("ctl/release.fail"), "").unwrap();

        let errors = close_item(&store, &herdr, slug, false).unwrap();
        assert_eq!(errors.len(), 1, "{errors:?}");
        let it = store.read_item(slug).unwrap().unwrap();
        assert_eq!(it.session, None);
        assert_eq!(it.docket.unwrap().dirs.len(), 1, "still on record so ending again retries");
        assert!(store.docket_dir("docket").join("code/wt/one").exists());

        std::fs::remove_file(store.root.join("ctl/release.fail")).unwrap();
        assert!(close_item(&store, &herdr, slug, false).unwrap().is_empty());
        assert!(!store.docket_dir("docket").join("code/wt/one").exists());
        assert!(store.read_item(slug).unwrap().unwrap().docket.unwrap().dirs.is_empty());

        open_item(&store, &Tools::current(), &herdr, slug).unwrap();
        std::fs::write(store.root.join("ctl/release.fail"), "").unwrap();
        assert_eq!(close_item(&store, &herdr, slug, true).unwrap().len(), 1);
        let b = store.read_item(slug).unwrap().unwrap().docket.unwrap();
        assert_eq!((b.name.as_str(), b.dirs.len()), ("docket", 0), "forced");
    }

    #[test]
    fn docket_failure_leaves_item_usable() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", None);
        in_docket(&store, "manual-0123456789ab", "missing");
        let it = store.read_item("manual-0123456789ab").unwrap().unwrap();
        let herdr = FakeHerdr::default();
        let err = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap_err();
        assert!(matches!(err, OpenError::Workspace(DocketError::NoDocket(_))), "{err:?}");
        assert!(herdr.calls.lock().unwrap().is_empty());
        assert_eq!(store.read_item("manual-0123456789ab").unwrap().unwrap(), it);
    }

    #[test]
    fn herdr_errors_on_stderr_keep_their_code() {
        let busy = r#"{"error":{"code":"agent_pane_busy","message":"agent target pane w3:p1 is not an available shell"},"id":"cli:agent:start"}"#;
        assert_eq!(parse_reply(false, "", busy), Err("agent_pane_busy: agent target pane w3:p1 is not an available shell".into()));
        assert_eq!(parse_reply(true, r#"{"result":{"x":1}}"#, "").unwrap()["result"]["x"], 1);
        assert_eq!(parse_reply(false, "", "boom"), Err("boom".into()));
        assert!(parse_reply(true, busy, "").unwrap_err().starts_with("agent_pane_busy"), "error on stdout counts too");
    }

    #[test]
    fn agent_start_waits_for_a_busy_pane() {
        use std::time::Duration;
        let mut n = 0;
        let r = start_when_ready(
            || {
                n += 1;
                if n < 3 { Err("agent_pane_busy: not an available shell".into()) } else { Ok(()) }
            },
            Duration::from_secs(5),
            Duration::from_millis(1),
        );
        assert_eq!((r, n), (Ok(()), 3));
        // Dialog at startup counts as started; other errors and a pane that stays busy do not.
        assert_eq!(start_when_ready(|| Err("agent_not_ready: blocked".into()), Duration::ZERO, Duration::ZERO), Ok(()));
        assert!(start_when_ready(|| Err("agent_pane_busy: x".into()), Duration::from_millis(20), Duration::from_millis(1)).is_err());
        assert!(start_when_ready(|| Err("pane_not_found".into()), Duration::from_secs(5), Duration::ZERO).is_err());
    }

    /// Live check against the installed Herdr, in a throwaway session.
    /// Run with `cargo test --lib -- --ignored herdr_server`.
    #[test]
    #[ignore]
    fn herdr_server_starts_detached() {
        let h = HerdrCli { tools: Tools::login(), session: Some("docket-test".into()) };
        let t = std::time::Instant::now();
        h.ensure_server().unwrap();
        assert!(t.elapsed() < std::time::Duration::from_secs(12));
        assert!(h.server_running());
        h.ensure_server().unwrap(); // already running: returns at once
        let _ = h.herdr().args(["server", "stop"]).output();
    }

    #[test]
    fn path_comes_from_login_shell() {
        // A fake login shell whose startup puts a tools dir on PATH, as ~/.zprofile would.
        let t = tempfile::tempdir().unwrap();
        let tooldir = t.path().join("tools");
        std::fs::create_dir_all(&tooldir).unwrap();
        std::fs::write(tooldir.join("gh"), "#!/bin/sh\n").unwrap();
        let shell = t.path().join("fakesh");
        std::fs::write(&shell, format!("#!/bin/sh\nPATH={}:/usr/bin:/bin\nexport PATH\nshift 3\necho welcome banner\nexec /bin/sh -c \"$1\"\n", tooldir.display())).unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).unwrap();

        let p = crate::shellenv::login_shell_path(shell.to_str().unwrap(), "/usr/bin:/bin");
        let tools = Tools { path: p };
        assert_eq!(tools.which("gh"), Some(tooldir.join("gh")));
        assert!(!tools.path.contains("welcome"));

        // And the real login shell finds git with only /usr/bin:/bin to start from.
        let real = crate::shellenv::login_shell_path("/bin/zsh", "/usr/bin:/bin");
        assert!(Tools { path: real }.which("git").is_some());
    }
}
