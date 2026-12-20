//! Agents: what a session is for and what it may do, declared per docket.
//!
//! An agent is `dockets/<d>/agents/<name>.md`: YAML frontmatter with its permissions, then its
//! prompt. Docket ships `plan` (researches and plans, changes no code) and `build` (works on the item
//! end to end), in `src-tauri/defaults/agents/`, and writes them into each docket for the user to
//! edit. Each item's session runs `build` (`flow::AGENT`). The user can add more. When a default
//! changes, the old text goes in `defaults/agents/previous/`, so dockets that never edited it get the
//! new one.
//! Which agents an item's worker may start, and which need the user's approval, is `worker.md`
//! (see `worker.rs`).
//!
//! # Format
//!
//! ```yaml
//! description: what it's for
//! tools: { allow: [WebSearch], ask: [WebFetch], deny: [] }  # Claude Code permission rules
//! filesystem: read             # read | write: the item's workspace folders (worktrees)
//! network: [github.com]        # hosts its shell commands may reach; nothing else
//! secrets: [GH_TOKEN]          # of the env vars Docket hides (HIDDEN_ENV), the ones it may see
//! outputs: [push, pull-request, comment, merge, publish]
//! ```
//!
//! A missing key is the least access: read-only, no network, no secrets, no outputs. An unknown
//! key is an error, so a typo can't quietly change what an agent may do. A file with no
//! frontmatter is a prompt with no extra access. The body is sent as the session's opening prompt
//! (`<!-- comments -->` aside); an empty body means Docket's default for `plan` and `build`.
//!
//! # Outputs
//!
//! Each output is a fixed set of commands ([`Output::rules`]). Listed, they ask first; not
//! listed, they're denied. None is ever allowed outright: merging and publishing are always their
//! own explicit action, even for an agent that lists them, and `tools.allow` rules that would cover
//! an output's commands are dropped. `gh api` can do any of them, so it always asks.
//!
//! # What an agent can't change
//!
//! `hooks.rs` builds a session's Claude settings from its agent plus a baseline no agent turns off:
//! the sandbox (required, no unsandboxed retries), `~/.ssh` and `~/.aws`, and the files Docket
//! owns, including the docket's `agents/` and `worker.md`, so a session can't widen its own agent.
//! Claude Code applies deny before ask before allow, so the baseline wins over the agent's rules.
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::PathBuf;

pub const PLAN: &str = "plan";
pub const BUILD: &str = "build";
/// `agents/` in a docket's folder.
pub const AGENTS: &str = "agents";
/// The defaults, as each docket starts with them.
pub const DEFAULTS: &[(&str, &str)] =
    &[(PLAN, include_str!("../defaults/agents/plan.md")), (BUILD, include_str!("../defaults/agents/build.md"))];
/// Earlier versions of the defaults, word for word. A docket's agent file that still equals one
/// was never edited, so it becomes the current default.
const PREVIOUS: &[(&str, &str)] = &[
    (PLAN, include_str!("../defaults/agents/previous/plan-1.md")),
    (BUILD, include_str!("../defaults/agents/previous/build-1.md")),
];
/// Where dockets kept their opening prompts before agents. Moved into `agents/` on start.
const OLD_PROMPTS: &str = "prompts";

