//! What source plugins and workspace plugins share: the manifest, its settings fields, and
//! checking the settings a user enters when making a source or workspace plugin instance from a plugin.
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

/// One setting the user fills in when making a source or workspace plugin instance from the plugin.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigField {
    pub key: String,
    pub label: String,
    #[serde(default, rename = "type")]
    pub kind: FieldType,
    #[serde(default)]
    pub placeholder: String,
    #[serde(default)]
    pub options: Vec<Choice>,
    #[serde(default)]
    pub multiple: bool,
    #[serde(default)]
    pub default: Option<String>,
    #[serde(default = "yes")]
    pub required: bool,
}

/// `<id>/plugin.json`, for both plugin kinds. `intervalSeconds` is for source plugins only.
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
    }
    Ok(m)
}

/// The settings to store: trimmed, defaults filled in, required ones present, choices valid,
/// and keys the manifest doesn't name dropped.
pub fn normalize_config(m: &Manifest, given: &BTreeMap<String, String>) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    for f in &m.config {
        let mut v = given.get(&f.key).map(|v| v.trim().to_string()).unwrap_or_default();
        if v.is_empty() {
            v = f.default.clone().unwrap_or_default();
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn manifest() -> Manifest {
        serde_json::from_str(
            r#"{"apiVersion":1,"id":"p","name":"P","exec":"./p","config":[
                {"key":"repo","label":"Repository"},
                {"key":"note","label":"Note","required":false},
                {"key":"events","label":"Events","type":"choices","multiple":true,"default":"a",
                 "options":[{"value":"a","label":"A"},{"value":"b","label":"B"}]}]}"#,
        )
        .unwrap()
    }

    #[test]
    fn config_is_checked_and_filled_in() {
        let m = manifest();
        let c = |pairs: &[(&str, &str)]| pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        let got = normalize_config(&m, &c(&[("repo", " o/n "), ("events", "b, a"), ("junk", "x")])).unwrap();
        assert_eq!(got, c(&[("repo", "o/n"), ("note", ""), ("events", "b,a")]));
        assert_eq!(normalize_config(&m, &c(&[("repo", "o/n")])).unwrap()["events"], "a");
        assert!(normalize_config(&m, &c(&[])).unwrap_err().contains("Repository"));
        assert!(normalize_config(&m, &c(&[("repo", "o/n"), ("events", "a,zzz")])).unwrap_err().contains("zzz"));
    }
}
