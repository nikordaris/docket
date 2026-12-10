//! Source extension API, version 1: a folder with `source.json` and one program.
use crate::store::Tags;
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
    #[error("source `{0}` is not enabled (new or changed since it was enabled)")]
    Disabled(String),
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub api_version: u32,
    pub id: String,
    pub name: String,
    pub exec: String,
    pub interval_seconds: u64,
    #[serde(default)]
    pub env: Vec<String>,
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

pub fn valid_id(id: &str) -> bool {
    let b = id.as_bytes();
    !b.is_empty()
        && b.len() <= 32
        && b[0].is_ascii_lowercase()
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

pub fn load_manifest(dir: &Path) -> Result<Manifest, SourceError> {
    let bytes = std::fs::read(dir.join("source.json"))
        .map_err(|e| SourceError::Manifest(format!("{}: {e}", dir.display())))?;
    let m: Manifest = serde_json::from_slice(&bytes).map_err(|e| SourceError::Manifest(e.to_string()))?;
    let folder = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if m.api_version != 1 {
        return Err(SourceError::Manifest(format!("unsupported apiVersion {}", m.api_version)));
    }
    if !valid_id(&m.id) {
        return Err(SourceError::Manifest(format!("invalid id `{}`", m.id)));
    }
    if m.id != folder {
        return Err(SourceError::Manifest(format!("id `{}` does not match folder `{folder}`", m.id)));
    }
    if m.interval_seconds < 60 {
        return Err(SourceError::Manifest("intervalSeconds must be at least 60".into()));
    }
    let exec = dir.join(&m.exec);
    if !exec.starts_with(dir) || m.exec.contains("..") {
        return Err(SourceError::Manifest("exec must be inside the source folder".into()));
    }
    Ok(m)
}

/// `<source id>-<first 12 hex of sha256(item id)>`.
pub fn item_slug(source: &str, id: &str) -> String {
    let h = hex::encode(Sha256::digest(id.as_bytes()));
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

pub fn run_source(dir: &Path, cmd: &str, stdin: Option<&[u8]>) -> Result<String, SourceError> {
    run_source_with(dir, cmd, stdin, Limits::default())
}

/// Run `<exec> <cmd>` in the source folder with a clean environment: `PATH`, `HOME`, and the
/// variables the manifest names. Fails on non-zero exit, timeout, or oversized output.
pub fn run_source_with(dir: &Path, cmd: &str, stdin: Option<&[u8]>, limits: Limits) -> Result<String, SourceError> {
    let m = load_manifest(dir)?;
    let exec: PathBuf = dir.join(&m.exec);
    let mut c = Command::new(&exec);
    c.arg(cmd)
        .current_dir(dir)
        .env_clear()
        .env("PATH", crate::shellenv::path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(home) = dirs::home_dir() {
        c.env("HOME", home);
    }
    for k in &m.env {
        if let Ok(v) = std::env::var(k) {
            c.env(k, v);
        }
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

pub fn parse_check(out: &str) -> Result<CheckState, SourceError> {
    serde_json::from_str::<CheckOutput>(out)
        .map(|c| c.state)
        .map_err(|e| SourceError::BadOutput { cmd: "check".into(), msg: e.to_string() })
}
