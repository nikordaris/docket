//! Source plugins: the manifest, its settings fields, and checking the settings a user enters when
//! making a docket from one. `source.rs` runs them.
//!
//! Two kinds:
//! - **Bundled** ([`BUNDLED`], now only `github`): part of the app. [`install_bundled`] writes them to
//!   `.internal/plugins/` on every start, so they update with Docket and edits there don't last. They're on
//!   unless the user turns them off, and can't be removed. Their ids are taken: to change one, the user
//!   copies it into `source-plugins/` under another id.
//! - **The user's own**, in `source-plugins/<id>/`: off until the user reviews and enables them, and off again
//!   when any file changes.
//!
//! Decision: bundled plugins used to be copied into `source-plugins/` once, when missing, so an existing
//! install never got a newer version. Older copies found there are moved to `.internal/old-plugins/`.
use crate::store::{DocketRecord, Store};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FieldType {
    #[default]
    Text,
    /// Pick from `options`; with `multiple`, the value is the chosen values joined by commas.
    Choices,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Choice {
    pub value: String,
    pub label: String,
}

fn yes() -> bool {
    true
}

/// One setting the user fills in when making a docket from the plugin.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigField {
    pub key: String,
    pub label: String,
    #[serde(default, rename = "type")]
    pub kind: FieldType,
    #[serde(default)]
    pub placeholder: String,
    /// A line under the field that says how to fill it in.
    #[serde(default)]
    pub help: String,
    /// Text fields: ready-made values, offered in a select with "Custom", which shows the field itself.
    #[serde(default)]
    pub presets: Vec<Choice>,
    /// With `presets`: what the field holds when the user switches to "Custom".
    #[serde(default)]
    pub custom_default: Option<String>,
    #[serde(default)]
    pub options: Vec<Choice>,
    #[serde(default)]
    pub multiple: bool,
    #[serde(default)]
    pub default: Option<String>,
    #[serde(default = "yes")]
    pub required: bool,
}

/// `<id>/plugin.json`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub api_version: u32,
    pub id: String,
    pub name: String,
    pub exec: String,
    #[serde(default)]
    pub env: Vec<String>,
    #[serde(default)]
    pub config: Vec<ConfigField>,
    #[serde(default)]
    pub interval_seconds: Option<u64>,
}

/// Ids and names: `^[a-z][a-z0-9-]{0,31}$`.
pub fn valid_id(id: &str) -> bool {
    let b = id.as_bytes();
    !b.is_empty()
        && b.len() <= 32
        && b[0].is_ascii_lowercase()
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

pub fn load_manifest(dir: &Path) -> Result<Manifest, String> {
    let bytes = std::fs::read(dir.join("plugin.json")).map_err(|e| format!("{}: {e}", dir.join("plugin.json").display()))?;
    let m: Manifest = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    let folder = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if m.api_version != 1 {
        return Err(format!("unsupported apiVersion {}", m.api_version));
    }
    if !valid_id(&m.id) {
        return Err(format!("invalid id `{}`", m.id));
    }
    if m.id != folder {
        return Err(format!("id `{}` does not match folder `{folder}`", m.id));
    }
    if m.exec.contains("..") || Path::new(&m.exec).is_absolute() {
        return Err("exec must be inside the plugin folder".into());
    }
    for f in &m.config {
        if f.kind == FieldType::Choices && f.options.is_empty() {
            return Err(format!("setting `{}` has no options", f.key));
        }
        if f.kind == FieldType::Choices && !f.presets.is_empty() {
            return Err(format!("setting `{}`: presets are for text fields", f.key));
        }
        if f.custom_default.is_some() && f.presets.is_empty() {
            return Err(format!("setting `{}`: customDefault needs presets", f.key));
        }
    }
    Ok(m)
}

/// The settings to store: trimmed, defaults filled in for keys not given (a key given empty stays
/// empty, so a setting with a default can be cleared), required ones present, choices valid, and keys
/// the manifest doesn't name dropped.
pub fn normalize_config(m: &Manifest, given: &BTreeMap<String, String>) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    for f in &m.config {
        let mut v = match given.get(&f.key) {
            Some(v) => v.trim().to_string(),
            None => f.default.clone().unwrap_or_default(),
        };
        if f.kind == FieldType::Choices && !v.is_empty() {
            let picked: Vec<&str> = v.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
            if !f.multiple && picked.len() > 1 {
                return Err(format!("pick one option for `{}`", f.label));
            }
            if let Some(bad) = picked.iter().find(|p| !f.options.iter().any(|o| o.value == **p)) {
                return Err(format!("`{bad}` is not an option for `{}`", f.label));
            }
            v = picked.join(",");
        }
        if v.is_empty() && f.required {
            return Err(format!("missing setting `{}`", f.label));
        }
        out.insert(f.key.clone(), v);
    }
    Ok(out)
}

// ---- The plugins there are ------------------------------------------------

