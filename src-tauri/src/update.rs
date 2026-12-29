//! Updating the installed app from `main`: noticing new commits, then building, swapping and
//! relaunching when the user asks. It builds from source on this Mac; it doesn't download releases.
//!
//! **When it's on.** Only in an app built by `scripts/build-app.sh`, which records the commit and the
//! checkout it built from (`DOCKET_BUILD_COMMIT`, `DOCKET_BUILD_CHECKOUT`, read at compile time).
//! `npm run dev` and a plain `tauri build` have neither, so they never offer an update.
//!
//! **The checkout** is a clone only this module and `scripts/install-app.sh` use (by default
//! `~/Library/Application Support/dev.docket.app/source`). Updating throws away changes in it. It's
//! kept between updates so builds are incremental. `update.log`, next to it, has the last update's
//! output.
//!
//! **Data flow.** [`Updater::watch`] fetches `main` every minute. [`Updater::install`] checks out the
//! latest `main` and runs *that commit's* `scripts/build-app.sh <app>`, so changes to the build steps
//! ship with the code that needs them. Its `==> ` lines are the steps shown. Each change of
//! [`Status`] goes to the UI as an `update-status` event (`src/Update.tsx`).
//!
//! **Rules that must hold**
//! - The installed app is replaced only after a build succeeds, as the script's last step.
//! - Whether there's an update is "is `main` a different commit", not "is it newer", so a force-push
//!   is followed too.
//! - A failed check isn't shown (being offline is normal). A failed update is.
//!
//! Relaunching ends the app's own terminals. Claude sessions run in Herdr and carry on, and their
//! Docket tools reach the new app because each call opens its own connection (see `mcp.rs`).
use crate::tools::Tools;
use serde::Serialize;
use std::collections::VecDeque;
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

const CHECK_EVERY: Duration = Duration::from_secs(60);
const REMOTE_MAIN: &str = "refs/remotes/origin/main";
/// How many commit titles the UI gets.
const TITLES: usize = 5;
/// How many of the last output lines a failure shows.
const TAIL: usize = 15;

/// What this app was built from, and where it's installed.
#[derive(Debug, Clone)]
pub struct Build {
    commit: String,
    checkout: PathBuf,
    app: PathBuf,
}

impl Build {
    /// `None` unless `scripts/build-app.sh` built this app and it runs from an app bundle.
    pub fn current() -> Option<Build> {
        Some(Build {
            commit: option_env!("DOCKET_BUILD_COMMIT")?.into(),
            checkout: option_env!("DOCKET_BUILD_CHECKOUT")?.into(),
            app: bundle_of(&std::env::current_exe().ok()?)?,
        })
    }

    fn log(&self) -> PathBuf {
        self.checkout.with_file_name("update.log")
    }
}

