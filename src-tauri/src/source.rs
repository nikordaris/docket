//! Queue sources. A source plugin (`source-plugins/<id>/`: `plugin.json` and one program) knows how
//! to talk to a service; a source is one use of it with settings, such as one GitHub repo and which
//! events make an item. A source belongs to a docket (it is kept in its `sources.json`) and fills
//! that docket.
use crate::plugin;
use crate::store::{PluginKind, Store, Tags};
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
    #[error("source `{0}` is paused")]
    Paused(String),
    #[error("no source `{1}` in docket `{0}`")]
    NoSource(String, String),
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

/// Workspace `ws`'s source `name`: its program and its plugin's manifest, if the plugin is enabled
/// and the source is not paused. The program runs in the plugin folder, with the source's name and
/// settings in `DOCKET_SOURCE` and `DOCKET_CONFIG` (a JSON object).
pub fn program(store: &Store, ws: &str, name: &str) -> Result<(Program, plugin::Manifest), SourceError> {
    let rec = store.read_source(ws, name)?.ok_or_else(|| SourceError::NoSource(ws.into(), name.into()))?;
    let dir = store.source_plugin_dir(&rec.plugin);
    let m = load_manifest(&dir)?;
    if !store.is_enabled_of(PluginKind::Source, &rec.plugin)? {
        return Err(SourceError::Disabled(rec.plugin));
    }
    if rec.paused {
        return Err(SourceError::Paused(name.into()));
    }
    let prog = Program {
        exec: dir.join(&m.exec),
        cwd: dir,
        env: m.env.clone(),
        extra_env: vec![
            ("DOCKET_SOURCE".into(), rec.name.clone()),
            ("DOCKET_CONFIG".into(), serde_json::to_string(&rec.config).expect("serializable")),
        ],
    };
    Ok((prog, m))
}

/// `<source name>-<first 12 hex of sha256(docket, source name, item id)>`. The docket is in
/// the hash because source names are only unique within a docket, and two dockets' sources can
/// list the same item (each docket keeps its own copy). Items synced before sources belonged to
/// dockets keep their old slugs (hash of the item id alone); sync finds them by id.
pub fn item_slug(ws: &str, source: &str, id: &str) -> String {
    let mut h = Sha256::new();
    for part in [ws, source, id] {
        h.update(part.as_bytes());
        h.update([0]);
    }
    let h = hex::encode(h.finalize());
    format!("{source}-{}", &h[..12])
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
        .env("PATH", crate::shellenv::path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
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

/// What `render` gives: the item's document, and per pull request its description and diff.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Rendered {
    pub doc: String,
    #[serde(default)]
    pub prs: std::collections::BTreeMap<String, PrDocs>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct PrDocs {
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub diff: String,
}

/// `render`'s output: a JSON object with `doc` (and optionally `prs`), or plain Markdown, which is
/// the doc alone. Output that starts with `{` but isn't such an object is an error, not a doc.
pub fn parse_render(out: &str) -> Result<Rendered, SourceError> {
    if !out.trim_start().starts_with('{') {
        return Ok(Rendered { doc: out.to_string(), prs: Default::default() });
    }
    let r: Rendered = serde_json::from_str(out).map_err(|e| SourceError::BadOutput { cmd: "render".into(), msg: e.to_string() })?;
    if let Some(bad) = r.prs.keys().find(|k| k.is_empty() || !k.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) {
        return Err(SourceError::BadOutput { cmd: "render".into(), msg: format!("bad pull request key `{bad}`") });
    }
    Ok(r)
}

pub fn parse_check(out: &str) -> Result<CheckState, SourceError> {
    serde_json::from_str::<CheckOutput>(out)
        .map(|c| c.state)
        .map_err(|e| SourceError::BadOutput { cmd: "check".into(), msg: e.to_string() })
}
