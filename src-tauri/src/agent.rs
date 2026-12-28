//! Agents: what a session is for and what it may do, declared per docket in Claude's own formats.
//!
//! An agent is a folder, `dockets/<d>/agents/<name>/`: `AGENTS.md`, a Claude Code subagent file,
//! and an optional `settings.json` in Claude's `settings.json` format. Docket ships `plan`
//! (researches and plans, changes no code) and `build` (works on the item end to end), in
//! `src-tauri/defaults/agents/`, and writes them into each docket for the user to edit. An item's
//! worker starts them as worker tasks (`session::start_task`). The user can add more. When a default changes, the old
//! text (its `AGENTS.md`, or `<name>-settings-<n>.json`) goes in `defaults/agents/previous/`, so dockets that never
//! edited it get the new one.
//! Which agents an item's worker may start, and which need the user's approval, is `worker.md`
//! (see `worker.rs`).
//!
//! # Format
//!
//! ```yaml
//! ---
//! name: review                    # optional; must be the folder's name
//! description: what it's for
//! tools: Read, Grep, Bash         # optional: only these tools (a list works too)
//! disallowedTools: Edit, Write    # optional: never these
//! model: sonnet                   # optional
//! ---
//! Its instructions, sent as its system prompt.
//! ```
//!
//! Docket passes the file to Claude as it is (`--agents` and `--agent`, [`Agent::cli_args`]). An
//! unknown key is an error, so a typo can't quietly change what an agent does. A file with no
//! frontmatter is instructions with Claude's defaults; an empty body means Docket's default for
//! `plan` and `build`. `<!-- comments -->` aren't sent.
//!
//! `settings.json` holds everything else, as Claude settings: `permissions` rules,
//! `sandbox.network.allowedDomains` (the only hosts its shell commands reach),
//! `sandbox.credentials.envVars`, `hooks`, `env`. With no file, the agent gets no network and
//! Claude's default rules. Read-only GitHub access is `"allow": ["Bash(gh api:*)"]` with
//! `api.github.com` reachable: Docket's hook still asks before any `gh api` call that writes.
//! `permissions.defaultMode` is the agent's [`Mode`]: `"dontAsk"` refuses whatever would stop to
//! ask the user, and the agent tries another way; anything else is Claude's default, which asks.
//! `gh` (like other Go tools) also needs `"sandbox": {"enableWeakerNetworkIsolation": true}`, or
//! it can't verify TLS inside the sandbox (`x509: OSStatus -26276`). A session reads only the item's
//! folders (see `hooks.rs`), so a toolchain in the home folder goes in
//! `sandbox.filesystem.allowRead` (the defaults list rustup, nvm, volta, bun, pyenv, `~/.local/bin`
//! and `~/go/bin`; not `~/.cargo` itself, which holds a crates.io token).
//!
//! # Workspace access
//!
//! An agent whose tools leave out both `Edit` and `Write` ([`Agent::writes_workspace`]) can't
//! change the item's worktrees: Docket denies those edits and makes them read-only in the sandbox.
//!
//! # What an agent can't change
//!
//! `hooks.rs` merges a session's settings from the agent's plus a baseline no agent turns off: the
//! sandbox (required, no unsandboxed retries, strict network list), `~/.ssh` and `~/.aws`,
//! `GITHUB_TOKEN` and `GH_TOKEN` hidden unless the agent's `credentials.envVars` lists them, the
//! files Docket owns (including the docket's `agents/` and `worker.md`, so a session can't widen its
//! own agent), and these outputs ([`Output::rules`]): merging and publishing always ask, even for an
//! agent that allows them, and pushing, opening PRs and commenting ask unless the agent's rules name
//! them. Claude Code applies deny before ask before allow, so the baseline wins.
//!
//! # Decisions
//!
//! - Claude's formats, not Docket's own frontmatter: an agent is something the user can copy
//!   between Docket and Claude Code, and Docket applies it to the session rather than translating
//!   it. Dockets from before (`filesystem`, `network`, `secrets`, `outputs` in the frontmatter) are
//!   converted on start ([`ensure_defaults`]).
//! - A folder per agent rather than `<name>.md` beside `<name>.settings.json`: an agent's files stay
//!   together, and it has room for more of them. Flat `agents/<name>.md` files from before move into
//!   their folder on start.
use crate::store::{write_atomic, Store};
use serde::{Deserialize, Deserializer};
use serde_json::{json, Value};
use std::io;
use std::path::PathBuf;

