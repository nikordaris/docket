//! One sync pass of a source: list, render what changed, check what went missing.
use crate::source::{self, CheckState, Limits, SourceError, SourceItem};
use crate::store::{ItemRecord, ItemState, Store, write_atomic};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Default, Clone, Serialize, PartialEq)]
pub struct SyncReport {
    pub added: usize,
    pub updated: usize,
    pub closed: usize,
    /// Per-item failures (render or check). The item is left as it was.
    pub errors: Vec<String>,
}

pub fn sync(store: &Store, source_id: &str) -> Result<SyncReport, SourceError> {
    sync_with(store, source_id, Limits::default())
}

pub fn sync_with(store: &Store, source_id: &str, limits: Limits) -> Result<SyncReport, SourceError> {
    let dir = store.source_dir(source_id);
    source::load_manifest(&dir)?;
    if !store.is_enabled(source_id)? {
        return Err(SourceError::Disabled(source_id.into()));
    }
    // A failed or malformed list returns before anything is written.
    let listed = source::parse_list(&source::run_source_with(&dir, "list", None, limits)?)?;

    let mut report = SyncReport::default();
    let mut seen = HashSet::new();
    for item in &listed {
        let slug = source::item_slug(source_id, &item.id);
        seen.insert(slug.clone());
        let existing = store.read_item(&slug)?;
        let needs_render = match &existing {
            None => true,
            Some(e) => e.updated_at != item.updated_at || e.state != ItemState::Open,
        };
        if !needs_render {
            continue;
        }
        let input = serde_json::to_vec(item).expect("serializable");
        let doc = match source::run_source_with(&dir, "render", Some(&input), limits) {
            Ok(d) => d,
            Err(e) => {
                report.errors.push(format!("{}: {e}", item.id));
                continue;
            }
        };
        // Merge against the record as it is now, not as it was before the render.
        store.update_item(&slug, |now| {
            let rec = merge(now.as_ref(), source_id, &slug, item);
            write_atomic(&store.item_dir(&slug).join("doc.md"), doc.as_bytes()).ok()?;
            Some(rec)
        })?;
        if existing.is_some() {
            report.updated += 1;
        } else {
            report.added += 1;
        }
    }

    for rec in store.list_items()? {
        if rec.source != source_id || rec.state != ItemState::Open || seen.contains(&rec.slug) {
            continue;
        }
        let input = serde_json::to_vec(&as_source_item(&rec)).expect("serializable");
        let state = source::run_source_with(&dir, "check", Some(&input), limits).and_then(|o| source::parse_check(&o));
        match state {
            Ok(CheckState::Open) => {}
            Ok(CheckState::Closed) => {
                let closed = store.update_item(&rec.slug, |now| {
                    let mut r = now?;
                    if r.state != ItemState::Open {
                        return None;
                    }
                    r.state = if r.session.is_some() { ItemState::ClosedAtSource } else { ItemState::Done };
                    Some(r)
                })?;
                if closed.is_some() {
                    report.closed += 1;
                }
            }
            Err(e) => report.errors.push(format!("{}: {e}", rec.id)),
        }
    }
    Ok(report)
}

fn merge(existing: Option<&ItemRecord>, source_id: &str, slug: &str, item: &SourceItem) -> ItemRecord {
    ItemRecord {
        slug: slug.into(),
        source: source_id.into(),
        id: item.id.clone(),
        title: item.title.clone(),
        updated_at: item.updated_at.clone(),
        tags: item.tags.clone(),
        user_tags: existing.map(|e| e.user_tags.clone()).unwrap_or_default(),
        payload: item.payload.clone(),
        state: ItemState::Open,
        session: existing.and_then(|e| e.session.clone()),
    }
}