/// Env vars kept from every session's shell commands unless its agent lists them in `secrets`.
pub const HIDDEN_ENV: &[&str] = &["GITHUB_TOKEN", "GH_TOKEN"];
/// Always asks, whatever the agent: it can do what any output does.
pub const ALWAYS_ASK: &[&str] = &["Bash(gh api:*)"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Output {
    Push,
    PullRequest,
    Comment,
    Merge,
    Publish,
}

impl Output {
    pub const ALL: [Output; 5] = [Output::Push, Output::PullRequest, Output::Comment, Output::Merge, Output::Publish];

    /// The commands that produce this output, as Claude Code permission rules.
    pub fn rules(self) -> &'static [&'static str] {
        match self {
            Output::Push => &["Bash(git push:*)"],
            Output::PullRequest => &["Bash(gh pr create:*)", "Bash(gh stack submit:*)", "Bash(gh stack push:*)"],
            Output::Comment => &["Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh issue comment:*)"],
            Output::Merge => &["Bash(gh pr merge:*)", "Bash(gh stack merge:*)"],
            Output::Publish => &[
                "Bash(npm publish:*)",
                "Bash(pnpm publish:*)",
                "Bash(yarn publish:*)",
                "Bash(yarn npm publish:*)",
                "Bash(cargo publish:*)",
                "Bash(gh release create:*)",
            ],
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Filesystem {
    /// The workspace folders are read-only; only the item's own folder is writable.
    #[default]
    Read,
    /// The workspace folders, their shared `.git` and the package caches are writable.
    Write,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ToolRules {
    #[serde(default)]
    pub allow: Vec<String>,
    #[serde(default)]
    pub ask: Vec<String>,
    #[serde(default)]
    pub deny: Vec<String>,
}

/// An agent's frontmatter.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Permissions {
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tools: ToolRules,
    #[serde(default)]
    pub filesystem: Filesystem,
    #[serde(default)]
    pub network: Vec<String>,
    #[serde(default)]
    pub secrets: Vec<String>,
    #[serde(default)]
    pub outputs: Vec<Output>,
}

/// The Claude permission rules an agent's outputs and tools come to. `allow` has no output's
/// commands in it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Rules {
    pub allow: Vec<String>,
    pub ask: Vec<String>,
    pub deny: Vec<String>,
}

impl Permissions {
    pub fn rules(&self) -> Rules {
        let (mut ask, mut deny) = (Vec::new(), Vec::new());
        for o in Output::ALL {
            let to = if self.outputs.contains(&o) { &mut ask } else { &mut deny };
            to.extend(o.rules().iter().map(|r| r.to_string()));
        }
        ask.extend(ALWAYS_ASK.iter().map(|r| r.to_string()));
        let allow = self.tools.allow.iter().filter(|r| !covers_output(r)).cloned().collect();
        ask.extend(self.tools.ask.iter().cloned());
        deny.extend(self.tools.deny.iter().cloned());
        Rules { allow, ask, deny }
    }

    /// The env vars its shell commands don't get.
    pub fn hidden_env(&self) -> Vec<&'static str> {
        HIDDEN_ENV.iter().copied().filter(|v| !self.secrets.iter().any(|s| s == v)).collect()
    }
}

/// The rules for a session that produces no outputs: the docket and Settings sessions. They manage
/// Docket, so pushing, merging and publishing are denied, and `gh api` asks.
pub fn no_outputs() -> Rules {
    Permissions::default().rules()
}

/// Whether allow rule `r` would cover any output's command: a bare `Bash`, `Bash(*)`, or a
/// `Bash(...)` rule whose prefix starts one of them, such as `Bash(gh pr:*)` or `Bash(gh pr merge 1)`.
fn covers_output(r: &str) -> bool {
    let r = r.trim();
    if r == "Bash" {
        return true;
    }
    let Some(inner) = r.strip_prefix("Bash(").and_then(|s| s.strip_suffix(')')) else { return false };
    let prefix = inner.trim_end_matches('*').trim_end_matches(':').trim();
    Output::ALL.iter().flat_map(|o| o.rules()).any(|out| {
        let cmd = out.trim_start_matches("Bash(").trim_end_matches(":*)");
        cmd.starts_with(prefix) || prefix.starts_with(cmd)
    })
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Agent {
    pub name: String,
    pub permissions: Permissions,
    /// The body, as written (comments and all).
    pub prompt: String,
}

impl Agent {
    /// The opening prompt to send: the body without comments, or the default's for a built-in
    /// agent whose body is empty.
    pub fn opening_prompt(&self) -> String {
        let own = crate::flow::strip_comments(&self.prompt).trim().to_string();
        if !own.is_empty() {
            return own;
        }
        builtin(&self.name).map(|d| crate::flow::strip_comments(&d.prompt).trim().to_string()).unwrap_or_default()
    }
}

/// `text` split into its frontmatter (without the `---` lines) and body. No frontmatter: `None`.
pub fn split_frontmatter(text: &str) -> (Option<&str>, &str) {
    let Some(rest) = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n")) else { return (None, text) };
    let mut at = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return (Some(&rest[..at]), &rest[at + line.len()..]);
        }
        at += line.len();
    }
    (None, text)
}

/// Parse an agent file.
pub fn parse(name: &str, text: &str) -> Result<Agent, String> {
    let (front, body) = split_frontmatter(text);
    let permissions = match front {
        Some(f) if !f.trim().is_empty() => serde_yaml_ng::from_str(f).map_err(|e| format!("agent `{name}`: {e}"))?,
        _ => Permissions::default(),
    };
    Ok(Agent { name: name.into(), permissions, prompt: body.trim_start_matches('\n').to_string() })
}

/// A default agent.
pub fn builtin(name: &str) -> Option<Agent> {
    DEFAULTS.iter().find(|(n, _)| *n == name).map(|(n, t)| parse(n, t).expect("default agents parse"))
}

pub fn dir(store: &Store, docket: &str) -> PathBuf {
    store.docket_dir(docket).join(AGENTS)
}

pub fn path(store: &Store, docket: &str, name: &str) -> PathBuf {
    dir(store, docket).join(format!("{name}.md"))
}