pub const PLAN: &str = "plan";
pub const BUILD: &str = "build";
/// `agents/` in a docket's folder.
pub const AGENTS: &str = "agents";
/// The defaults, as each docket starts with them: name, `AGENTS.md`, `settings.json`.
pub const DEFAULTS: &[(&str, &str, &str)] = &[
    (PLAN, include_str!("../defaults/agents/plan/AGENTS.md"), include_str!("../defaults/agents/plan/settings.json")),
    (BUILD, include_str!("../defaults/agents/build/AGENTS.md"), include_str!("../defaults/agents/build/settings.json")),
];
/// Earlier versions of the defaults, word for word: the flat `agents/<name>.md` they were, then
/// `agents/<name>/AGENTS.md`. A docket's agent file that still equals one was never edited, so it
/// becomes the current default.
const PREVIOUS: &[(&str, &str)] = &[
    (PLAN, include_str!("../defaults/agents/previous/plan-1.md")),
    (BUILD, include_str!("../defaults/agents/previous/build-1.md")),
    (PLAN, include_str!("../defaults/agents/previous/plan-2.md")),
    (BUILD, include_str!("../defaults/agents/previous/build-2.md")),
    (PLAN, include_str!("../defaults/agents/previous/plan-3.md")),
];
/// Earlier versions of the defaults' `settings.json`, word for word. A docket's that still equals
/// one was never edited, so it becomes the current default.
const PREVIOUS_SETTINGS: &[(&str, &str)] = &[
    (PLAN, include_str!("../defaults/agents/previous/plan-settings-1.json")),
    (PLAN, include_str!("../defaults/agents/previous/plan-settings-2.json")),
];
/// Where dockets kept their opening prompts before agents. Moved into `agents/` on start.
const OLD_PROMPTS: &str = "prompts";
/// An agent's files in its folder.
pub const FILE: &str = "AGENTS.md";
pub const SETTINGS: &str = "settings.json";

/// Env vars kept from every session's shell commands unless its agent lists them in
/// `sandbox.credentials.envVars`.
pub const HIDDEN_ENV: &[&str] = &["GITHUB_TOKEN", "GH_TOKEN"];
/// Tools that change files. An agent with none of them can't write its workspace.
const WRITE_TOOLS: &[&str] = &["Edit", "Write"];

/// What a session can send out of the item. Docket's baseline, not part of the agent format.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Output {
    Push,
    PullRequest,
    Comment,
    Merge,
    Publish,
}

impl Output {
    pub const ALL: [Output; 5] = [Output::Push, Output::PullRequest, Output::Comment, Output::Merge, Output::Publish];
    /// Always asks, whatever the agent's rules say.
    pub const EXPLICIT: [Output; 2] = [Output::Merge, Output::Publish];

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

/// Claude permission rules.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Rules {
    pub allow: Vec<String>,
    pub ask: Vec<String>,
    pub deny: Vec<String>,
}

/// What an agent's session does with a call that would stop to ask the user. Only these two:
/// `acceptEdits`, `auto` and `bypassPermissions` would let an agent widen what Docket allows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    /// Claude's `default`: it asks, and the session waits for the user.
    Ask,
    /// Claude's `dontAsk`: it's refused, Claude is told so, and the agent works another way. Rules
    /// that always ask (merging, publishing, `gh api` writes) are refused too.
    DontAsk,
}

impl Mode {
    /// Claude's `permissions.defaultMode` for it.
    pub fn claude(self) -> &'static str {
        match self {
            Mode::Ask => "default",
            Mode::DontAsk => "dontAsk",
        }
    }
}

/// The rules for a session that produces no outputs and runs no agent: the orchestrator and
/// Settings sessions. They manage Docket, so every output is denied, and `gh api`, which can do any
/// of them, asks.
pub fn no_outputs() -> Rules {
    let deny = Output::ALL.iter().flat_map(|o| o.rules()).map(|r| r.to_string()).collect();
    Rules { allow: vec![], ask: vec!["Bash(gh api:*)".into()], deny }
}