/// `/X/Docket.app/Contents/MacOS/docket` → `/X/Docket.app`.
fn bundle_of(exe: &Path) -> Option<PathBuf> {
    let app = exe.parent()?.parent()?.parent()?;
    (app.extension()? == "app").then(|| app.to_path_buf())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Status {
    /// This build doesn't update itself.
    Off,
    Current,
    /// `main` is at `commit`. `count` is how many commits this app lacks (0 when `main` moved back),
    /// and `titles` the newest of them.
    Available { commit: String, count: usize, titles: Vec<String> },
    Updating { commit: String, step: String },
    /// Updating to `commit` failed. The installed app is unchanged.
    Failed { commit: String, message: String, log: PathBuf },
}

pub struct Updater {
    build: Option<Build>,
    status: Mutex<Status>,
    /// Held while git changes the checkout, so a check and an update don't trip over each other.
    git: Mutex<()>,
}

impl Updater {
    pub fn new(build: Option<Build>) -> Self {
        let status = if build.is_some() { Status::Current } else { Status::Off };
        Updater { build, status: Mutex::new(status), git: Mutex::new(()) }
    }

    pub fn status(&self) -> Status {
        self.status.lock().unwrap().clone()
    }

    /// Check now and then every minute, for as long as the app runs. Returns at once when off.
    pub fn watch(&self, tools: impl Fn() -> Tools, report: impl Fn(Status)) {
        if self.build.is_none() {
            return;
        }
        loop {
            match self.check(&tools()) {
                Ok(Some(s)) => report(s),
                Ok(None) => {}
                Err(e) => eprintln!("docket: checking for updates: {e}"),
            }
            std::thread::sleep(CHECK_EVERY);
        }
    }

    /// Fetch `main` and compare. Returns the new status if it changed.
    fn check(&self, tools: &Tools) -> Result<Option<Status>, String> {
        let Some(b) = &self.build else { return Ok(None) };
        if matches!(self.status(), Status::Updating { .. }) {
            return Ok(None);
        }
        let found = {
            let _git = self.git.lock().unwrap();
            fetch(tools, b)?;
            compare(tools, b)?
        };
        let mut now = self.status.lock().unwrap();
        let keep = match (&*now, &found) {
            (Status::Updating { .. }, _) => true,
            // Offering the commit that just failed again would hide what went wrong.
            (Status::Failed { commit, .. }, Status::Available { commit: latest, .. }) => commit == latest,
            (was, found) => was == found,
        };
        if keep {
            return Ok(None);
        }
        *now = found.clone();
        Ok(Some(found))
    }

    /// Build the latest `main` and put it in place of this app. `Ok` means the new app is there and
    /// this one should restart. Refused when there's no update or one is under way.
    pub fn install(&self, tools: &Tools, report: impl Fn(Status)) -> Result<(), String> {
        let Some(b) = &self.build else { return Err("this build of Docket doesn't update itself".into()) };
        let mut commit = {
            let mut now = self.status.lock().unwrap();
            let commit = match &*now {
                Status::Available { commit, .. } | Status::Failed { commit, .. } => commit.clone(),
                Status::Updating { .. } => return Err("an update is already under way".into()),
                Status::Off | Status::Current => return Err("Docket is up to date".into()),
            };
            *now = Status::Updating { commit: commit.clone(), step: "Getting the latest code".into() };
            commit
        };
        report(self.status());
        let result = self.run(b, tools, &mut commit, &report);
        if let Err(message) = &result {
            let failed = Status::Failed { commit, message: message.clone(), log: b.log() };
            *self.status.lock().unwrap() = failed.clone();
            report(failed);
        }
        result
    }

    /// `commit` becomes the one being built, which can be newer than the one offered.
    fn run(&self, b: &Build, tools: &Tools, commit: &mut String, report: &impl Fn(Status)) -> Result<(), String> {
        let mut log = File::create(b.log()).map_err(|e| format!("can't write {}: {e}", b.log().display()))?;
        let got = {
            let _git = self.git.lock().unwrap();
            fetch(tools, b)
                .and_then(|_| git(tools, b, &["checkout", "--quiet", "--force", "--detach", REMOTE_MAIN]))
                .and_then(|_| git(tools, b, &["rev-parse", "HEAD"]))
        };
        *commit = got.inspect_err(|e| drop(writeln!(log, "{e}")))?;

        let mut cmd = tools.cmd("bash");
        cmd.arg("scripts/build-app.sh").arg(&b.app).current_dir(&b.checkout);
        let tail = run_logged(cmd, &mut log, |step| {
            let s = Status::Updating { commit: commit.clone(), step: step.into() };
            *self.status.lock().unwrap() = s.clone();
            report(s);
        });
        tail.map_err(|tail| if tail.is_empty() { "The build stopped without saying why.".into() } else { tail })
    }
}

/// Run `cmd`, copying its output to `log` and passing each `==> ` line to `step`. Fails with the end
/// of the output.
fn run_logged(mut cmd: Command, log: &mut File, step: impl Fn(&str)) -> Result<(), String> {
    let fail = |e: std::io::Error| format!("can't run the build: {e}");
    let (out, stdout) = std::io::pipe().map_err(fail)?;
    let stderr = stdout.try_clone().map_err(fail)?;
    let mut child = cmd.stdin(std::process::Stdio::null()).stdout(stdout).stderr(stderr).spawn().map_err(fail)?;
    // The command holds our copies of the pipe's write end; the output ends once they're closed.
    drop(cmd);
    let mut tail: VecDeque<String> = VecDeque::new();
    let mut out = BufReader::new(out);
    let mut line = Vec::new();
    while out.read_until(b'\n', &mut line).map_err(fail)? > 0 {
        let _ = log.write_all(&line);
        let text = String::from_utf8_lossy(&line).trim_end().to_string();
        line.clear();
        if let Some(s) = text.strip_prefix("==> ") {
            step(s);
        }
        if !text.is_empty() {
            if tail.len() == TAIL {
                tail.pop_front();
            }
            tail.push_back(text);
        }
    }
    if child.wait().map_err(fail)?.success() { Ok(()) } else { Err(Vec::from(tail).join("\n")) }
}

fn git(tools: &Tools, b: &Build, args: &[&str]) -> Result<String, String> {
    let out = tools
        .cmd("git")
        .args(args)
        .current_dir(&b.checkout)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(std::process::Stdio::null())
        .output()
        .map_err(|e| format!("can't run git in {}: {e}", b.checkout.display()))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(format!("git {} failed: {}", args[0], String::from_utf8_lossy(&out.stderr).trim()))
    }
}

