//! The programs Docket needs and where to find them.
//!
//! By default each one is looked up on the login shell's PATH. Like an IDE's "path to git" setting,
//! `~/.docket/settings.json` can point a tool at a specific program and add folders to the front of
//! PATH, for setups the login shell doesn't describe (a version manager, a wrapper script, a tool
//! outside any PATH folder):
//!
//! ```json
//! {
//!   "tools": { "gh": "~/bin/gh-work", "python3": "/opt/homebrew/bin/python3.13" },
//!   "extraPath": ["~/.local/bin"]
//! }
//! ```
//!
//! A tool's path wins by linking it into `.internal/tools/`, which goes first on the PATH that
//! Docket and its plugins run with. Sessions start `claude` from that PATH too, but it isn't
//! configurable: the PATH Claude passes on to the programs it runs is the same one, and a linked
//! `claude` there would hide the one the user's shell finds.
//!
//! A tool can have a version floor (`min_version`): `hc` must be at least [`crate::hc::HC_VERSION`],
//! the herdr-core release Docket's API types come from. Older is shown as a problem.
//!
//! Settings → Tools shows each tool: where it was found, its version, and whether `gh` is logged in.
//! A banner says when a required one is missing. Finding a tool is instant but running it isn't
//! (`gh auth status` asks GitHub), so results are reused while they hold: a version until the
//! program file changes, the GitHub login for [`AUTH_TTL`]. Running sessions keep the PATH they
//! started with, and the `gh` and `git` that Claude runs inside a session also come from the user's
//! shell config.
use crate::store::{write_atomic, Store};
use crate::tools::Tools;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const SETTINGS_FILE: &str = "settings.json";

/// A program Docket runs or needs.
pub struct ToolSpec {
    pub name: &'static str,
    /// What it's for, shown in Settings.
    pub purpose: &'static str,
    /// Docket can't open sessions without it.
    pub required: bool,
    /// Its path can be set in `settings.json`.
    pub configurable: bool,
    /// How to get it.
    pub install: &'static str,
    /// The oldest version Docket works with; an older one is a problem.
    pub min_version: Option<&'static str>,
}

pub const TOOLS: &[ToolSpec] = &[
    ToolSpec {
        name: "hc",
        purpose: "herdr-core: runs the Claude sessions, so they outlive the app",
        required: true,
        configurable: true,
        install: "curl -fsSL https://releases.herdr.dev/core/install.sh | sh",
        min_version: Some(crate::hc::HC_VERSION),
    },
    ToolSpec {
        name: "claude",
        purpose: "Claude Code, started in each session",
        required: true,
        configurable: false,
        install: "Install Claude Code: https://claude.com/claude-code",
        min_version: None,
    },
    ToolSpec {
        name: "git",
        purpose: "Clones and worktrees for the Git repository plugin",
        required: true,
        configurable: true,
        install: "xcode-select --install",
        min_version: None,
    },
    ToolSpec {
        name: "python3",
        purpose: "Runs the bundled plugins and session hooks",
        required: true,
        configurable: true,
        install: "xcode-select --install",
        min_version: None,
    },
    ToolSpec {
        name: "gh",
        purpose: "Reads GitHub for the GitHub plugin",
        required: false,
        configurable: true,
        install: "brew install gh && gh auth login",
        min_version: None,
    },
];

fn spec(name: &str) -> Option<&'static ToolSpec> {
    TOOLS.iter().find(|t| t.name == name)
}

/// `settings.json`. Keys Docket doesn't know are kept as they are. `tools` and `extraPath` are always
/// written, even empty: the UI reads both.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ToolSettings {
    /// Tool name → program path (absolute or `~/…`). A missing tool is looked up on PATH.
    pub tools: BTreeMap<String, String>,
    /// Folders put before the login shell's PATH, first one first.
    pub extra_path: Vec<String>,
    #[serde(flatten)]
    pub other: serde_json::Map<String, serde_json::Value>,
}

pub fn settings_file(store: &Store) -> PathBuf {
    store.root.join(SETTINGS_FILE)
}

fn shim_dir(store: &Store) -> PathBuf {
    store.internal_dir().join("tools")
}