/// The plugins that come with Docket: id and files, built into the app.
pub const BUNDLED: &[(&str, &[(&str, &str)])] = &[(
    "github",
    &[
        ("plugin.json", include_str!("../../source-plugins/github/plugin.json")),
        ("plugin.py", include_str!("../../source-plugins/github/plugin.py")),
        ("test_plugin.py", include_str!("../../source-plugins/github/test_plugin.py")),
    ],
)];

/// Whether plugin `id` comes with Docket.
pub fn bundled(id: &str) -> bool {
    BUNDLED.iter().any(|(b, _)| *b == id)
}

/// Write the bundled plugins to `.internal/plugins/` as this build has them, and the plugin contract to
/// `source-plugins/README.md`. A bundled plugin's old copy in `source-plugins/` (from older versions) moves
/// to `.internal/old-plugins/<id>-<unix time>/`. Safe to run while plugins run: files are replaced
/// whole.
pub fn install_bundled(store: &Store) -> std::io::Result<()> {
    use crate::store::write_atomic;
    write_atomic(&store.source_plugins_dir().join("README.md"), include_str!("../../source-plugins/README.md").as_bytes())?;
    for (id, files) in BUNDLED {
        let old = store.source_plugins_dir().join(id);
        if old.is_dir() {
            let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
            let to = store.internal_dir().join("old-plugins").join(format!("{id}-{secs}"));
            std::fs::create_dir_all(to.parent().unwrap())?;
            std::fs::rename(&old, &to)?;
        }
        let dir = store.source_plugin_dir(id);
        for (name, body) in *files {
            let p = dir.join(name);
            if std::fs::read(&p).ok().as_deref() != Some(body.as_bytes()) {
                write_atomic(&p, body.as_bytes())?;
            }
            #[cfg(unix)]
            if name.ends_with(".py") {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755))?;
            }
        }
    }
    Ok(())
}

/// The dockets plugin `id` fills, in words.
pub fn used_by(store: &Store, id: &str) -> std::io::Result<Vec<String>> {
    let mine = store.list_dockets()?.into_iter().filter(|d| d.plugin == id);
    // Two workspaces can have dockets called the same.
    let of = |d: &DocketRecord| store.read_workspace(&d.workspace).ok().flatten().map_or_else(|| d.workspace.clone(), |w| w.label().to_string());
    Ok(mine.map(|d| format!("docket {}/{}", of(&d), d.label())).collect())
}

/// Make a plugin that does nothing yet, for the user to write. It's off until they enable it.
pub fn create(store: &Store, id: &str) -> Result<(), String> {
    if !valid_id(id) {
        return Err(format!("invalid name `{id}` (lowercase letters, digits and dashes, up to 32)"));
    }
    if bundled(id) {
        return Err(format!("`{id}` comes with Docket: pick another name"));
    }
    let dir = store.source_plugin_dir(id);
    if dir.exists() {
        return Err(format!("plugin `{id}` already exists"));
    }
    let manifest = format!(
        "{{\n  \"apiVersion\": 1,\n  \"id\": \"{id}\",\n  \"name\": \"{id}\",\n  \"exec\": \"./plugin.py\",\n  \"intervalSeconds\": 300,\n  \"env\": [],\n  \"config\": []\n}}\n"
    );
    let e = |e: std::io::Error| e.to_string();
    std::fs::create_dir_all(&dir).map_err(e)?;
    let exec = dir.join("plugin.py");
    std::fs::write(&exec, include_str!("../defaults/plugins/source.py")).map_err(e)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&exec, std::fs::Permissions::from_mode(0o755)).map_err(e)?;
    }
    std::fs::write(dir.join("plugin.json"), manifest).map_err(e)
}

