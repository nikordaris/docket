//! Names people type for workspaces and sources, and the ids Docket makes from them.
//!
//! A record keeps both. `title` is what the user typed ("Web app"): Docket shows it, and it can be
//! changed at any time. `name` is the id made from it once (`web-app`): the folder's name and what
//! other records, items and tools refer to, so it never changes. A record without a `title` (its id is
//! what the user typed, or it's older than titles) shows its `name`.
//!
//! Dockets, agents and plugins have only an id, which the user types.

pub const MAX_TITLE: usize = 80;
const MAX_ID: usize = 32;

/// A typed name, tidied: outer spaces go and inner runs become one space.
pub fn clean(typed: &str) -> Result<String, String> {
    let t = typed.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() {
        return Err("give it a name".into());
    }
    if t.chars().count() > MAX_TITLE || t.chars().any(char::is_control) {
        return Err(format!("a name is one line of up to {MAX_TITLE} characters"));
    }
    Ok(t)
}

/// Whether two names would look the same to a person.
pub fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// The `title` to record next to `id`: none when it would only repeat it.
pub fn title_for(title: &str, id: &str) -> Option<String> {
    (title != id).then(|| title.to_string())
}

/// An id for `title` that isn't `taken`: `Web app` is `web-app`, then `web-app-2`. A title that gives
/// no valid id (it starts with a digit, or has no ASCII letters) gets `kind` in front. The result always
/// passes `plugin::valid_id`.
pub fn id_for(title: &str, kind: &str, taken: impl Fn(&str) -> bool) -> String {
    let words = |s: &str| s.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join("-").to_ascii_lowercase();
    let mut base = words(title);
    if !base.starts_with(|c: char| c.is_ascii_lowercase()) {
        base = words(&format!("{kind} {base}"));
    }
    let cut = |len: usize| base[..base.len().min(len)].trim_end_matches('-');
    let first = cut(MAX_ID).to_string();
    if !taken(&first) {
        return first;
    }
    (2u32..)
        .map(|n| {
            let end = format!("-{n}");
            format!("{}{end}", cut(MAX_ID - end.len()))
        })
        .find(|id| !taken(id))
        .expect("some number is free")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plugin::valid_id;

    #[test]
    fn ids_come_from_whatever_the_user_types() {
        let long = "A very long name that goes on well past the limit".to_string();
        for (title, want) in [
            ("web-app", "web-app"),
            ("Web App", "web-app"),
            ("Nick's PRs & issues (work)", "nick-s-prs-issues-work"),
            ("acme/web_app", "acme-web-app"),
            ("2026 site", "workspace-2026-site"),
            ("ウェブ", "workspace"),
            ("🚀", "workspace"),
            (long.as_str(), "a-very-long-name-that-goes-on-we"),
        ] {
            let id = id_for(title, "workspace", |_| false);
            assert_eq!(id, want, "{title}");
            assert!(valid_id(&id), "{id}");
        }
    }

    #[test]
    fn a_taken_id_gets_a_number_and_stays_valid() {
        let taken = ["web-app", "web-app-2"];
        assert_eq!(id_for("Web: app", "workspace", |id| taken.contains(&id)), "web-app-3");
        let long = "a".repeat(40);
        let id = id_for(&long, "source", |id| id.len() == 32 && !id.ends_with("-2"));
        assert!(id.ends_with("a-2") && valid_id(&id), "{id}");
    }

    #[test]
    fn typed_names_are_tidied_and_checked() {
        assert_eq!(clean("  Web   app ").unwrap(), "Web app");
        assert!(clean("  ").is_err());
        assert!(clean(&"é".repeat(MAX_TITLE)).is_ok());
        assert!(clean(&"x".repeat(MAX_TITLE + 1)).is_err());
        assert!(clean("a\u{7}b").is_err());
        assert_eq!((title_for("site", "site"), title_for("Site", "site")), (None, Some("Site".into())));
    }
}
