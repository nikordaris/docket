//! Per-item Claude Code `settings.json`: hooks that add context and the saved highlight, and
//! permission rules that make anything that posts or pushes ask first.
use crate::store::{Store, write_atomic};
use crate::tools::Tools;
use serde_json::json;
use std::io;
use std::path::{Path, PathBuf};

const SELECTION_HOOK: &str = include_str!("../hooks/selection_hook.py");
const SESSION_START: &str = include_str!("../hooks/session_start.py");

pub const ASK: &[&str] = &[
    "Bash(git push:*)",
    "Bash(gh pr comment:*)",
    "Bash(gh pr review:*)",
    "Bash(gh pr merge:*)",
    "Bash(gh api:*)",
];

/// Single-quote for a POSIX shell.
pub fn sh_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Write the hook scripts to `<root>/bin/`, refreshed every time so they match this build.
pub fn install_scripts(store: &Store) -> io::Result<PathBuf> {
    let bin = store.root.join("bin");
    write_atomic(&bin.join("selection_hook.py"), SELECTION_HOOK.as_bytes())?;
    write_atomic(&bin.join("session_start.py"), SESSION_START.as_bytes())?;
    Ok(bin)
}

pub fn hook_command(tools: &Tools, script: &Path, item: &Path) -> String {
    let py = tools.which("python3").unwrap_or_else(|| "python3".into());
    format!(
        "{} {} {}",
        sh_quote(&py.to_string_lossy()),
        sh_quote(&script.to_string_lossy()),
        sh_quote(&item.to_string_lossy())
    )
}

pub fn settings_json(tools: &Tools, bin: &Path, item: &Path) -> serde_json::Value {
    let hook = |script: &str| {
        json!([{ "hooks": [{ "type": "command", "command": hook_command(tools, &bin.join(script), item) }] }])
    };
    json!({
        "hooks": {
            "SessionStart": hook("session_start.py"),
            "UserPromptSubmit": hook("selection_hook.py"),
        },
        "permissions": {
            "defaultMode": "acceptEdits",
            "ask": ASK,
        }
    })
}

/// Write `items/<slug>/settings.json` and return its path.
pub fn write_settings(store: &Store, tools: &Tools, slug: &str) -> io::Result<PathBuf> {
    let bin = install_scripts(store)?;
    let item = store.item_dir(slug);
    std::fs::create_dir_all(item.join("notes"))?;
    let path = item.join("settings.json");
    let v = settings_json(tools, &bin, &item);
    write_atomic(&path, &serde_json::to_vec_pretty(&v).unwrap())?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn run_hook(cmd: &str) -> String {
        let out = Command::new("/bin/sh").args(["-c", cmd]).output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stdout).unwrap()
    }

    #[test]
    fn selection_hook_runs_once() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path().join("dk"));
        store.init().unwrap();
        let tools = Tools::current();
        let settings = write_settings(&store, &tools, "s-abc").unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let cmd = v["hooks"]["UserPromptSubmit"][0]["hooks"][0]["command"].as_str().unwrap().to_string();

        std::fs::write(
            store.item_dir("s-abc").join("selection.json"),
            r#"{"doc":"doc.md","heading":"src/a.rs","text":"+let x = retry();"}"#,
        )
        .unwrap();
        let first = run_hook(&cmd);
        assert!(first.contains("+let x = retry();"), "{first}");
        assert!(first.contains("src/a.rs"));
        assert!(!store.item_dir("s-abc").join("selection.json").exists());
        assert_eq!(run_hook(&cmd), "");
    }

    #[test]
    fn settings_ask_before_posting() {
        let v = settings_json(&Tools::current(), Path::new("/b"), Path::new("/i"));
        assert_eq!(v["permissions"]["defaultMode"], "acceptEdits");
        let ask: Vec<&str> = v["permissions"]["ask"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(ask.contains(&"Bash(gh pr comment:*)"));
        assert!(ask.contains(&"Bash(git push:*)"));
    }

    #[test]
    fn session_start_names_the_doc() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        let tools = Tools::current();
        let settings = write_settings(&store, &tools, "s-abc").unwrap();
        std::fs::write(
            store.item_dir("s-abc").join("item.json"),
            r#"{"title":"Fix retry loop","source":"github-prs","id":"o/n#1","tags":{"repo":"o/n"},"userTags":{"jira":"X-1"}}"#,
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(settings).unwrap()).unwrap();
        let out = run_hook(v["hooks"]["SessionStart"][0]["hooks"][0]["command"].as_str().unwrap());
        assert!(out.contains("Fix retry loop"));
        assert!(out.contains("jira=X-1"));
        assert!(out.contains("doc.md"));
        assert!(out.contains("notes"));
    }
}