/// No file is the defaults; a file that isn't valid JSON is an error.
pub fn read(store: &Store) -> Result<ToolSettings, String> {
    let p = settings_file(store);
    match std::fs::read(&p) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("{}: {e}", p.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(ToolSettings::default()),
        Err(e) => Err(format!("{}: {e}", p.display())),
    }
}

/// Empty entries are dropped, so clearing a field means "find it on PATH".
pub fn normalize(mut s: ToolSettings) -> ToolSettings {
    s.tools = s.tools.into_iter().map(|(k, v)| (k, v.trim().to_string())).filter(|(_, v)| !v.is_empty()).collect();
    s.extra_path = s.extra_path.into_iter().map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).collect();
    s
}

pub fn validate(s: &ToolSettings) -> Result<(), String> {
    for (name, path) in &s.tools {
        match spec(name) {
            None => return Err(format!("`{name}` isn't a tool Docket runs")),
            Some(t) if !t.configurable => {
                return Err(format!("`{name}`'s path can't be set here: sessions start the one on your PATH"))
            }
            _ => {}
        }
        if !is_absolute(path) {
            return Err(format!("{name}: use a full path (starting with / or ~/), not `{path}`"));
        }
    }
    for dir in &s.extra_path {
        if !is_absolute(dir) {
            return Err(format!("PATH folders must be full paths (starting with / or ~/), not `{dir}`"));
        }
        if dir.contains(':') {
            return Err(format!("PATH folders can't contain `:`: `{dir}`"));
        }
    }
    Ok(())
}

/// Save the tool settings, keeping any other keys in the file.
pub fn write(store: &Store, s: &ToolSettings) -> Result<(), String> {
    let s = normalize(s.clone());
    validate(&s)?;
    let mut f = read(store).unwrap_or_default();
    f.tools = s.tools;
    f.extra_path = s.extra_path;
    let body = serde_json::to_vec_pretty(&f).map_err(|e| e.to_string())?;
    write_atomic(&settings_file(store), &body).map_err(|e| e.to_string())
}

fn is_absolute(p: &str) -> bool {
    p.starts_with('/') || p == "~" || p.starts_with("~/")
}

/// `~` and `~/…` are the home folder.
pub fn expand(p: &str) -> PathBuf {
    let home = || dirs::home_dir().unwrap_or_default();
    if p == "~" {
        home()
    } else if let Some(rest) = p.strip_prefix("~/") {
        home().join(rest)
    } else {
        PathBuf::from(p)
    }
}

fn is_executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

/// Link each configured tool into the shim folder (dropping links to tools no longer set) and return
/// the PATH to run with: the shim folder, `extraPath`, then `login`. A tool whose path isn't a
/// program gets no link, so it's still found on PATH; [`check`] reports it.
pub fn effective_path(store: &Store, s: &ToolSettings, login: &str) -> String {
    let dir = shim_dir(store);
    let _ = std::fs::create_dir_all(&dir);
    let mut linked = Vec::new();
    for (name, path) in &s.tools {
        let target = expand(path);
        if spec(name).is_some_and(|t| t.configurable) && is_executable(&target) {
            // Make the new link beside the old one and rename it over, so a running lookup never
            // finds the tool missing.
            let tmp = dir.join(format!(".{name}.new"));
            let _ = std::fs::remove_file(&tmp);
            if std::os::unix::fs::symlink(&target, &tmp).is_ok() && std::fs::rename(&tmp, dir.join(name)).is_ok() {
                linked.push(name.as_str());
            }
        }
    }
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let n = e.file_name();
            if !linked.iter().any(|l| n.to_str() == Some(l)) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let mut parts: Vec<String> = Vec::new();
    if !linked.is_empty() {
        parts.push(dir.display().to_string());
    }
    parts.extend(s.extra_path.iter().map(|d| expand(d).display().to_string()));
    if !login.is_empty() {
        parts.push(login.to_string());
    }
    parts.join(":")
}

/// Read `settings.json` and make it the PATH every child process gets. A broken file leaves PATH as
/// the login shell's and is returned as an error.
pub fn apply(store: &Store) -> Result<(), String> {
    let login = crate::shellenv::login_path();
    match read(store) {
        Ok(s) => {
            crate::shellenv::set_path(effective_path(store, &normalize(s), login));
            Ok(())
        }
        Err(e) => {
            crate::shellenv::set_path(effective_path(store, &ToolSettings::default(), login));
            Err(e)
        }
    }
}

