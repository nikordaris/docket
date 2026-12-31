//! Running a docket's source plugin. A source plugin (`source-plugins/<id>/`: `plugin.json` and one
//! program) knows how to talk to a service; a docket uses one with settings, such as which GitHub repo
//! and which events make an item.
use crate::plugin;
use crate::store::{DocketRecord, Store, Tags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, thiserror::Error)]
pub enum SourceError {
    #[error("source manifest: {0}")]
    Manifest(String),
    #[error("source plugin `{0}` is not enabled (new or changed since it was enabled); review it in Settings")]
    Disabled(String),
    #[error("docket `{0}` is paused")]
    Paused(String),
    #[error("no docket `{0}`")]
    NoDocket(String),
    #[error("`{cmd}` exited with {code:?}: {stderr}")]
    Exit { cmd: String, code: Option<i32>, stderr: String },
    #[error("`{0}` timed out")]
    Timeout(String),
    #[error("`{0}` printed more than the output limit")]
    TooLarge(String),
    #[error("`{cmd}` printed invalid output: {msg}")]
    BadOutput { cmd: String, msg: String },
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

/// An item as a source reports it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceItem {
    pub id: String,
    pub title: String,
    pub updated_at: String,
    #[serde(default)]
    pub tags: Tags,
    #[serde(default)]
    pub payload: serde_json::Value,
}

#[derive(Debug, Deserialize)]
struct ListOutput {
    items: Vec<SourceItem>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CheckState {
    Open,
    Closed,
}

#[derive(Debug, Deserialize)]
struct CheckOutput {
    state: CheckState,
}

pub use crate::plugin::valid_id;

/// A source plugin's manifest; it must say how often to run.
pub fn load_manifest(dir: &Path) -> Result<plugin::Manifest, SourceError> {
    let m = plugin::load_manifest(dir).map_err(SourceError::Manifest)?;
    match m.interval_seconds {
        Some(n) if n >= 60 => Ok(m),
        _ => Err(SourceError::Manifest("intervalSeconds must be at least 60".into())),
    }
}

/// Docket `name`'s program and its plugin's manifest. Refused unless the plugin is enabled and the docket
/// isn't paused. The program runs in the plugin folder, with the docket's `name` and settings in
/// `DOCKET_NAME` and `DOCKET_CONFIG` (a JSON object).
pub fn program(store: &Store, name: &str) -> Result<(Program, DocketRecord), SourceError> {
    let rec = store.read_docket(name)?.ok_or_else(|| SourceError::NoDocket(name.into()))?;
    let (prog, _) = plugin_program(store, &rec.plugin, &rec.name, &rec.config)?;
    if rec.paused {
        return Err(SourceError::Paused(rec.label().into()));
    }
    Ok((prog, rec))
}

/// Plugin `plugin`'s program, set up for a docket called `name` with `config`, and its manifest.
/// Refused unless the plugin is enabled.
fn plugin_program(
    store: &Store,
    plugin: &str,
    name: &str,
    config: &std::collections::BTreeMap<String, String>,
) -> Result<(Program, plugin::Manifest), SourceError> {
    let dir = store.source_plugin_dir(plugin);
    let m = load_manifest(&dir)?;
    if !store.is_enabled(plugin)? {
        return Err(SourceError::Disabled(plugin.into()));
    }
    let prog = Program {
        exec: dir.join(&m.exec),
        cwd: dir,
        env: m.env.clone(),
        extra_env: vec![
            ("DOCKET_NAME".into(), name.into()),
            ("DOCKET_CONFIG".into(), serde_json::to_string(config).expect("serializable")),
        ],
    };
    Ok((prog, m))
}

/// How many items a preview shows.
pub const PREVIEW_ITEMS: usize = 5;

/// One item of a preview.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewItem {
    pub id: String,
    pub title: String,
    /// The item's `url` tag, if it has one.
    pub url: Option<String>,
}