/// Agent `name` of `docket`. A missing file is the default of that name, if there is one; an item
/// outside any docket gets the defaults.
pub fn load(store: &Store, docket: Option<&str>, name: &str) -> Result<Agent, String> {
    let missing = || builtin(name).ok_or_else(|| format!("no agent `{name}`"));
    let Some(d) = docket else { return missing() };
    let p = path(store, d, name);
    match std::fs::read_to_string(&p) {
        Ok(t) => parse(name, &t).map_err(|e| format!("{}: {e}", p.display())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => missing(),
        Err(e) => Err(format!("{}: {e}", p.display())),
    }
}

/// Write the default agents into `docket`'s `agents/`, leaving any the user changed. A file that is
/// still an earlier default, unedited, becomes the current one ([`PREVIOUS`]). An opening prompt
/// left in the old `prompts/` that the user changed becomes its agent's body under the default
/// frontmatter; then `prompts/` goes.
pub fn ensure_defaults(store: &Store, docket: &str) -> io::Result<()> {
    let dir = dir(store, docket);
    std::fs::create_dir_all(&dir)?;
    let old_dir = store.docket_dir(docket).join(OLD_PROMPTS);
    for (name, text) in DEFAULTS {
        let p = dir.join(format!("{name}.md"));
        let old = old_dir.join(format!("{name}.md"));
        if std::fs::read_to_string(&p).is_ok_and(|t| PREVIOUS.iter().any(|(n, was)| n == name && *was == t)) {
            write_atomic(&p, text.as_bytes())?;
        }
        if !p.exists() {
            let default = builtin(name).unwrap();
            let defaults: Vec<String> = std::iter::once(default.prompt.clone())
                .chain(PREVIOUS.iter().filter(|(n, _)| n == name).filter_map(|(n, t)| parse(n, t).ok()).map(|a| a.prompt))
                .map(|p| crate::flow::strip_comments(&p).trim().to_string())
                .collect();
            let kept = std::fs::read_to_string(&old).ok().filter(|t| {
                let t = crate::flow::strip_comments(t);
                !t.trim().is_empty() && !defaults.iter().any(|d| d == t.trim())
            });
            let out = match kept {
                Some(body) => format!("---\n{}---\n{body}", split_frontmatter(text).0.unwrap_or_default()),
                None => text.to_string(),
            };
            write_atomic(&p, out.as_bytes())?;
        }
        if old.exists() {
            std::fs::remove_file(&old)?;
        }
    }
    let _ = std::fs::remove_dir(&old_dir); // only if empty: anything else there is the user's
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_defaults_plan_and_build_and_the_item_session_runs_build() {
        let plan = builtin(PLAN).unwrap().permissions;
        assert_eq!(plan.filesystem, Filesystem::Read);
        assert_eq!(plan.tools.allow, vec!["WebSearch"]);
        assert_eq!(plan.tools.ask, vec!["WebFetch"]);
        assert!(plan.outputs.is_empty());
        assert!(plan.network.contains(&"github.com".into()) && plan.network.contains(&"registry.npmjs.org".into()));
        let build = builtin(BUILD).unwrap().permissions;
        assert_eq!(build.filesystem, Filesystem::Write);
        assert_eq!((build.tools.allow.clone(), build.tools.ask.clone()), (vec!["WebSearch".to_string()], vec!["WebFetch".to_string()]));
        assert_eq!(build.outputs, vec![Output::Push, Output::PullRequest, Output::Comment]);
        assert_eq!(build.network, plan.network);
        assert!(builtin(PLAN).unwrap().opening_prompt().contains("Change no code."));
        assert!(builtin(BUILD).unwrap().opening_prompt().starts_with("The user started work on this item."));
    }

    #[test]
    fn a_missing_key_is_the_least_access_and_an_unknown_one_is_an_error() {
        let a = parse("r", "---\ndescription: reads\n---\nRead it.\n").unwrap();
        assert_eq!(a.permissions, Permissions { description: "reads".into(), ..Default::default() });
        assert_eq!(a.permissions.filesystem, Filesystem::Read);
        assert_eq!(a.prompt, "Read it.\n");
        let e = parse("r", "---\nnetwork: [x.com]\noutput: [merge]\n---\n").unwrap_err();
        assert!(e.contains("output"), "{e}");
        assert!(parse("r", "---\nfilesystem: everything\n---\n").is_err());
        assert!(parse("r", "---\noutputs: [deploy]\n---\n").is_err());
        assert!(parse("r", "---\ntools: { allow: [], bypass: true }\n---\n").is_err());
        // No frontmatter: just a prompt.
        let a = parse("r", "Just do it.\n").unwrap();
        assert_eq!((a.permissions, a.prompt.as_str()), (Permissions::default(), "Just do it.\n"));
    }

    #[test]
    fn outputs_ask_when_listed_and_are_denied_otherwise() {
        let p = Permissions { outputs: vec![Output::Push], ..Default::default() };
        let r = p.rules();
        assert!(r.ask.contains(&"Bash(git push:*)".into()));
        for o in [Output::PullRequest, Output::Comment, Output::Merge, Output::Publish] {
            for rule in o.rules() {
                assert!(r.deny.contains(&rule.to_string()), "{rule}: {r:?}");
            }
        }
        assert!(r.ask.contains(&"Bash(gh api:*)".into()), "gh api always asks");
        assert!(r.allow.is_empty());
    }

    #[test]
    fn merging_and_publishing_are_never_allowed_outright() {
        let p = Permissions {
            outputs: vec![Output::Merge, Output::Publish],
            tools: ToolRules {
                allow: ["Bash(gh pr merge:*)", "Bash(gh pr:*)", "Bash", "Bash(*)", "Bash(npm publish)", "Bash(npm test:*)", "WebSearch"]
                    .map(String::from)
                    .to_vec(),
                ..Default::default()
            },
            ..Default::default()
        };
        let r = p.rules();
        assert_eq!(r.allow, vec!["Bash(npm test:*)", "WebSearch"]);
        for rule in Output::Merge.rules().iter().chain(Output::Publish.rules()) {
            assert!(r.ask.contains(&rule.to_string()) && !r.deny.contains(&rule.to_string()), "{rule}");
        }
    }

    #[test]
    fn secrets_unhide_only_what_they_name() {
        let p = Permissions { secrets: vec!["GH_TOKEN".into()], ..Default::default() };
        assert_eq!(p.hidden_env(), vec!["GITHUB_TOKEN"]);
        assert_eq!(Permissions::default().hidden_env(), HIDDEN_ENV.to_vec());
    }

    #[test]
    fn dockets_get_the_defaults_and_keep_a_changed_prompt() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let old = store.docket_dir("web").join(OLD_PROMPTS);
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("plan.md"), "<!-- mine -->\nPlan it my way.").unwrap();
        std::fs::write(old.join("build.md"), "<!-- an old note -->\n\nThe user pressed Implement. The plan is locked; build it, picking up where its Existing work section says. Keep the Artifact as an account of what was built and why, with a \"Changed from the plan\" section, updating it as you make decisions. Decide by default and record why there; ask only about real product or design preferences, as a question thread on the Artifact, and keep building what doesn't depend on the answer.\n").unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert!(!old.exists(), "prompts/ is gone");
        let plan = load(&store, Some("web"), PLAN).unwrap();
        assert_eq!(plan.permissions, builtin(PLAN).unwrap().permissions);
        assert_eq!(plan.opening_prompt(), "Plan it my way.");
        // An unchanged prompt becomes the default file, comments and all.
        assert_eq!(std::fs::read_to_string(path(&store, "web", BUILD)).unwrap(), DEFAULTS[1].1);

        // An earlier default nobody edited becomes today's; an edited one is kept.
        std::fs::write(path(&store, "web", BUILD), PREVIOUS[1].1).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(path(&store, "web", BUILD)).unwrap(), DEFAULTS[1].1);
        std::fs::write(path(&store, "web", BUILD), format!("{}\nMine.", PREVIOUS[1].1)).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert!(std::fs::read_to_string(path(&store, "web", BUILD)).unwrap().ends_with("Mine."));

        // Starting again keeps the user's files.
        std::fs::write(path(&store, "web", BUILD), "---\nfilesystem: read\n---\nLook only.").unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(load(&store, Some("web"), BUILD).unwrap().permissions.filesystem, Filesystem::Read);
    }

    #[test]
    fn loading_falls_back_to_the_defaults_only_for_their_names() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        assert_eq!(load(&store, None, PLAN).unwrap(), builtin(PLAN).unwrap());
        assert_eq!(load(&store, Some("web"), BUILD).unwrap(), builtin(BUILD).unwrap());
        assert!(load(&store, Some("web"), "deploy").unwrap_err().contains("no agent `deploy`"));
        std::fs::create_dir_all(dir(&store, "web")).unwrap();
        std::fs::write(path(&store, "web", "deploy"), "---\noutputs: [ship]\n---\n").unwrap();
        let e = load(&store, Some("web"), "deploy").unwrap_err();
        assert!(e.contains("deploy.md"), "names the file: {e}");
        // An emptied body sends the default's prompt.
        std::fs::write(path(&store, "web", PLAN), "---\nfilesystem: read\n---\n<!-- nothing -->\n").unwrap();
        assert!(load(&store, Some("web"), PLAN).unwrap().opening_prompt().contains("Change no code."));
    }
}