/// What Settings shows for one tool.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolCheck {
    pub name: String,
    pub purpose: String,
    pub required: bool,
    pub configurable: bool,
    /// The path set in `settings.json`, if any.
    pub configured: Option<String>,
    /// The program that runs (the configured one's target, or the first on PATH).
    pub path: Option<String>,
    pub version: Option<String>,
    /// Why it isn't usable, or what's left to do. `None` is all good.
    pub problem: Option<String>,
    pub install: String,
    /// The program has been run. `false` from [`locate`]: found on disk, version and login still to come.
    pub checked: bool,
    /// When this result was found (seconds since 1970): the oldest of its parts, so a cached `gh` login
    /// shows how old it is. `None` until checked.
    pub checked_at: Option<u64>,
}

/// How long a `gh auth status` result is trusted. A login can expire without any file changing.
pub const AUTH_TTL: Duration = Duration::from_secs(15 * 60);

/// What identifies a program on disk. `--version` can't change unless this does.
#[derive(Debug, Clone, PartialEq)]
struct Stamp {
    path: PathBuf,
    len: u64,
    modified: Option<SystemTime>,
}

impl Stamp {
    fn of(exe: &Path) -> Option<Stamp> {
        let path = std::fs::canonicalize(exe).ok()?;
        let m = std::fs::metadata(&path).ok()?;
        Some(Stamp { path, len: m.len(), modified: m.modified().ok() })
    }
}

#[derive(Debug, Clone)]
struct Found {
    stamp: Stamp,
    at: SystemTime,
    version: Option<String>,
    problem: Option<String>,
}

/// Results kept between checks, per tool, for the app's lifetime. `--version` is reused while the
/// program file is unchanged; the GitHub login for [`AUTH_TTL`].
#[derive(Default)]
pub struct CheckCache {
    versions: Mutex<HashMap<String, Found>>,
    logins: Mutex<HashMap<String, Found>>,
}

impl CheckCache {
    fn fresh(map: &Mutex<HashMap<String, Found>>, name: &str, stamp: &Stamp, ttl: Option<Duration>) -> Option<Found> {
        let f = map.lock().unwrap().get(name).cloned()?;
        let young = ttl.is_none_or(|ttl| f.at.elapsed().is_ok_and(|d| d < ttl));
        (f.stamp == *stamp && young).then_some(f)
    }

    /// The whole result for `c`, if every part of it is still good.
    fn cached(&self, mut c: ToolCheck, stamp: &Stamp) -> Option<ToolCheck> {
        let v = Self::fresh(&self.versions, &c.name, stamp, None)?;
        let mut at = v.at;
        c.version = v.version;
        c.problem = v.problem;
        if c.problem.is_none() && c.name == "gh" {
            let l = Self::fresh(&self.logins, &c.name, stamp, Some(AUTH_TTL))?;
            at = at.min(l.at);
            c.problem = l.problem;
        }
        c.checked = true;
        c.checked_at = Some(secs(at));
        Some(c)
    }
}

fn secs(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

const CHECK_TIMEOUT: Duration = Duration::from_secs(10);

/// Run `exe args` with `path`, giving up after `timeout` -- counting the wait for its output too, which
/// a background process it left behind could hold open. A timeout kills its whole process group.
/// Returns (success, stdout, stderr).
fn run_with(exe: &Path, args: &[&str], path: &str, timeout: Duration) -> Result<(bool, String, String), String> {
    use std::io::Read;
    use std::os::unix::process::CommandExt;
    let mut child = Command::new(exe)
        .args(args)
        .env("PATH", path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .spawn()
        .map_err(|e| e.to_string())?;
    let pgid = child.id() as i32;
    let read = |mut r: Box<dyn Read + Send>| {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = (&mut r).take(64 * 1024).read_to_end(&mut buf);
            let _ = tx.send(String::from_utf8_lossy(&buf).into_owned());
        });
        rx
    };
    let out = read(Box::new(child.stdout.take().unwrap()));
    let err = read(Box::new(child.stderr.take().unwrap()));
    let deadline = Instant::now() + timeout;
    let too_long = |child: &mut std::process::Child| {
        unsafe {
            kill(-pgid, 9);
        }
        let _ = child.kill();
        let _ = child.wait();
        format!("`{}` took over {} seconds", args.join(" "), timeout.as_secs_f32())
    };
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() >= deadline => return Err(too_long(&mut child)),
            Ok(None) => std::thread::sleep(Duration::from_millis(10)),
            Err(e) => return Err(e.to_string()),
        }
    };
    let left = || deadline.saturating_duration_since(Instant::now());
    let (Ok(out), Ok(err)) = (out.recv_timeout(left()), err.recv_timeout(left())) else {
        return Err(too_long(&mut child));
    };
    Ok((status.success(), out, err))
}