/// Whether allow rule `r` would cover a command of `outputs`: a bare `Bash`, `Bash(*)`, or a
/// `Bash(...)` rule whose prefix starts one of them, such as `Bash(gh pr:*)` or `Bash(gh pr merge 1)`.
pub fn covers(r: &str, outputs: &[Output]) -> bool {
    let r = r.trim();
    if r == "Bash" {
        return true;
    }
    let Some(inner) = r.strip_prefix("Bash(").and_then(|s| s.strip_suffix(')')) else { return false };
    let prefix = inner.trim_end_matches('*').trim_end_matches(':').trim();
    outputs.iter().flat_map(|o| o.rules()).any(|out| {
        let cmd = out.trim_start_matches("Bash(").trim_end_matches(":*)");
        cmd.starts_with(prefix) || prefix.starts_with(cmd)
    })
}

/// A tool list as Claude Code writes it: `Read, Grep` or a YAML list.
fn tool_list<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Vec<String>>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum L {
        S(String),
        V(Vec<String>),
    }
    Ok(Option::<L>::deserialize(d)?.map(|l| match l {
        L::S(s) => s.split(',').map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect(),
        L::V(v) => v,
    }))
}

/// An agent's frontmatter: Claude Code's subagent keys.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
struct Front {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    description: String,
    #[serde(default, deserialize_with = "tool_list")]
    tools: Option<Vec<String>>,
    #[serde(default, rename = "disallowedTools", deserialize_with = "tool_list")]
    disallowed_tools: Option<Vec<String>>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    color: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Agent {
    pub name: String,
    pub description: String,
    /// Only these tools; `None`: Claude's default set.
    pub tools: Option<Vec<String>>,
    pub disallowed_tools: Vec<String>,
    pub model: Option<String>,
    /// The body, as written (comments and all).
    pub prompt: String,
    /// Its `settings.json`, a JSON object; `{}` when there is none.
    pub settings: Value,
}

impl Agent {
    /// Its instructions as sent: the body without comments, or the default's for a built-in agent
    /// whose body is empty.
    pub fn instructions(&self) -> String {
        let own = crate::flow::strip_comments(&self.prompt).trim().to_string();
        if !own.is_empty() {
            return own;
        }
        builtin(&self.name).map(|d| crate::flow::strip_comments(&d.prompt).trim().to_string()).unwrap_or_default()
    }

    /// How its session treats a call that would ask the user: `permissions.defaultMode`.
    pub fn mode(&self) -> Mode {
        match self.settings["permissions"]["defaultMode"].as_str() {
            Some("dontAsk") => Mode::DontAsk,
            _ => Mode::Ask,
        }
    }

    /// Whether it may change the item's workspace: it has `Edit` or `Write`.
    pub fn writes_workspace(&self) -> bool {
        let has = |t: &&str| self.tools.as_ref().is_none_or(|ts| ts.iter().any(|x| x == t));
        let barred = |t: &&str| self.disallowed_tools.iter().any(|x| x == t);
        WRITE_TOOLS.iter().any(|t| has(t) && !barred(t))
    }

    /// The `claude` arguments that run a session as this agent: Claude's own `--agents` definition
    /// and `--agent`.
    pub fn cli_args(&self) -> Vec<String> {
        let mut def = json!({ "description": self.description, "prompt": self.instructions() });
        if let Some(t) = &self.tools {
            def["tools"] = json!(t);
        }
        if !self.disallowed_tools.is_empty() {
            def["disallowedTools"] = json!(self.disallowed_tools);
        }
        if let Some(m) = &self.model {
            def["model"] = json!(m);
        }
        vec!["--agents".into(), json!({ &self.name: def }).to_string(), "--agent".into(), self.name.clone()]
    }