pub fn as_source_item(rec: &ItemRecord) -> SourceItem {
    SourceItem {
        id: rec.id.clone(),
        title: rec.title.clone(),
        updated_at: rec.updated_at.clone(),
        tags: rec.tags.clone(),
        payload: rec.payload.clone(),
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;
    use std::time::Duration;

    /// A fake source whose behavior is driven by files in `<root>/ctl/` (outside its folder,
    /// so changing behavior does not change the folder hash).
    pub fn fake_source(store: &Store, id: &str) {
        store.init().unwrap();
        let dir = store.source_dir(id);
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(store.root.join("ctl")).unwrap();
        fs::write(
            dir.join("source.json"),
            format!(r#"{{"apiVersion":1,"id":"{id}","name":"Fake","exec":"./run.sh","intervalSeconds":60,"env":[]}}"#),
        )
        .unwrap();
        let script = r##"#!/bin/sh
CTL=../../ctl
case "$1" in
  list)
    [ -f $CTL/list.sleep ] && sleep 5
    cat $CTL/list.out
    exit $(cat $CTL/list.exit 2>/dev/null || echo 0) ;;
  render)
    # Simulate the user editing tags while a render is in flight.
    [ -f $CTL/render.edits_tags ] && python3 -c 'import glob,json
for f in glob.glob("../../items/*/item.json"):
    d=json.load(open(f)); d["userTags"]["race"]="kept"; json.dump(d,open(f,"w"))'
    echo "# rendered"; cat ;;
  check) cat > /dev/null; cat $CTL/check.out ;;
esac
"##;
        let p = dir.join("run.sh");
        fs::write(&p, script).unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
        store.enable_source(id).unwrap();
    }

    pub fn ctl(store: &Store, name: &str, body: &str) {
        fs::write(store.root.join("ctl").join(name), body).unwrap();
    }

    fn list_json(items: &[(&str, &str)]) -> String {
        let v: Vec<_> = items
            .iter()
            .map(|(id, at)| serde_json::json!({"id": id, "title": format!("T {id}"), "updatedAt": at, "tags": {"k": "v"}, "payload": {}}))
            .collect();
        serde_json::json!({ "items": v }).to_string()
    }

    fn snapshot(dir: &Path) -> Vec<(String, Vec<u8>)> {
        let mut out = Vec::new();
        for e in walk(dir) {
            out.push((e.strip_prefix(dir).unwrap().display().to_string(), fs::read(&e).unwrap()));
        }
        out.sort();
        out
    }
    fn walk(dir: &Path) -> Vec<std::path::PathBuf> {
        let mut v = Vec::new();
        if let Ok(rd) = fs::read_dir(dir) {
            for e in rd.flatten() {
                if e.file_type().unwrap().is_dir() {
                    v.extend(walk(&e.path()));
                } else {
                    v.push(e.path());
                }
            }
        }
        v
    }

    fn quick() -> Limits {
        Limits { timeout: Duration::from_secs(3), max_output: 5 * 1024 * 1024 }
    }

    fn setup() -> (tempfile::TempDir, Store) {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        fake_source(&s, "fake");
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01"), ("b", "2026-01-02")]));
        ctl(&s, "check.out", r#"{"state":"open"}"#);
        (t, s)
    }

    #[test]
    fn failed_list_changes_nothing() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        let items = s.root.join("items");
        let before = snapshot(&items);
        assert_eq!(before.len(), 4);

        ctl(&s, "list.out", &list_json(&[("c", "2026-02-01")]));
        ctl(&s, "list.exit", "1");
        assert!(matches!(sync_with(&s, "fake", quick()), Err(SourceError::Exit { .. })));
        assert_eq!(snapshot(&items), before);

        fs::remove_file(s.root.join("ctl/list.exit")).unwrap();
        ctl(&s, "list.out", "{not json");
        assert!(matches!(sync_with(&s, "fake", quick()), Err(SourceError::BadOutput { .. })));
        assert_eq!(snapshot(&items), before);

        ctl(&s, "list.out", &list_json(&[("c", "2026-02-01")]));
        ctl(&s, "list.sleep", "");
        assert!(matches!(sync_with(&s, "fake", quick()), Err(SourceError::Timeout(_))));
        assert_eq!(snapshot(&items), before);
    }

    #[test]
    fn missing_item_is_checked() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        let r = sync_with(&s, "fake", quick()).unwrap();
        assert_eq!(r.closed, 0);
        let b = s.read_item(&source::item_slug("fake", "b")).unwrap().unwrap();
        assert_eq!(b.state, ItemState::Open);
    }

    #[test]
    fn closed_with_session() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        let slug = source::item_slug("fake", "b");
        let mut b = s.read_item(&slug).unwrap().unwrap();
        b.session = Some("dk-x".into());
        s.write_item(&b).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        ctl(&s, "check.out", r#"{"state":"closed"}"#);
        sync_with(&s, "fake", quick()).unwrap();
        assert_eq!(s.read_item(&slug).unwrap().unwrap().state, ItemState::ClosedAtSource);
    }

    #[test]
    fn closed_without_session() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        ctl(&s, "check.out", r#"{"state":"closed"}"#);
        let r = sync_with(&s, "fake", quick()).unwrap();
        assert_eq!(r.closed, 1);
        let b = s.read_item(&source::item_slug("fake", "b")).unwrap().unwrap();
        assert_eq!(b.state, ItemState::Done);
    }

    #[test]
    fn user_tags_survive_sync() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        let slug = source::item_slug("fake", "a");
        let mut a = s.read_item(&slug).unwrap().unwrap();
        a.user_tags.insert("k".into(), "mine".into());
        a.user_tags.insert("jira".into(), "ABC-1".into());
        s.write_item(&a).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-03-01"), ("b", "2026-01-02")]));
        let r = sync_with(&s, "fake", quick()).unwrap();
        assert_eq!(r.updated, 1);
        let a = s.read_item(&slug).unwrap().unwrap();
        assert_eq!(a.updated_at, "2026-03-01");
        assert_eq!(a.user_tags.get("jira").unwrap(), "ABC-1");
        assert_eq!(a.effective_tags().get("k").unwrap(), "mine");
    }

    #[test]
    fn user_tags_written_during_render_survive() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        ctl(&s, "render.edits_tags", "");
        ctl(&s, "list.out", &list_json(&[("a", "2026-04-01"), ("b", "2026-01-02")]));
        sync_with(&s, "fake", quick()).unwrap();
        let a = s.read_item(&source::item_slug("fake", "a")).unwrap().unwrap();
        assert_eq!(a.user_tags.get("race").map(String::as_str), Some("kept"));
    }

    #[test]
    fn changed_source_is_disabled() {
        let (_t, s) = setup();
        sync_with(&s, "fake", quick()).unwrap();
        fs::write(s.source_dir("fake").join("notes.txt"), "edited").unwrap();
        assert!(matches!(sync_with(&s, "fake", quick()), Err(SourceError::Disabled(_))));
        s.enable_source("fake").unwrap();
        assert!(sync_with(&s, "fake", quick()).is_ok());
    }

    #[test]
    fn slug_is_stable() {
        assert_eq!(source::item_slug("github-prs", "o/n#1"), source::item_slug("github-prs", "o/n#1"));
        assert_eq!(source::item_slug("x", "y").len(), "x-".len() + 12);
    }
}