fn run(exe: &Path, args: &[&str], path: &str) -> Result<(bool, String, String), String> {
    run_with(exe, args, path, CHECK_TIMEOUT)
}

unsafe extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
}

fn first_line(s: &str) -> Option<String> {
    s.lines().map(str::trim).find(|l| !l.is_empty()).map(|l| l.chars().take(120).collect())
}

/// Where a tool is, from the file system alone: instant. Returns the program to run, or `None` when
/// there's nothing to run (then the check is already final).
fn locate_one(t: &ToolSpec, settings: &ToolSettings, settings_error: Option<&str>, tools: &Tools) -> (ToolCheck, Option<PathBuf>) {
    let configured = settings.tools.get(t.name).cloned();
    let mut c = ToolCheck {
        name: t.name.into(),
        purpose: t.purpose.into(),
        required: t.required,
        configurable: t.configurable,
        configured: configured.clone(),
        path: None,
        version: None,
        problem: settings_error.map(|e| format!("Can't read settings: {e}")),
        install: t.install.into(),
        checked: true,
        checked_at: Some(secs(SystemTime::now())),
    };
    let exe = match &configured {
        Some(p) => {
            let target = expand(p);
            if !is_executable(&target) {
                c.problem = Some(format!("No program at {}", target.display()));
                return (c, None);
            }
            Some(target)
        }
        None => tools.which(t.name),
    };
    let Some(exe) = exe else {
        c.problem = Some("Not found on PATH".into());
        return (c, None);
    };
    // Show where a shim link leads rather than the link itself.
    c.path = Some(std::fs::canonicalize(&exe).unwrap_or(exe.clone()).display().to_string());
    c.checked = false;
    c.checked_at = None;
    (c, Some(exe))
}

/// Run the located program: its version and, for `gh`, the GitHub login (a network call, so
/// usually the slowest). Parts still good in `cache` are reused unless `force`; new results go in it.
fn probe(mut c: ToolCheck, exe: &Path, tools: &Tools, cache: &CheckCache, force: bool) -> ToolCheck {
    let stamp = Stamp::of(exe);
    let unknown = || Stamp { path: exe.into(), len: 0, modified: None };
    c.checked = true;
    let now = SystemTime::now();
    let cached = |map: &Mutex<HashMap<String, Found>>, ttl| match (&stamp, force) {
        (Some(st), false) => CheckCache::fresh(map, &c.name, st, ttl),
        _ => None,
    };
    let version = cached(&cache.versions, None).unwrap_or_else(|| {
        let (version, problem) = match run(exe, &["--version"], &tools.path) {
            Ok((true, out, err)) => (first_line(&out).or_else(|| first_line(&err)), None),
            Ok((false, out, err)) => {
                (None, Some(format!("`{} --version` failed: {}", c.name, first_line(&err).or_else(|| first_line(&out)).unwrap_or_default())))
            }
            Err(e) => (None, Some(format!("Can't run it: {e}"))),
        };
        let f = Found { stamp: stamp.clone().unwrap_or_else(unknown), at: now, version, problem };
        // A failure isn't kept: the next check tries again.
        if f.problem.is_none() && stamp.is_some() {
            cache.versions.lock().unwrap().insert(c.name.clone(), f.clone());
        }
        f
    });
    let mut at = version.at;
    c.version = version.version;
    c.problem = version.problem.or_else(|| too_old(&c));
    if c.problem.is_none() && c.name == "gh" {
        let login = cached(&cache.logins, Some(AUTH_TTL)).unwrap_or_else(|| {
            let problem = match run(exe, &["auth", "status"], &tools.path) {
                Ok((true, ..)) => None,
                Ok((false, ..)) => Some("Not logged in to GitHub: run `gh auth login` in a terminal".into()),
                Err(e) => Some(format!("Can't check the GitHub login: {e}")),
            };
            let f = Found { stamp: stamp.clone().unwrap_or_else(unknown), at: now, version: None, problem };
            // Logged out is kept too (for the TTL): it's an answer, not a failure to get one.
            if stamp.is_some() {
                cache.logins.lock().unwrap().insert(c.name.clone(), f.clone());
            }
            f
        });
        at = at.min(login.at);
        c.problem = login.problem;
    }
    c.checked_at = Some(secs(at));
    c
}