fn fetch(tools: &Tools, b: &Build) -> Result<(), String> {
    git(tools, b, &["fetch", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"]).map(drop)
}

/// The fetched `main` against the commit this app was built from.
fn compare(tools: &Tools, b: &Build) -> Result<Status, String> {
    let commit = git(tools, b, &["rev-parse", REMOTE_MAIN])?;
    if commit == b.commit {
        return Ok(Status::Current);
    }
    // Fails if the built commit is gone from the checkout (a fresh clone after a force-push).
    let log = git(tools, b, &["log", "--format=%s", &format!("{}..{REMOTE_MAIN}", b.commit)]).unwrap_or_default();
    let titles: Vec<String> = log.lines().map(str::to_string).collect();
    Ok(Status::Available { commit, count: titles.len(), titles: titles.into_iter().take(TITLES).collect() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// An "upstream" repo, a checkout of it, and an "installed" app built from its first commit.
    struct Setup {
        dir: tempfile::TempDir,
        updater: Updater,
    }

    fn sh(dir: &Path, script: &str) -> String {
        let out = Command::new("bash").args(["-ec", script]).current_dir(dir).output().unwrap();
        assert!(out.status.success(), "{script}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    impl Setup {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            sh(
                dir.path(),
                "git init -q -b main up; cd up
                 git config user.name t; git config user.email t@example.com; git config commit.gpgsign false
                 mkdir scripts; echo 'exit 1' > scripts/build-app.sh; git add .; git commit -qm first
                 cd ..; git clone -q up source; mkdir Docket.app; echo old > Docket.app/v",
            );
            let build = Build {
                commit: sh(&dir.path().join("up"), "git rev-parse HEAD"),
                checkout: dir.path().join("source"),
                app: dir.path().join("Docket.app"),
            };
            Setup { dir, updater: Updater::new(Some(build)) }
        }

        /// Land a commit whose build script is `script`.
        fn land(&self, title: &str, script: &str) -> String {
            let up = self.dir.path().join("up");
            std::fs::write(up.join("scripts/build-app.sh"), format!("# {title}\n{script}\n")).unwrap();
            sh(&up, &format!("git commit -qam '{title}'; git rev-parse HEAD"))
        }

        fn check(&self) -> Option<Status> {
            self.updater.check(&Tools::current()).unwrap()
        }

        fn installed(&self) -> String {
            std::fs::read_to_string(self.dir.path().join("Docket.app/v")).unwrap().trim().into()
        }
    }

    #[test]
    fn landing_on_main_offers_an_update_once() {
        let s = Setup::new();
        assert_eq!(s.check(), None, "up to date");
        s.land("second", "exit 0");
        let commit = s.land("third", "exit 0");
        let want = Status::Available { commit, count: 2, titles: vec!["third".into(), "second".into()] };
        assert_eq!(s.check(), Some(want.clone()));
        assert_eq!(s.check(), None, "nothing new to report");
        assert_eq!(s.updater.status(), want);
    }

    #[test]
    fn a_failed_check_keeps_the_status() {
        let s = Setup::new();
        std::fs::rename(s.dir.path().join("up"), s.dir.path().join("gone")).unwrap();
        assert!(s.updater.check(&Tools::current()).is_err());
        assert_eq!(s.updater.status(), Status::Current);
    }

    #[test]
    fn installing_runs_the_latest_commits_build_and_reports_its_steps() {
        let s = Setup::new();
        s.land("second", "exit 1");
        s.check();
        // Lands after the offer: the update takes it too. An edit in the checkout doesn't block it.
        let latest = s.land("third", "echo '==> Building the app'; echo noise; echo new > \"$1/v\"");
        std::fs::write(s.dir.path().join("source/scripts/build-app.sh"), "exit 3").unwrap();
        let seen = RefCell::new(vec![]);
        s.updater.install(&Tools::current(), |st| seen.borrow_mut().push(st)).unwrap();
        assert_eq!(s.installed(), "new");
        assert_eq!(seen.borrow().last(), Some(&Status::Updating { commit: latest, step: "Building the app".into() }));
        assert_eq!(std::fs::read_to_string(s.dir.path().join("update.log")).unwrap(), "==> Building the app\nnoise\n");
    }

    #[test]
    fn a_failed_build_leaves_the_app_and_says_why_until_main_moves() {
        let s = Setup::new();
        let bad = s.land("bad", "echo '==> Building the app'; echo 'error: no such type' >&2; exit 1");
        s.check();
        assert!(s.updater.install(&Tools::current(), |_| {}).is_err());
        assert_eq!(s.installed(), "old");
        let Status::Failed { commit, message, .. } = s.updater.status() else { panic!("{:?}", s.updater.status()) };
        assert_eq!(commit, bad);
        assert!(message.ends_with("error: no such type"), "{message}");
        assert_eq!(s.check(), None, "the failure stays");
        s.land("fix", "echo new > \"$1/v\"");
        assert!(matches!(s.check(), Some(Status::Available { count: 2, .. })));
        s.updater.install(&Tools::current(), |_| {}).unwrap();
        assert_eq!(s.installed(), "new");
    }

    #[test]
    fn only_one_update_runs_and_only_when_there_is_one() {
        let s = Setup::new();
        assert!(s.updater.install(&Tools::current(), |_| {}).is_err(), "up to date");
        s.land("second", "exit 0");
        s.check();
        let second = RefCell::new(None);
        s.updater
            .install(&Tools::current(), |_| {
                second.borrow_mut().get_or_insert_with(|| s.updater.install(&Tools::current(), |_| {}));
            })
            .unwrap();
        assert!(second.into_inner().unwrap().unwrap_err().contains("under way"));
    }

    #[test]
    fn a_build_without_its_origin_never_updates() {
        let u = Updater::new(None);
        u.watch(Tools::current, |_| panic!("no checks"));
        assert_eq!(u.status(), Status::Off);
        assert!(u.install(&Tools::current(), |_| {}).is_err());
    }

    #[test]
    fn the_bundle_is_the_app_around_the_binary() {
        assert_eq!(bundle_of(Path::new("/A/Docket.app/Contents/MacOS/docket")), Some("/A/Docket.app".into()));
        assert_eq!(bundle_of(Path::new("/repo/src-tauri/target/debug/docket")), None);
    }

    /// Run `scripts/swap-app.sh` on two fake apps, after `before`. Returns whether it succeeded.
    fn swap(dir: &Path, before: &str) -> bool {
        sh(dir, "mkdir New.app Docket.app; echo new > New.app/v; echo old > Docket.app/v");
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../scripts/swap-app.sh");
        let run = format!("{before}\nbash '{}' New.app Docket.app", script.display());
        Command::new("bash").args(["-c", &run]).current_dir(dir).output().unwrap().status.success()
    }

    /// What's in `dir`, with leftovers of a swap (hidden names) included.
    fn left(dir: &Path) -> String {
        sh(dir, "cat Docket.app/v; ls -A | grep '^\\.' || true")
    }

    #[test]
    fn swapping_replaces_the_app_and_leaves_nothing_behind() {
        let t = tempfile::tempdir().unwrap();
        assert!(swap(t.path(), ""));
        assert_eq!(left(t.path()), "new");
    }

    #[test]
    fn a_failed_swap_puts_the_old_app_back() {
        let t = tempfile::tempdir().unwrap();
        // `mv` that refuses to move the new app in.
        let before = "mv() { case $1 in *.new) return 1;; esac; command mv \"$@\"; }; export -f mv";
        assert!(!swap(t.path(), before));
        assert_eq!(left(t.path()), "old");
    }

    #[test]
    fn an_app_lost_to_a_cut_off_swap_comes_back_before_the_next() {
        let t = tempfile::tempdir().unwrap();
        assert!(!swap(t.path(), "mv Docket.app .Docket.app.old; rm -r New.app"), "nothing to install");
        assert_eq!(left(t.path()), "old");
    }
}