/// What plugin `plugin` would list with `config`, before any docket uses it: its first
/// [`PREVIEW_ITEMS`] items, and how many it listed. The settings are checked as a new docket's are,
/// the program runs `list` with `DOCKET_NAME` empty and `DOCKET_PREVIEW` set to the count it may stop at,
/// and nothing is written.
pub fn preview(
    store: &Store,
    plugin: &str,
    config: &std::collections::BTreeMap<String, String>,
    limits: Limits,
) -> Result<(Vec<PreviewItem>, usize), String> {
    let m = load_manifest(&store.source_plugin_dir(plugin)).map_err(|e| e.to_string())?;
    let config = plugin::normalize_config(&m, config)?;
    let (mut prog, _) = plugin_program(store, plugin, "", &config).map_err(|e| e.to_string())?;
    prog.extra_env.push(("DOCKET_PREVIEW".into(), PREVIEW_ITEMS.to_string()));
    let items = parse_list(&run_program(&prog, "list", None, limits).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let total = items.len();
    let shown = items
        .into_iter()
        .take(PREVIEW_ITEMS)
        .map(|i| PreviewItem { url: i.tags.get("url").cloned(), id: i.id, title: i.title })
        .collect();
    Ok((shown, total))
}

/// `<docket>-<first 12 hex of sha256(docket, item id)>`. The docket is in the hash too, since two can list
/// the same item, each with its own copy, and Herdr agents are named by it (`session::agent_name`).
pub fn item_slug(docket: &str, id: &str) -> String {
    let mut h = Sha256::new();
    for part in [docket, id] {
        h.update(part.as_bytes());
        h.update([0]);
    }
    let h = hex::encode(h.finalize());
    format!("{docket}-{}", &h[..12])
}

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub timeout: Duration,
    pub max_output: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Limits { timeout: Duration::from_secs(60), max_output: 5 * 1024 * 1024 }
    }
}

/// A plugin program and how to run it.
pub struct Program {
    pub exec: PathBuf,
    pub cwd: PathBuf,
    /// Variables passed through from Docket's environment, by name.
    pub env: Vec<String>,
    /// Variables Docket sets itself.
    pub extra_env: Vec<(String, String)>,
}

/// Run `<exec> <cmd>` in `cwd` with a clean environment: `PATH`, `HOME`, the named variables
/// and `extra_env`. Fails on non-zero exit, timeout, or oversized output.
pub fn run_program(p: &Program, cmd: &str, stdin: Option<&[u8]>, limits: Limits) -> Result<String, SourceError> {
    let mut c = Command::new(&p.exec);
    c.arg(cmd)
        .current_dir(&p.cwd)
        .env_clear()
        .env("PATH", crate::shellenv::path());
    if let Some(home) = dirs::home_dir() {
        c.env("HOME", home);
    }
    for k in &p.env {
        if let Ok(v) = std::env::var(k) {
            c.env(k, v);
        }
    }
    for (k, v) in &p.extra_env {
        c.env(k, v);
    }
    run_command(c, cmd, stdin, limits)
}

/// Run `c` and return what it prints. Fails as [`run_program`] does; `cmd` is what errors call it.
pub fn run_command(mut c: Command, cmd: &str, stdin: Option<&[u8]>, limits: Limits) -> Result<String, SourceError> {
    c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0); // so a timeout kills the whole tree
    }
    let mut child = c.spawn()?;
    let pgid = child.id() as i32;

    let input = stdin.map(|b| b.to_vec()).unwrap_or_default();
    let mut sin = child.stdin.take().unwrap();
    let writer = std::thread::spawn(move || {
        let _ = sin.write_all(&input);
    });
    let cap = limits.max_output;
    let mut sout = child.stdout.take().unwrap();
    let out_t = std::thread::spawn(move || {
        // Keep at most cap+1 bytes but drain the rest, so the child never blocks on a full pipe.
        let mut buf = Vec::new();
        let mut chunk = [0u8; 65536];
        while let Ok(n) = sout.read(&mut chunk) {
            if n == 0 {
                break;
            }
            let room = (cap + 1).saturating_sub(buf.len());
            buf.extend_from_slice(&chunk[..n.min(room)]);
        }
        buf
    });
    let mut serr = child.stderr.take().unwrap();
    let err_t = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = (&mut serr).take(64 * 1024).read_to_end(&mut buf);
        buf
    });

    let kill = |child: &mut std::process::Child| {
        #[cfg(unix)]
        unsafe {
            libc_kill(-pgid, 9);
        }
        let _ = child.kill();
        let _ = child.wait();
    };

    let deadline = Instant::now() + limits.timeout;
    let status = loop {
        if let Some(s) = child.try_wait()? {
            break s;
        }
        if Instant::now() >= deadline {
            kill(&mut child);
            return Err(SourceError::Timeout(cmd.into()));
        }
        std::thread::sleep(Duration::from_millis(20));
    };
    let _ = writer.join();
    let out = out_t.join().unwrap_or_default();
    let err = err_t.join().unwrap_or_default();
    if !status.success() {
        return Err(SourceError::Exit {
            cmd: cmd.into(),
            code: status.code(),
            stderr: String::from_utf8_lossy(&err).trim().to_string(),
        });
    }
    if out.len() > cap {
        return Err(SourceError::TooLarge(cmd.into()));
    }
    String::from_utf8(out).map_err(|_| SourceError::BadOutput { cmd: cmd.into(), msg: "not UTF-8".into() })
}