/// A problem when the tool's version is below its spec's floor (or can't be read).
fn too_old(c: &ToolCheck) -> Option<String> {
    let floor = spec(&c.name)?.min_version?;
    let v = c.version.as_deref().unwrap_or("");
    match crate::hc::parse_version(v) {
        _ if crate::hc::version_at_least(v, floor) => None,
        Some((a, b, p)) => Some(format!("Version {a}.{b}.{p} is older than {floor}, the oldest Docket works with")),
        None => Some(format!("Can't read its version; Docket needs {floor} or later")),
    }
}

fn located(store: &Store, tools: &Tools) -> Vec<(ToolCheck, Option<PathBuf>)> {
    let (settings, err) = match read(store) {
        Ok(s) => (normalize(s), None),
        Err(e) => (ToolSettings::default(), Some(e)),
    };
    TOOLS.iter().map(|t| locate_one(t, &settings, err.as_deref(), tools)).collect()
}

/// Every tool as found on disk, without running anything: instant. Rows still good in `cache` come
/// back complete; the rest have `checked: false` and need [`check_each`].
pub fn locate(store: &Store, tools: &Tools, cache: &CheckCache) -> Vec<ToolCheck> {
    located(store, tools)
        .into_iter()
        .map(|(c, exe)| match exe.as_deref().and_then(Stamp::of) {
            Some(st) => cache.cached(c.clone(), &st).unwrap_or(c),
            None => c,
        })
        .collect()
}

