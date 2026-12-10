//! An app opened from Finder gets a short PATH (`/usr/bin:/bin:...`). Ask the user's login shell
//! for the real one so `gh`, `herdr`, `claude` and `python3` are found.
use std::process::Command;
use std::sync::OnceLock;
use std::time::Duration;

static PATH: OnceLock<String> = OnceLock::new();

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

/// The PATH every child process gets. Computed once.
pub fn path() -> &'static str {
    PATH.get_or_init(compute)
}

/// Find a program on [`path`].
pub fn which(prog: &str) -> Option<std::path::PathBuf> {
    path().split(':').map(|d| std::path::Path::new(d).join(prog)).find(|p| p.is_file())
}

/// A `Command` for a tool, resolved on the login-shell PATH and given that PATH.
pub fn command(prog: &str) -> Command {
    let exe = which(prog).unwrap_or_else(|| prog.into());
    let mut c = Command::new(exe);
    c.env("PATH", path());
    c
}