    /// Its settings' permission rules.
    pub fn rules(&self) -> Rules {
        let list = |k: &str| -> Vec<String> {
            self.settings["permissions"][k].as_array().into_iter().flatten().filter_map(|v| v.as_str().map(String::from)).collect()
        };
        Rules { allow: list("allow"), ask: list("ask"), deny: list("deny") }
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

/// Parse an agent: its `AGENTS.md` and, if it has one, its `settings.json`.
pub fn parse(name: &str, text: &str, settings: Option<&str>) -> Result<Agent, String> {
    let (front, body) = split_frontmatter(text);
    let f: Front = match front {
        Some(f) if !f.trim().is_empty() => serde_yaml_ng::from_str(f).map_err(|e| format!("agent `{name}`: {e}"))?,
        _ => Front::default(),
    };
    if f.name.as_ref().is_some_and(|n| n != name) {
        return Err(format!("agent `{name}`: its `name` must be `{name}`, its folder's name"));
    }
    let settings = match settings {
        Some(s) => match serde_json::from_str::<Value>(s) {
            Ok(v) if v.is_object() => v,
            Ok(_) => return Err(format!("agent `{name}`: its settings must be a JSON object")),
            Err(e) => return Err(format!("agent `{name}` settings: {e}")),
        },
        None => json!({}),
    };
    let _ = f.color;
    Ok(Agent {
        name: name.into(),
        description: f.description,
        tools: f.tools,
        disallowed_tools: f.disallowed_tools.unwrap_or_default(),
        model: f.model,
        prompt: body.trim_start_matches('\n').to_string(),
        settings,
    })
}

/// A default agent.
pub fn builtin(name: &str) -> Option<Agent> {
    DEFAULTS.iter().find(|(n, ..)| *n == name).map(|(n, t, s)| parse(n, t, Some(s)).expect("default agents parse"))
}

pub fn dir(store: &Store, docket: &str) -> PathBuf {
    store.docket_dir(docket).join(AGENTS)
}

/// `agents/<name>/AGENTS.md`.
pub fn path(store: &Store, docket: &str, name: &str) -> PathBuf {
    dir(store, docket).join(name).join(FILE)
}

/// `agents/<name>/settings.json`.
pub fn settings_path(store: &Store, docket: &str, name: &str) -> PathBuf {
    dir(store, docket).join(name).join(SETTINGS)
}

fn read_opt(p: &std::path::Path) -> Result<Option<String>, String> {
    match std::fs::read_to_string(p) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{}: {e}", p.display())),
    }
}

/// Agent `name` of `docket`. A missing file is the default of that name, if there is one; an item
/// outside any docket gets the defaults.
pub fn load(store: &Store, docket: Option<&str>, name: &str) -> Result<Agent, String> {
    let missing = || builtin(name).ok_or_else(|| format!("no agent `{name}`"));
    let Some(d) = docket else { return missing() };
    let p = path(store, d, name);
    let Some(text) = read_opt(&p)? else { return missing() };
    let settings = read_opt(&settings_path(store, d, name))?;
    parse(name, &text, settings.as_deref()).map_err(|e| format!("{}: {e}", p.display()))
}

/// Every agent of `docket`: the folders in its `agents/` with an `AGENTS.md`, sorted.
pub fn names(store: &Store, docket: &str) -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(dir(store, docket))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().join(FILE).is_file())
        .filter_map(|e| e.file_name().to_str().map(String::from))
        .collect();
    v.sort();
    v
}

