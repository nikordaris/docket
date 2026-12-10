//! Opening an item: worktree, settings, Herdr workspace and Claude agent.
use crate::hooks;
use crate::store::Store;
use crate::tools::Tools;
use crate::worktree::{self, WorktreeError};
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
    Worktree(#[from] WorktreeError),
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

/// `dk-<hash>` from `<source>-<hash>`.
pub fn agent_name(slug: &str) -> String {
    format!("dk-{}", slug.rsplit('-').next().unwrap_or(slug))
}

pub fn open_item(store: &Store, tools: &Tools, herdr: &dyn Herdr, slug: &str) -> Result<Session, OpenError> {
    let item = store.read_item(slug)?.ok_or_else(|| OpenError::NoItem(slug.into()))?;
    let item_dir = store.item_dir(slug);
    let tags = item.effective_tags();
    let name = agent_name(slug);

    let cwd = match tags.get("repo") {
        Some(repo) => worktree::ensure(store, tools, slug, repo, tags.get("pr").map(String::as_str))?,
        None => item_dir.clone(),
    };

    herdr.ensure_server().map_err(OpenError::Herdr)?;
    if !herdr.agent_exists(&name) {
        let settings = hooks::write_settings(store, tools, slug)?;
        herdr.close_workspaces_labeled(slug).map_err(OpenError::Herdr)?;
        let env = vec![("DOCKET_ITEM".to_string(), item_dir.display().to_string())];
        let pane = herdr.create_workspace(&cwd, slug, &env).map_err(OpenError::Herdr)?;
        let args = vec![
            "--settings".into(),
            settings.display().to_string(),
            "--add-dir".into(),
            item_dir.display().to_string(),
            "--remote-control".into(),
            item.title.clone(),
        ];
        herdr.start_agent(&name, &pane, &args).map_err(OpenError::Herdr)?;
    }
    if item.session.as_deref() != Some(&name) {
        store.update_item(slug, |now| {
            let mut r = now?;
            r.session = Some(name.clone());
            Some(r)
        })?;
    }
    Ok(Session { agent: name, cwd })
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
        let out = String::from_utf8_lossy(&o.stdout).into_owned();
        let v: serde_json::Value = serde_json::from_str(&out).unwrap_or(serde_json::Value::Null);
        if !o.status.success() || v.get("error").is_some() {
            let msg = v["error"]["message"].as_str().map(str::to_string).unwrap_or_else(|| {
                format!("{} {}", out.trim(), String::from_utf8_lossy(&o.stderr).trim())
            });
            let code = v["error"]["code"].as_str().unwrap_or("").to_string();
            return Err(if code.is_empty() { msg } else { format!("{code}: {msg}") });
        }
        Ok(v)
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
        match self.run(&a) {
            Ok(_) => Ok(()),
            // Claude is waiting on a dialog (e.g. folder trust); the agent exists and the chat
            // panel shows the dialog.
            Err(e) if e.starts_with("agent_not_ready") => Ok(()),
            Err(e) => Err(e),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{ItemRecord, ItemState};
    use std::sync::Mutex;

    #[derive(Default)]
    struct FakeHerdr {
        agents: Mutex<Vec<String>>,
        calls: Mutex<Vec<String>>,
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
                state: ItemState::Open,
                session: session.map(str::to_string),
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

        // Second open finds the live agent and starts nothing.
        open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap();
        assert_eq!(herdr.calls.lock().unwrap().len(), 3);
    }

    #[test]
    fn unmapped_repo_leaves_item_usable() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        item(&store, "manual-0123456789ab", None);
        let mut it = store.read_item("manual-0123456789ab").unwrap().unwrap();
        it.tags.insert("repo".into(), "o/unmapped".into());
        store.write_item(&it).unwrap();
        let herdr = FakeHerdr::default();
        let err = open_item(&store, &Tools::current(), &herdr, "manual-0123456789ab").unwrap_err();
        assert!(matches!(err, OpenError::Worktree(WorktreeError::UnmappedRepo(_))));
        assert!(herdr.calls.lock().unwrap().is_empty());
        assert_eq!(store.read_item("manual-0123456789ab").unwrap().unwrap(), it);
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
