//! An app opened from Finder gets a short PATH (`/usr/bin:/bin:...`). Ask the user's login shell
//! for the real one so `gh`, `herdr`, `claude` and `python3` are found.
use std::process::Command;
use std::sync::{OnceLock, RwLock};
use std::time::Duration;

static LOGIN: OnceLock<String> = OnceLock::new();
/// The login PATH with the user's tool settings applied (see `toolconfig`); `None` until applied.
static EFFECTIVE: RwLock<Option<String>> = RwLock::new(None);

const MARK: &str = "__DOCKET_PATH__";

/// Run `$SHELL -l -i -c 'printf ...$PATH'` and pick the value out between markers, so banner
/// text printed by shell startup files does not leak in. Falls back to the current PATH.
pub fn login_shell_path(shell: &str, fallback: &str) -> String {
    let script = format!("printf '{MARK}%s{MARK}' \"$PATH\"");
    let child = Command::new(shell)
        .args(["-l", "-i", "-c", &script])
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .spawn();
    let Ok(child) = child else { return fallback.to_string() };
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(child.wait_with_output());
    });
    match rx.recv_timeout(Duration::from_secs(10)) {
        Ok(Ok(out)) => {
            let s = String::from_utf8_lossy(&out.stdout);
            s.split(MARK).nth(1).filter(|p| !p.is_empty()).map(str::to_string).unwrap_or_else(|| fallback.to_string())
        }
        _ => fallback.to_string(),
    }
}

fn compute() -> String {
    let current = std::env::var("PATH").unwrap_or_else(|_| "/usr/bin:/bin".into());
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let mut p = login_shell_path(&shell, &current);
    // Homebrew's default locations, in case the login shell does not add them.
    for extra in ["/opt/homebrew/bin", "/usr/local/bin"] {
        if !p.split(':').any(|x| x == extra) {
            p.push(':');
            p.push_str(extra);
        }
    }
    p
}

/// The login shell's PATH, with Homebrew's folders. Computed once.
pub fn login_path() -> &'static str {
    LOGIN.get_or_init(compute)
}

/// Replace the PATH child processes get (the login PATH plus the user's tool settings).
pub fn set_path(p: String) {
    *EFFECTIVE.write().unwrap() = Some(p);
}

/// The PATH every child process gets.
pub fn path() -> String {
    EFFECTIVE.read().unwrap().clone().unwrap_or_else(|| login_path().to_string())
}