// ---- Agents from before Claude's formats ----------------------------------

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct OldRules {
    #[serde(default)]
    allow: Vec<String>,
    #[serde(default)]
    ask: Vec<String>,
    #[serde(default)]
    deny: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct Old {
    #[serde(default)]
    description: String,
    #[serde(default)]
    tools: OldRules,
    #[serde(default)]
    filesystem: Option<String>,
    #[serde(default)]
    network: Vec<String>,
    #[serde(default)]
    secrets: Vec<String>,
    #[serde(default)]
    outputs: Vec<String>,
}

fn old_output(s: &str) -> Option<Output> {
    Some(match s {
        "push" => Output::Push,
        "pull-request" => Output::PullRequest,
        "comment" => Output::Comment,
        "merge" => Output::Merge,
        "publish" => Output::Publish,
        _ => return None,
    })
}

/// An agent file in the format from before, converted: its new `AGENTS.md` and `settings.json`, doing
/// what it did. `None` when it isn't one (no frontmatter, or one in Claude's format).
fn convert_old(name: &str, text: &str) -> Option<(String, String)> {
    let (front, body) = split_frontmatter(text);
    let front = front?;
    let raw: serde_yaml_ng::Value = serde_yaml_ng::from_str(front).ok()?;
    let m = raw.as_mapping()?;
    let old_key = |k: &str| m.contains_key(k);
    let tools_map = m.get("tools").is_some_and(|t| t.is_mapping());
    if !(tools_map || ["filesystem", "network", "secrets", "outputs"].iter().any(|k| old_key(k))) {
        return None;
    }
    let o: Old = serde_yaml_ng::from_value(raw).ok()?;
    let listed: Vec<Output> = o.outputs.iter().filter_map(|s| old_output(s)).collect();
    let mut ask = o.tools.ask.clone();
    let mut deny = o.tools.deny.clone();
    for out in Output::ALL {
        let to = if listed.contains(&out) { &mut ask } else { &mut deny };
        to.extend(out.rules().iter().map(|r| r.to_string()));
    }
    // `gh api` always asked.
    ask.push("Bash(gh api:*)".into());
    let allow: Vec<String> = o.tools.allow.iter().filter(|r| !covers(r, &Output::ALL)).cloned().collect();
    let mut settings = json!({
        "permissions": { "allow": allow, "ask": ask, "deny": deny },
        "sandbox": { "network": { "allowedDomains": o.network } },
    });
    if !o.secrets.is_empty() {
        let env: Vec<Value> = o.secrets.iter().map(|s| json!({ "name": s, "mode": "mask" })).collect();
        settings["sandbox"]["credentials"] = json!({ "envVars": env });
    }
    let mut md = format!("---\nname: {name}\n");
    if !o.description.is_empty() {
        md.push_str(&format!("description: {}\n", serde_json::to_string(&o.description).unwrap()));
    }
    if o.filesystem.as_deref() != Some("write") {
        md.push_str("disallowedTools: Edit, Write, NotebookEdit\n");
    }
    md.push_str("---\n");
    md.push_str(body);
    Some((md, serde_json::to_string_pretty(&settings).unwrap() + "\n"))
}

/// Write each file, making its folder.
fn write_all(files: &[(PathBuf, &str)]) -> io::Result<()> {
    for (p, text) in files {
        if let Some(d) = p.parent() {
            std::fs::create_dir_all(d)?;
        }
        write_atomic(p, text.as_bytes())?;
    }
    Ok(())
}

/// Move the flat `agents/<name>.md` (and `<name>.settings.json`) from before into
/// `agents/<name>/`: an unedited earlier default ([`PREVIOUS`]) is dropped, so the current default
/// takes its place; one in the format from before is converted; anything else moves as it is.
fn move_flat(store: &Store, docket: &str) -> io::Result<()> {
    let dir = dir(store, docket);
    let flat: Vec<(String, PathBuf)> = std::fs::read_dir(&dir)?
        .flatten()
        .filter(|e| e.path().is_file())
        .filter_map(|e| Some((e.file_name().to_str()?.strip_suffix(".md")?.to_string(), e.path())))
        .collect();
    for (name, p) in flat {
        let text = std::fs::read_to_string(&p)?;
        let old_settings = dir.join(format!("{name}.{SETTINGS}"));
        let unedited = PREVIOUS.iter().any(|(n, was)| *n == name && *was == text);
        if !unedited && !path(store, docket, &name).exists() {
            match convert_old(&name, &text) {
                Some((md, settings)) => write_all(&[(path(store, docket, &name), &md), (settings_path(store, docket, &name), &settings)])?,
                None => {
                    write_all(&[(path(store, docket, &name), &text)])?;
                    if let Ok(s) = std::fs::read_to_string(&old_settings) {
                        write_all(&[(settings_path(store, docket, &name), &s)])?;
                    }
                }
            }
        }
        std::fs::remove_file(&p)?;
        let _ = std::fs::remove_file(&old_settings);
    }
    Ok(())
}

/// Write the default agents into `docket`'s `agents/`, leaving any the user changed. Agents from
/// before move into their folders ([`move_flat`]), and an edited one in the format from before is
/// converted to Claude's formats, doing what it did. An opening prompt left in the old `prompts/`
/// that the user changed becomes its agent's body under the default frontmatter; then `prompts/`
/// goes.
pub fn ensure_defaults(store: &Store, docket: &str) -> io::Result<()> {
    let dir = dir(store, docket);
    std::fs::create_dir_all(&dir)?;
    move_flat(store, docket)?;
    let old_dir = store.docket_dir(docket).join(OLD_PROMPTS);
    for (name, text, settings) in DEFAULTS {
        let p = path(store, docket, name);
        let s = settings_path(store, docket, name);
        let old = old_dir.join(format!("{name}.md"));
        if !p.exists() {
            let default = builtin(name).unwrap();
            let defaults: Vec<String> = std::iter::once(default.prompt.clone())
                .chain(PREVIOUS.iter().filter(|(n, _)| n == name).map(|(_, t)| split_frontmatter(t).1.to_string()))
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
            write_all(&[(p.clone(), &out)])?;
            if !s.exists() {
                write_all(&[(s.clone(), settings)])?;
            }
        }
        // An agent and settings the user never edited follow the default when it changes.
        if let Ok(was) = std::fs::read_to_string(&p) {
            if PREVIOUS.iter().any(|(n, t)| n == name && *t == was) {
                write_all(&[(p.clone(), text)])?;
            }
        }
        if let Ok(was) = std::fs::read_to_string(&s) {
            if PREVIOUS_SETTINGS.iter().any(|(n, t)| n == name && *t == was) {
                write_all(&[(s.clone(), settings)])?;
            }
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

    fn store() -> (tempfile::TempDir, Store) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        (t, store)
    }

    #[test]
    fn the_defaults_plan_and_build_and_read_github() {
        let plan = builtin(PLAN).unwrap();
        assert!(!plan.writes_workspace());
        let r = plan.rules();
        assert_eq!(r.allow, vec!["WebSearch", "WebFetch", "Bash(gh api:*)"], "research runs without dialogs");
        assert!(r.deny.contains(&"Bash(git push:*)".into()), "plan pushes nothing");
        let build = builtin(BUILD).unwrap();
        assert!(build.writes_workspace());
        assert!(build.rules().allow.contains(&"Bash(gh api:*)".into()), "both read GitHub without asking");
        assert!(build.rules().ask.contains(&"Bash(gh pr create:*)".into()));
        let net = &build.settings["sandbox"]["network"]["allowedDomains"];
        assert_eq!(net, &plan.settings["sandbox"]["network"]["allowedDomains"]);
        assert!(net.as_array().unwrap().contains(&json!("api.github.com")));
        // gh, a Go program, verifies TLS through macOS's trust service, which the sandbox blocks
        // without this: every gh call fails with `x509: OSStatus -26276`.
        for a in [&plan, &build] {
            assert_eq!(a.settings["sandbox"]["enableWeakerNetworkIsolation"], true, "{}", a.name);
        }
        assert!(plan.instructions().contains("Change no code."));
        assert!(build.instructions().starts_with("You work on this item with the user."));
    }

    #[test]
    fn frontmatter_is_claude_codes_subagent_format() {
        let a = parse("review", "---\nname: review\ndescription: Reviews\ntools: Read, Grep,Bash\nmodel: sonnet\ncolor: blue\n---\nReview it.\n", None).unwrap();
        assert_eq!(a.tools, Some(vec!["Read".into(), "Grep".into(), "Bash".into()]));
        assert_eq!((a.description.as_str(), a.model.as_deref(), a.prompt.as_str()), ("Reviews", Some("sonnet"), "Review it.\n"));
        assert!(!a.writes_workspace(), "no Edit or Write");
        assert_eq!(a.settings, json!({}));
        let a = parse("r", "---\ntools: [Read, Edit]\n---\n", None).unwrap();
        assert!(a.writes_workspace());
        let a = parse("r", "---\ndisallowedTools: Edit, Write\n---\n", None).unwrap();
        assert!(!a.writes_workspace());
        // No frontmatter: instructions with Claude's defaults.
        let a = parse("r", "Just do it.\n", None).unwrap();
        assert!(a.writes_workspace() && a.tools.is_none());

        assert!(parse("r", "---\nfilesystem: write\n---\n", None).unwrap_err().contains("filesystem"), "unknown keys are errors");
        assert!(parse("r", "---\nname: other\n---\n", None).unwrap_err().contains("must be `r`"));
        assert!(parse("r", "x", Some("[1]")).unwrap_err().contains("JSON object"));
        assert!(parse("r", "x", Some("{")).is_err());
    }

    #[test]
    fn a_session_runs_as_the_agent_through_claudes_own_flags() {
        let a = parse("review", "---\ndescription: Reviews\ntools: Read\ndisallowedTools: Bash\nmodel: haiku\n---\n<!-- n -->\nLook.", None).unwrap();
        let args = a.cli_args();
        assert_eq!((args[0].as_str(), args[2].as_str(), args[3].as_str()), ("--agents", "--agent", "review"));
        let def: Value = serde_json::from_str(&args[1]).unwrap();
        assert_eq!(def, json!({ "review": { "description": "Reviews", "prompt": "Look.", "tools": ["Read"], "disallowedTools": ["Bash"], "model": "haiku" } }));
    }

    #[test]
    fn rules_that_cover_an_output_are_found() {
        for r in ["Bash", "Bash(*)", "Bash(gh pr:*)", "Bash(gh pr merge 1)", "Bash(npm publish)"] {
            assert!(covers(r, &Output::EXPLICIT), "{r}");
        }
        for r in ["Bash(npm test:*)", "WebSearch", "Bash(gh api:*)", "Bash(git push:*)"] {
            assert!(!covers(r, &Output::EXPLICIT), "{r}");
        }
        let n = no_outputs();
        assert!(n.deny.contains(&"Bash(git push:*)".into()) && n.ask == vec!["Bash(gh api:*)"]);
    }

    #[test]
    fn dockets_get_the_defaults_and_keep_a_changed_prompt() {
        let (_t, store) = store();
        let old = store.docket_dir("web").join(OLD_PROMPTS);
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("plan.md"), "<!-- mine -->\nPlan it my way.").unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert!(!old.exists(), "prompts/ is gone");
        let plan = load(&store, Some("web"), PLAN).unwrap();
        assert_eq!(plan.rules(), builtin(PLAN).unwrap().rules());
        assert_eq!(plan.instructions(), "Plan it my way.");
        assert_eq!(std::fs::read_to_string(path(&store, "web", BUILD)).unwrap(), DEFAULTS[1].1);
        assert_eq!(std::fs::read_to_string(settings_path(&store, "web", BUILD)).unwrap(), DEFAULTS[1].2);

        // Starting again keeps the user's files.
        std::fs::write(path(&store, "web", BUILD), "---\ndisallowedTools: Edit, Write\n---\nLook only.").unwrap();
        std::fs::write(settings_path(&store, "web", BUILD), "{}").unwrap();
        ensure_defaults(&store, "web").unwrap();
        let b = load(&store, Some("web"), BUILD).unwrap();
        assert!(!b.writes_workspace());
        assert_eq!(b.settings, json!({}));
    }

    #[test]
    fn unedited_settings_follow_the_default_and_edited_ones_stay() {
        let (_t, store) = store();
        ensure_defaults(&store, "web").unwrap();
        let s = settings_path(&store, "web", PLAN);
        std::fs::write(&s, PREVIOUS_SETTINGS[0].1).unwrap();
        assert!(load(&store, Some("web"), PLAN).unwrap().rules().ask.contains(&"WebFetch".into()), "the old default asked");
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(&s).unwrap(), DEFAULTS[0].2);
        assert!(load(&store, Some("web"), PLAN).unwrap().rules().allow.contains(&"WebFetch".into()));
        // One the user changed is theirs, even if it started as an old default.
        let mine = PREVIOUS_SETTINGS[0].1.replace("pypi.org", "example.org");
        std::fs::write(&s, &mine).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(&s).unwrap(), mine);
    }

    #[test]
    fn an_unedited_agent_follows_the_default_and_an_edited_one_stays() {
        let (_t, store) = store();
        ensure_defaults(&store, "web").unwrap();
        let p = path(&store, "web", PLAN);
        let was = PREVIOUS.iter().rev().find(|(n, _)| *n == PLAN).unwrap().1;
        std::fs::write(&p, was).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), DEFAULTS[0].1);
        let prompt = load(&store, Some("web"), PLAN).unwrap().instructions();
        assert!(prompt.contains("Grep") && prompt.contains("Don't `cd`") && prompt.contains("Change no code."), "{prompt}");
        let mine = was.replace("Change no code.", "Change no code. Be brief.");
        std::fs::write(&p, &mine).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), mine);
    }

    /// Write a flat `agents/<name>.md`, as dockets had before agents were folders.
    fn flat(store: &Store, name: &str, text: &str) {
        std::fs::create_dir_all(dir(store, "web")).unwrap();
        std::fs::write(dir(store, "web").join(format!("{name}.md")), text).unwrap();
    }

    #[test]
    fn an_unedited_earlier_default_becomes_todays() {
        let (_t, store) = store();
        for (name, text) in [(PLAN, PREVIOUS[2].1), (BUILD, PREVIOUS[1].1)] {
            flat(&store, name, text);
        }
        ensure_defaults(&store, "web").unwrap();
        for (name, text, settings) in DEFAULTS {
            assert_eq!(std::fs::read_to_string(path(&store, "web", name)).unwrap(), *text);
            assert_eq!(std::fs::read_to_string(settings_path(&store, "web", name)).unwrap(), *settings);
            assert!(!dir(&store, "web").join(format!("{name}.md")).exists(), "the flat file is gone");
        }
        assert_eq!(names(&store, "web"), vec!["build", "plan"]);
    }

    #[test]
    fn a_flat_agent_in_claudes_format_moves_into_its_folder() {
        let (_t, store) = store();
        flat(&store, "review", "---\ndescription: Reviews\n---\nReview it.\n");
        std::fs::write(dir(&store, "web").join("review.settings.json"), r#"{"env":{"A":"1"}}"#).unwrap();
        ensure_defaults(&store, "web").unwrap();
        let r = load(&store, Some("web"), "review").unwrap();
        assert_eq!((r.description.as_str(), r.settings["env"]["A"].as_str()), ("Reviews", Some("1")));
        assert!(!dir(&store, "web").join("review.settings.json").exists());
    }

    #[test]
    fn an_edited_agent_from_before_is_converted_and_does_what_it_did() {
        let (_t, store) = store();
        let mine = "---\ndescription: Deploys\ntools:\n  allow: [WebSearch, \"Bash(gh pr merge:*)\"]\n  ask: [WebFetch]\nfilesystem: read\nnetwork: [github.com]\nsecrets: [GH_TOKEN]\noutputs: [push, merge]\n---\n<!-- n -->\nDeploy it.\n";
        flat(&store, "deploy", mine);
        flat(&store, BUILD, &format!("{}\nMine.", PREVIOUS[3].1));
        ensure_defaults(&store, "web").unwrap();

        let d = load(&store, Some("web"), "deploy").unwrap();
        assert_eq!((d.description.as_str(), d.instructions().as_str()), ("Deploys", "Deploy it."));
        assert!(!d.writes_workspace(), "filesystem: read");
        let r = d.rules();
        assert_eq!(r.allow, vec!["WebSearch"], "an allow covering an output is dropped");
        for want in ["WebFetch", "Bash(git push:*)", "Bash(gh pr merge:*)", "Bash(gh api:*)"] {
            assert!(r.ask.contains(&want.into()), "{want}: {r:?}");
        }
        for want in ["Bash(gh pr create:*)", "Bash(gh pr comment:*)", "Bash(npm publish:*)"] {
            assert!(r.deny.contains(&want.into()), "{want}: {r:?}");
        }
        assert_eq!(d.settings["sandbox"]["network"]["allowedDomains"], json!(["github.com"]));
        assert_eq!(d.settings["sandbox"]["credentials"]["envVars"], json!([{ "name": "GH_TOKEN", "mode": "mask" }]));

        let b = load(&store, Some("web"), BUILD).unwrap();
        assert!(b.writes_workspace(), "filesystem: write");
        assert!(b.instructions().ends_with("Mine."));
        assert!(b.rules().ask.contains(&"Bash(gh pr create:*)".into()));
        // Converted once: starting again changes nothing.
        let before = std::fs::read_to_string(path(&store, "web", "deploy")).unwrap();
        ensure_defaults(&store, "web").unwrap();
        assert_eq!(std::fs::read_to_string(path(&store, "web", "deploy")).unwrap(), before);
    }

    #[test]
    fn loading_falls_back_to_the_defaults_only_for_their_names() {
        let (_t, store) = store();
        assert_eq!(load(&store, None, PLAN).unwrap(), builtin(PLAN).unwrap());
        assert_eq!(load(&store, Some("web"), BUILD).unwrap(), builtin(BUILD).unwrap());
        assert!(load(&store, Some("web"), "deploy").unwrap_err().contains("no agent `deploy`"));
        std::fs::create_dir_all(dir(&store, "web").join("deploy")).unwrap();
        std::fs::write(path(&store, "web", "deploy"), "---\noutputs: [ship]\n---\n").unwrap();
        let e = load(&store, Some("web"), "deploy").unwrap_err();
        assert!(e.contains("deploy/AGENTS.md"), "names the file: {e}");
        std::fs::write(path(&store, "web", "deploy"), "Deploy.").unwrap();
        std::fs::write(settings_path(&store, "web", "deploy"), "nope").unwrap();
        assert!(load(&store, Some("web"), "deploy").is_err(), "broken settings are an error");
        // An emptied body sends the default's instructions.
        std::fs::create_dir_all(dir(&store, "web").join(PLAN)).unwrap();
        std::fs::write(path(&store, "web", PLAN), "---\ndisallowedTools: Edit\n---\n<!-- nothing -->\n").unwrap();
        assert!(load(&store, Some("web"), PLAN).unwrap().instructions().contains("Change no code."));
        assert_eq!(names(&store, "web"), vec!["deploy", "plan"]);
    }
}
