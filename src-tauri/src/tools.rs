//! External programs (`git`, `gh`, `herdr`, `python3`) resolved on one PATH.
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone)]
pub struct Tools {
    pub path: String,
}

impl Tools {
    /// The login-shell PATH with the user's tool settings applied; what the app uses.
    pub fn login() -> Self {
        Tools { path: crate::shellenv::path() }
    }

    /// This process's PATH; for tests.
    pub fn current() -> Self {
        Tools { path: std::env::var("PATH").unwrap_or_default() }
    }

    pub fn which(&self, prog: &str) -> Option<PathBuf> {
        self.path.split(':').filter(|d| !d.is_empty()).map(|d| PathBuf::from(d).join(prog)).find(|p| p.is_file())
    }

    pub fn cmd(&self, prog: &str) -> Command {
        let mut c = Command::new(self.which(prog).unwrap_or_else(|| prog.into()));
        c.env("PATH", &self.path);
        c
    }
}