/// Delete a plugin's folder. Refused for one that comes with Docket, and while a docket uses it.
pub fn remove(store: &Store, id: &str) -> Result<(), String> {
    if bundled(id) {
        return Err(format!("`{id}` comes with Docket: disable it instead"));
    }
    let dir = store.source_plugin_dir(id);
    if !valid_id(id) || !dir.is_dir() {
        return Err(format!("no plugin `{id}`"));
    }
    let used = used_by(store, id).map_err(|e| e.to_string())?;
    if !used.is_empty() {
        return Err(format!("plugin `{id}` is in use by {}", used.join(", ")));
    }
    store.disable(id).map_err(|e| e.to_string())?;
    std::fs::remove_dir_all(dir).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_plugin_is_off_works_as_it_is_and_goes_when_nothing_uses_it() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        create(&store, "mine").unwrap();
        assert!(!store.is_enabled("mine").unwrap());
        assert!(create(&store, "mine").unwrap_err().contains("already exists"));
        assert!(create(&store, "../x").is_err());
        crate::source::load_manifest(&store.source_plugin_dir("mine")).unwrap();
        store.enable("mine").unwrap();
        crate::docket::tests::plain(&store, "web");
        let mut d = store.read_docket("web").unwrap().unwrap();
        (d.plugin, d.title) = ("mine".into(), Some("Tickets".into()));
        store.write_docket(&d).unwrap();

        assert!(remove(&store, "mine").unwrap_err().contains("in use by docket code/Tickets"));
        crate::docket::delete(&store, &crate::tools::Tools::current(), "web").unwrap();
        remove(&store, "mine").unwrap();
        assert!(!store.source_plugin_dir("mine").exists());
        assert!(remove(&store, "github").unwrap_err().contains("comes with Docket"));
        assert!(remove(&store, "nope").is_err());
    }

    fn manifest() -> Manifest {
        serde_json::from_str(
            r#"{"apiVersion":1,"id":"p","name":"P","exec":"./p","config":[
                {"key":"repo","label":"Repository"},
                {"key":"note","label":"Note","required":false},
                {"key":"events","label":"Events","type":"choices","multiple":true,"default":"a","required":false,
                 "options":[{"value":"a","label":"A"},{"value":"b","label":"B"}]}]}"#,
        )
        .unwrap()
    }

    #[test]
    fn bundled_plugins_come_from_the_app_and_are_on_until_turned_off() {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        // An older Docket's copy, edited by the user.
        let old = store.source_plugins_dir().join("github");
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("plugin.json"), "mine").unwrap();

        install_bundled(&store).unwrap();
        let dir = store.source_plugin_dir("github");
        assert_eq!(dir, store.internal_dir().join("plugins/github"));
        assert!(!old.exists(), "the old copy moves out of the user's plugins");
        let moved: Vec<_> = std::fs::read_dir(store.internal_dir().join("old-plugins")).unwrap().flatten().collect();
        assert_eq!(std::fs::read_to_string(moved[0].path().join("plugin.json")).unwrap(), "mine");
        crate::source::load_manifest(&dir).unwrap();
        assert!(store.source_plugins_dir().join("README.md").exists());
        assert!(store.is_enabled("github").unwrap(), "on without a review");

        // Edits don't last: the next start puts this build's files back, and it stays on.
        std::fs::write(dir.join("plugin.py"), "edited").unwrap();
        install_bundled(&store).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("plugin.py")).unwrap(), include_str!("../../source-plugins/github/plugin.py"));
        assert!(store.is_enabled("github").unwrap());

        store.disable("github").unwrap();
        assert!(!store.is_enabled("github").unwrap());
        install_bundled(&store).unwrap();
        assert!(!store.is_enabled("github").unwrap(), "turning it off lasts");
        store.enable("github").unwrap();
        assert!(store.is_enabled("github").unwrap());

        assert!(create(&store, "github").unwrap_err().contains("comes with Docket"));
    }

    #[test]
    fn presets_are_for_text_fields() {
        let t = tempfile::tempdir().unwrap();
        let dir = t.path().join("p");
        std::fs::create_dir_all(&dir).unwrap();
        let write = |field: &str| {
            std::fs::write(dir.join("plugin.json"), format!(r#"{{"apiVersion":1,"id":"p","name":"P","exec":"./p","config":[{field}]}}"#)).unwrap()
        };
        write(r#"{"key":"q","label":"Query","presets":[{"value":"is:pr","label":"PRs"}]}"#);
        assert_eq!(load_manifest(&dir).unwrap().config[0].presets[0].value, "is:pr");
        write(r#"{"key":"q","label":"Q","type":"choices","options":[{"value":"a","label":"A"}],"presets":[{"value":"a","label":"A"}]}"#);
        assert!(load_manifest(&dir).unwrap_err().contains("presets are for text fields"));
        write(r#"{"key":"q","label":"Query","customDefault":"is:pr"}"#);
        assert!(load_manifest(&dir).unwrap_err().contains("customDefault needs presets"));
        write(r#"{"key":"q","label":"Query","customDefault":"a OR b","presets":[{"value":"is:pr","label":"PRs"}]}"#);
        assert_eq!(load_manifest(&dir).unwrap().config[0].custom_default.as_deref(), Some("a OR b"));
    }

    #[test]
    fn config_is_checked_and_filled_in() {
        let m = manifest();
        let c = |pairs: &[(&str, &str)]| pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        let got = normalize_config(&m, &c(&[("repo", " o/n "), ("events", "b, a"), ("junk", "x")])).unwrap();
        assert_eq!(got, c(&[("repo", "o/n"), ("note", ""), ("events", "b,a")]));
        assert_eq!(normalize_config(&m, &c(&[("repo", "o/n")])).unwrap()["events"], "a");
        // Given empty, a setting with a default stays cleared; a required one is still refused.
        assert_eq!(normalize_config(&m, &c(&[("repo", "o/n"), ("events", " ")])).unwrap()["events"], "");
        assert!(normalize_config(&m, &c(&[("repo", " ")])).unwrap_err().contains("Repository"));
        assert!(normalize_config(&m, &c(&[])).unwrap_err().contains("Repository"));
        assert!(normalize_config(&m, &c(&[("repo", "o/n"), ("events", "a,zzz")])).unwrap_err().contains("zzz"));
    }
}