#[cfg(unix)]
unsafe extern "C" {
    #[link_name = "kill"]
    fn libc_kill(pid: i32, sig: i32) -> i32;
}

fn validate_item(i: &SourceItem) -> Result<(), String> {
    if i.id.is_empty() {
        return Err("item with empty id".into());
    }
    if i.updated_at.is_empty() {
        return Err(format!("item `{}` has no updatedAt", i.id));
    }
    Ok(())
}

pub fn parse_list(out: &str) -> Result<Vec<SourceItem>, SourceError> {
    let l: ListOutput = serde_json::from_str(out)
        .map_err(|e| SourceError::BadOutput { cmd: "list".into(), msg: e.to_string() })?;
    let mut seen = std::collections::HashSet::new();
    for i in &l.items {
        validate_item(i).map_err(|msg| SourceError::BadOutput { cmd: "list".into(), msg })?;
        if !seen.insert(i.id.clone()) {
            return Err(SourceError::BadOutput { cmd: "list".into(), msg: format!("duplicate id `{}`", i.id) });
        }
    }
    Ok(l.items)
}

pub fn parse_check(out: &str) -> Result<CheckState, SourceError> {
    serde_json::from_str::<CheckOutput>(out)
        .map(|c| c.state)
        .map_err(|e| SourceError::BadOutput { cmd: "check".into(), msg: e.to_string() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::tests::{ctl, fake_docket, list_json};
    use std::collections::BTreeMap;

    fn quick() -> Limits {
        Limits { timeout: Duration::from_secs(10), max_output: 1 << 20 }
    }

    #[test]
    fn preview_runs_list_with_unsaved_settings_and_writes_nothing() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        fake_docket(&s, "web");
        let items: Vec<(String, &str)> = (1..=7).map(|n| (format!("i{n}"), "t")).collect();
        let refs: Vec<(&str, &str)> = items.iter().map(|(a, b)| (a.as_str(), *b)).collect();
        ctl(&s, "list.out", &list_json(&refs));
        let before = s.list_items().unwrap().len();

        let cfg: BTreeMap<String, String> = [("q".to_string(), "label:bug".to_string())].into();
        let (shown, total) = preview(&s, "fake", &cfg, quick()).unwrap();
        assert_eq!(total, 7);
        assert_eq!(shown.len(), PREVIEW_ITEMS);
        assert_eq!(shown[0], PreviewItem { id: "i1".into(), title: "T i1".into(), url: None });
        // The fake manifest names no settings, so the unknown key is dropped, as on create.
        assert_eq!(std::fs::read_to_string(s.root.join("ctl/env.out")).unwrap(), " {}");
        assert_eq!(std::fs::read_to_string(s.root.join("ctl/preview.out")).unwrap(), "5");
        assert_eq!(s.list_items().unwrap().len(), before);
    }

    #[test]
    fn preview_reports_plugin_errors_and_refuses_disabled_plugins() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        fake_docket(&s, "web");
        ctl(&s, "list.out", "");
        ctl(&s, "list.exit", "3");
        let err = preview(&s, "fake", &BTreeMap::new(), quick()).unwrap_err();
        assert!(err.contains("exited with Some(3)"), "{err}");

        // Changing the folder turns the plugin off again.
        std::fs::write(s.source_plugin_dir("fake").join("extra"), "x").unwrap();
        assert!(preview(&s, "fake", &BTreeMap::new(), quick()).unwrap_err().contains("not enabled"));
    }
}