/// Check every tool in parallel with `tools`' PATH (the one the app runs with), handing each result
/// to `on` as soon as it's done. Reuses what's still good in `cache` unless `force`. Returns them all,
/// in [`TOOLS`] order.
pub fn check_each(store: &Store, tools: &Tools, cache: &CheckCache, force: bool, on: impl Fn(&ToolCheck) + Sync) -> Vec<ToolCheck> {
    let on = &on;
    std::thread::scope(|sc| {
        let handles: Vec<_> = located(store, tools)
            .into_iter()
            .map(|(c, exe)| {
                sc.spawn(move || {
                    let c = match exe {
                        Some(exe) => probe(c, &exe, tools, cache, force),
                        None => c,
                    };
                    on(&c);
                    c
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().expect("tool check panicked")).collect()
    })
}

/// [`check_each`], all at once and from scratch.
pub fn check(store: &Store, tools: &Tools) -> Vec<ToolCheck> {
    check_each(store, tools, &CheckCache::default(), true, |_| {})
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn store() -> (tempfile::TempDir, Store) {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path().join("docket"));
        s.init().unwrap();
        (t, s)
    }

    fn script(path: &Path, body: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn settings(tools: &[(&str, &str)], extra: &[&str]) -> ToolSettings {
        ToolSettings {
            tools: tools.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
            extra_path: extra.iter().map(|s| s.to_string()).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn no_file_is_the_defaults_and_bad_json_is_an_error() {
        let (_t, s) = store();
        assert_eq!(read(&s).unwrap(), ToolSettings::default());
        std::fs::write(settings_file(&s), "{nope").unwrap();
        assert!(read(&s).is_err());
    }

    #[test]
    fn writing_keeps_keys_docket_does_not_know() {
        let (t, s) = store();
        std::fs::write(settings_file(&s), r#"{"editor": {"font": "Menlo"}, "tools": {"git": "/old/git"}}"#).unwrap();
        let gh = t.path().join("bin/gh");
        write(&s, &settings(&[("gh", gh.to_str().unwrap()), ("git", "  ")], &[" ~/bin "])).unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings_file(&s)).unwrap()).unwrap();
        assert_eq!(v["editor"]["font"], "Menlo");
        assert_eq!(v["tools"], serde_json::json!({"gh": gh.to_str().unwrap()}), "a cleared tool is dropped");
        assert_eq!(v["extraPath"], serde_json::json!(["~/bin"]));
    }

    #[test]
    fn empty_settings_still_have_both_keys() {
        let v = serde_json::to_value(ToolSettings::default()).unwrap();
        assert_eq!(v, serde_json::json!({"tools": {}, "extraPath": []}));
    }

    #[test]
    fn bad_settings_are_refused() {
        assert!(validate(&settings(&[("gh", "bin/gh")], &[])).unwrap_err().contains("full path"));
        assert!(validate(&settings(&[("vim", "/usr/bin/vim")], &[])).is_err());
        assert!(validate(&settings(&[("claude", "/usr/local/bin/claude")], &[])).unwrap_err().contains("on your PATH"));
        assert!(validate(&settings(&[], &["relative"])).is_err());
        assert!(validate(&settings(&[], &["/a:/b"])).is_err());
        assert!(validate(&settings(&[("gh", "~/bin/gh")], &["~/bin", "/opt/x"])).is_ok());
    }

    #[test]
    fn configured_tools_come_first_on_path_then_extra_folders() {
        let (t, s) = store();
        let custom = t.path().join("custom/gh-work");
        script(&custom, "echo custom gh");
        let p = effective_path(&s, &settings(&[("gh", custom.to_str().unwrap())], &["/extra/one", "/extra/two"]), "/usr/bin:/bin");
        let shims = shim_dir(&s);
        assert_eq!(p, format!("{}:/extra/one:/extra/two:/usr/bin:/bin", shims.display()));
        let tools = Tools { path: p };
        assert_eq!(tools.which("gh"), Some(shims.join("gh")));
        assert_eq!(std::fs::read_link(shims.join("gh")).unwrap(), custom);
        let out = tools.cmd("gh").output().unwrap();
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), "custom gh");
    }

    #[test]
    fn clearing_or_breaking_a_tool_path_drops_its_link() {
        let (t, s) = store();
        let custom = t.path().join("gh");
        script(&custom, "true");
        effective_path(&s, &settings(&[("gh", custom.to_str().unwrap())], &[]), "/usr/bin");
        assert!(shim_dir(&s).join("gh").exists());
        let p = effective_path(&s, &settings(&[("gh", "/no/such/gh")], &[]), "/usr/bin");
        assert!(!shim_dir(&s).join("gh").exists());
        assert_eq!(p, "/usr/bin", "no links, so the shim folder stays off PATH");
    }

    #[test]
    fn home_is_expanded() {
        let home = dirs::home_dir().unwrap();
        assert_eq!(expand("~/bin/gh"), home.join("bin/gh"));
        assert_eq!(expand("~"), home);
        assert_eq!(expand("/usr/bin/git"), PathBuf::from("/usr/bin/git"));
    }

    #[test]
    fn check_reports_versions_and_problems() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        script(&bin.join("hc"), &format!("echo hc {}", crate::hc::HC_VERSION));
        script(&bin.join("git"), "echo 'git version 2.50.1'");
        script(&bin.join("python3"), "echo 'Python 3.13.1' >&2"); // old Pythons print it to stderr
        script(&bin.join("gh"), r#"[ "$1" = auth ] && exit 1; echo 'gh version 2.106.1'"#);
        // claude: not installed.
        write(&s, &settings(&[("git", "/no/such/git")], &[])).unwrap();
        let tools = Tools { path: format!("{}:/usr/bin:/bin", bin.display()) };
        let checks = check(&s, &tools);
        let by = |n: &str| checks.iter().find(|c| c.name == n).unwrap().clone();

        assert_eq!(by("hc").version, Some(format!("hc {}", crate::hc::HC_VERSION)));
        assert_eq!(by("hc").problem, None);
        assert_eq!(by("python3").version.as_deref(), Some("Python 3.13.1"));
        assert_eq!(by("claude").problem.as_deref(), Some("Not found on PATH"));
        assert!(by("claude").required && !by("claude").configurable);
        assert_eq!(by("git").configured.as_deref(), Some("/no/such/git"));
        assert!(by("git").problem.unwrap().contains("No program at /no/such/git"));
        assert!(by("gh").problem.unwrap().contains("gh auth login"));
        assert_eq!(checks.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["hc", "claude", "git", "python3", "gh"]);
    }

    #[test]
    fn locating_runs_nothing_and_marks_what_is_left_to_check() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        let ran = t.path().join("ran");
        script(&bin.join("git"), &format!("touch {}; echo git version 2", ran.display()));
        let tools = Tools { path: bin.display().to_string() };
        let found = locate(&s, &tools, &CheckCache::default());
        let by = |n: &str| found.iter().find(|c| c.name == n).unwrap().clone();
        assert!(!ran.exists(), "locate must not run programs");
        assert!(!by("git").checked && by("git").path.is_some() && by("git").version.is_none());
        assert!(by("hc").checked, "nothing to run, so already final");
        assert_eq!(by("hc").problem.as_deref(), Some("Not found on PATH"));
    }

    #[test]
    fn each_result_is_handed_over_as_it_finishes() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        // Every tool but gh answers at once, so the order doesn't depend on how fast the machine's
        // real `python3` or `claude` start (on CI, `python3` took longer than gh's sleep).
        for t in TOOLS.iter().filter(|t| t.name != "gh") {
            script(&bin.join(t.name), &format!("echo {} 1", t.name));
        }
        script(&bin.join("gh"), r#"[ "$1" = auth ] && sleep 1; echo gh 2"#);
        // The system folders are only for `sleep`.
        let tools = Tools { path: format!("{}:/usr/bin:/bin", bin.display()) };
        let order = std::sync::Mutex::new(Vec::new());
        let all = check_each(&s, &tools, &CheckCache::default(), false, |c| order.lock().unwrap().push(c.name.clone()));
        let order = order.into_inner().unwrap();
        assert_eq!(order.len(), TOOLS.len());
        assert_eq!(order.last().map(String::as_str), Some("gh"), "the slow login check comes last: {order:?}");
        assert!(all.iter().all(|c| c.checked));
        assert_eq!(all.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["hc", "claude", "git", "python3", "gh"]);
    }

    /// A `bin` folder whose `git` and `gh` count their runs in `runs/<tool>-<arg>`.
    fn counting_tools(t: &tempfile::TempDir) -> (PathBuf, Tools) {
        let bin = t.path().join("bin");
        let runs = t.path().join("runs");
        std::fs::create_dir_all(&runs).unwrap();
        for name in ["git", "gh"] {
            script(&bin.join(name), &format!("echo x >> {}/{name}-$1; echo {name} 1.0", runs.display()));
        }
        (runs, Tools { path: format!("{}:/usr/bin:/bin", bin.display()) })
    }

    fn runs(dir: &Path, which: &str) -> usize {
        std::fs::read_to_string(dir.join(which)).map(|s| s.lines().count()).unwrap_or(0)
    }

    #[test]
    fn unchanged_programs_are_not_run_again() {
        let (t, s) = store();
        let (counts, tools) = counting_tools(&t);
        let cache = CheckCache::default();
        check_each(&s, &tools, &cache, false, |_| {});
        assert_eq!((runs(&counts, "git---version"), runs(&counts, "gh-auth")), (1, 1));

        // Opening Settings again: everything comes from the cache, complete, without running anything.
        let found = locate(&s, &tools, &cache);
        let git = found.iter().find(|c| c.name == "git").unwrap();
        assert!(git.checked && git.version.as_deref() == Some("git 1.0") && git.checked_at.is_some());
        check_each(&s, &tools, &cache, false, |_| {});
        assert_eq!((runs(&counts, "git---version"), runs(&counts, "gh-auth")), (1, 1));

        // Check again: everything runs.
        check_each(&s, &tools, &cache, true, |_| {});
        assert_eq!((runs(&counts, "git---version"), runs(&counts, "gh-auth")), (2, 2));
    }

    #[test]
    fn a_changed_program_is_run_again() {
        let (t, s) = store();
        let (counts, tools) = counting_tools(&t);
        let cache = CheckCache::default();
        check_each(&s, &tools, &cache, false, |_| {});
        // An upgrade rewrites the file (here: a longer one).
        script(&t.path().join("bin/git"), &format!("echo x >> {}/git-$1; echo git 2.0 upgraded", counts.display()));
        assert!(!locate(&s, &tools, &cache).iter().find(|c| c.name == "git").unwrap().checked);
        let all = check_each(&s, &tools, &cache, false, |_| {});
        assert_eq!(runs(&counts, "git---version"), 2);
        assert_eq!(all.iter().find(|c| c.name == "git").unwrap().version.as_deref(), Some("git 2.0 upgraded"));
    }

    #[test]
    fn an_old_github_login_check_is_run_again() {
        let (t, s) = store();
        let (counts, tools) = counting_tools(&t);
        let cache = CheckCache::default();
        check_each(&s, &tools, &cache, false, |_| {});
        let older = SystemTime::now() - AUTH_TTL - Duration::from_secs(1);
        cache.logins.lock().unwrap().get_mut("gh").unwrap().at = older;

        let gh = locate(&s, &tools, &cache).into_iter().find(|c| c.name == "gh").unwrap();
        assert!(!gh.checked, "the login is too old to show as current");
        let all = check_each(&s, &tools, &cache, false, |_| {});
        assert_eq!((runs(&counts, "gh---version"), runs(&counts, "gh-auth")), (1, 2), "only the login runs again");
        assert!(all.iter().find(|c| c.name == "gh").unwrap().checked_at.unwrap() > secs(older));
    }

    #[test]
    fn a_failed_version_is_not_kept() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        script(&bin.join("git"), "exit 1");
        let tools = Tools { path: bin.display().to_string() };
        let cache = CheckCache::default();
        check_each(&s, &tools, &cache, false, |_| {});
        assert!(!locate(&s, &tools, &cache).iter().find(|c| c.name == "git").unwrap().checked);
    }

    #[test]
    fn a_program_that_hangs_times_out() {
        let t = tempfile::tempdir().unwrap();
        let exe = t.path().join("slow");
        script(&exe, "sleep 30");
        let start = Instant::now();
        let e = run_with(&exe, &["--version"], "/usr/bin:/bin", Duration::from_millis(300)).unwrap_err();
        assert!(e.contains("took over"), "{e}");
        assert!(start.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn output_held_open_after_exit_times_out() {
        // Exits at once, but leaves a background process holding stdout open.
        let t = tempfile::tempdir().unwrap();
        let exe = t.path().join("leaves-a-child");
        script(&exe, "echo v1; sleep 30 &");
        let start = Instant::now();
        let e = run_with(&exe, &["--version"], "/usr/bin:/bin", Duration::from_millis(300)).unwrap_err();
        assert!(e.contains("took over"), "{e}");
        assert!(start.elapsed() < Duration::from_secs(5), "the read must give up too");
    }

    #[test]
    fn a_failing_tool_is_a_problem() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        script(&bin.join("hc"), "echo 'boom' >&2; exit 3");
        let tools = Tools { path: bin.display().to_string() };
        let hc = check(&s, &tools).into_iter().find(|c| c.name == "hc").unwrap();
        assert!(hc.problem.unwrap().contains("boom"));
    }

    #[test]
    fn an_hc_below_the_floor_is_a_problem() {
        let (t, s) = store();
        let bin = t.path().join("bin");
        let tools = Tools { path: bin.display().to_string() };
        let hc = |out: &str| {
            script(&bin.join("hc"), &format!("echo '{out}'"));
            check_each(&s, &tools, &CheckCache::default(), true, |_| ()).into_iter().find(|c| c.name == "hc").unwrap()
        };
        let old = hc("hc 0.1.20");
        assert_eq!(old.version.as_deref(), Some("hc 0.1.20"));
        assert_eq!(old.problem.as_deref(), Some("Version 0.1.20 is older than 0.1.23, the oldest Docket works with"));
        assert_eq!(hc("hc 0.2.0").problem, None);
        assert!(hc("hc dev build").problem.unwrap().contains("Can't read its version"));
    }
}


