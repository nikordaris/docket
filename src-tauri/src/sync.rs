//! One sync pass of a source: list, render what changed, check what went missing.
use crate::source::{self, CheckState, Limits, SourceError, SourceItem};
use crate::store::{ItemRecord, SourceState, Status, Store, DocketBinding, write_atomic};
use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Default, Clone, Serialize, PartialEq)]
pub struct SyncReport {
    pub added: usize,
    pub updated: usize,
    /// Items the source reported closed this time. Their Docket status is left alone.
    pub closed: usize,
    /// Per-item failures (render or check). The item is left as it was.
    pub errors: Vec<String>,
}

pub fn sync(store: &Store, ws: &str, source: &str) -> Result<SyncReport, SourceError> {
    sync_with(store, ws, source, Limits::default())
}

/// Sync docket `ws`'s source `source` into that docket. New items are bound to the
/// workspace right away (and get their data folder there); no workspace plugin runs.
pub fn sync_with(store: &Store, ws: &str, source: &str, limits: Limits) -> Result<SyncReport, SourceError> {
    let (prog, _) = source::program(store, ws, source)?;
    let run = |cmd: &str, stdin: Option<&[u8]>| source::run_program(&prog, cmd, stdin, limits);
    // A failed or malformed list returns before anything is written.
    let listed = source::parse_list(&run("list", None)?)?;

    // This source's items already in this docket, by item id.
    let mine: HashMap<String, ItemRecord> = store
        .list_items()?
        .into_iter()
        .filter(|r| r.source == source && r.docket.as_ref().is_some_and(|b| b.name == ws))
        .map(|r| (r.id.clone(), r))
        .collect();

    let mut report = SyncReport::default();
    let mut seen = HashSet::new();
    for item in &listed {
        let existing = mine.get(&item.id);
        let slug = existing.map(|e| e.slug.clone()).unwrap_or_else(|| source::item_slug(ws, source, &item.id));
        seen.insert(slug.clone());
        let needs_render = match existing {
            None => true,
            // Listed again after the source closed it: it's open there again.
            Some(e) => e.updated_at != item.updated_at || e.source_state != SourceState::Open,
        };
        if !needs_render {
            continue;
        }
        let input = serde_json::to_vec(item).expect("serializable");
        let doc = match run("render", Some(&input)).and_then(|o| source::parse_render(&o)) {
            Ok(d) => d,
            Err(e) => {
                report.errors.push(format!("{}: {e}", item.id));
                continue;
            }
        };
        // Merge against the record as it is now, not as it was before the render.
        let before = store.read_item(&slug)?.map(|r| r.payload);
        store.update_item(&slug, |now| {
            let rec = merge(store, now.as_ref(), ws, source, &slug, item);
            write_docs(&store.item_dir(&slug), &doc).ok()?;
            Some(rec)
        })?;
        // Tell the item's sessions what changed in its pull requests (only events with a skill go).
        if let Some(before) = before {
            for (kind, pr, info) in crate::events::pr_changes(&before, &item.payload) {
                let mode = crate::flow::mode_for_pr(store, &slug, &pr);
                if let Err(e) = crate::events::emit_for(store, &slug, mode, kind, Some(&pr), serde_json::json!({ "pr": info })) {
                    report.errors.push(format!("{}: {e}", item.id));
                }
            }
        }
        if existing.is_some() {
            report.updated += 1;
        } else {
            report.added += 1;
        }
    }

    // Ask the source about items it no longer lists. Done and declined items aren't worth a call.
    for rec in mine.values() {
        if rec.source_state != SourceState::Open || rec.status.is_closed() || seen.contains(&rec.slug) {
            continue;
        }
        let input = serde_json::to_vec(&as_source_item(rec)).expect("serializable");
        let state = run("check", Some(&input)).and_then(|o| source::parse_check(&o));
        match state {
            Ok(CheckState::Open) => {}
            Ok(CheckState::Closed) => {
                // Only the source state changes; the user decides what that means for the item.
                let closed = store.update_item(&rec.slug, |now| {
                    let mut r = now?;
                    if r.source_state != SourceState::Open {
                        return None;
                    }
                    r.source_state = SourceState::Closed;
                    Some(r)
                })?;
                if closed.is_some() {
                    report.closed += 1;
                    let mode = match rec.tags.get("pr") {
                        Some(pr) => crate::flow::mode_for_pr(store, &rec.slug, pr),
                        None => crate::flow::Mode::Plan,
                    };
                    let _ = crate::events::emit(store, &rec.slug, mode, crate::events::ITEM_CLOSED_AT_SOURCE, serde_json::json!({}));
                }
            }
            Err(e) => report.errors.push(format!("{}: {e}", rec.id)),
        }
    }
    Ok(report)
}

/// Per pull request, in `items/<slug>/prs/<n>/`: its description and its diff.
pub const PRS: &str = "prs";
pub const PR_DOC: &str = "pr.md";
pub const PR_DIFF: &str = "changes.diff";

/// Write what `render` gave into the item's folder: `doc.md`, and each PR's files. PRs the item no
/// longer has keep their folder (comments and reviews may point at it).
fn write_docs(dir: &std::path::Path, r: &source::Rendered) -> std::io::Result<()> {
    write_atomic(&dir.join("doc.md"), r.doc.as_bytes())?;
    for (n, d) in &r.prs {
        let p = dir.join(PRS).join(n);
        std::fs::create_dir_all(&p)?;
        write_atomic(&p.join(PR_DOC), d.description.as_bytes())?;
        write_atomic(&p.join(PR_DIFF), d.diff.as_bytes())?;
    }
    Ok(())
}

fn merge(store: &Store, existing: Option<&ItemRecord>, ws: &str, source: &str, slug: &str, item: &SourceItem) -> ItemRecord {
    // An item belongs to its source's docket from the start. Opening it later prepares dirs.
    let binding = existing.and_then(|e| e.docket.clone()).unwrap_or_else(|| DocketBinding {
        name: ws.into(),
        cwd: store.docket_item_dir(ws, slug),
        dirs: vec![],
    });
    ItemRecord {
        slug: slug.into(),
        source: source.into(),
        id: item.id.clone(),
        title: item.title.clone(),
        updated_at: item.updated_at.clone(),
        tags: item.tags.clone(),
        user_tags: existing.map(|e| e.user_tags.clone()).unwrap_or_default(),
        payload: item.payload.clone(),
        status: existing.map(|e| e.status).unwrap_or(Status::Triage),
        source_state: SourceState::Open,
        session: existing.and_then(|e| e.session.clone()),
        docket: Some(binding),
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

    /// Workspace the test sources belong to.
    pub const WS: &str = "w";

    /// Source `name` in docket [`WS`] using a fake plugin `fake`, whose behavior is driven by files
    /// in `<root>/ctl/` (outside its folder, so changing behavior does not change the folder hash).
    pub fn fake_source(store: &Store, name: &str) {
        fake_source_in(store, WS, name);
    }

    pub fn fake_source_in(store: &Store, ws: &str, name: &str) {
        store.init().unwrap();
        let dir = store.source_plugin_dir("fake");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(store.root.join("ctl")).unwrap();
        fs::write(
            dir.join("plugin.json"),
            r#"{"apiVersion":1,"id":"fake","name":"Fake","exec":"./run.sh","intervalSeconds":60,"env":[]}"#,
        )
        .unwrap();
        if store.read_docket(ws).unwrap().is_none() {
            crate::docket::create(store, ws).unwrap();
        }
        let mut f = store.read_sources(ws).unwrap();
        f.sources.push(crate::store::SourceRecord {
            name: name.into(),
            plugin: "fake".into(),
            config: [("repo".to_string(), "o/n".to_string())].into(),
            paused: false,
        });
        store.write_sources(ws, &f).unwrap();
        let script = r##"#!/bin/sh
CTL=../../ctl
case "$1" in
  list)
    printf '%s %s' "$DOCKET_SOURCE" "$DOCKET_CONFIG" > $CTL/env.out
    [ -f $CTL/list.sleep ] && sleep 5
    cat $CTL/list.out
    exit $(cat $CTL/list.exit 2>/dev/null || echo 0) ;;
  render)
    # Simulate the user editing tags while a render is in flight.
    [ -f $CTL/render.edits_tags ] && python3 -c 'import glob,json
for f in glob.glob("../../items/*/item.json"):
    d=json.load(open(f)); d["userTags"]["race"]="kept"; json.dump(d,open(f,"w"))'
    if [ -f $CTL/render.out ]; then cat > /dev/null; cat $CTL/render.out; else echo "# rendered"; cat; fi ;;
  check) cat > /dev/null; cat $CTL/check.out ;;
esac
"##;
        let p = dir.join("run.sh");
        fs::write(&p, script).unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
        store.enable(crate::store::PluginKind::Source, "fake").unwrap();
    }

    pub fn ctl(store: &Store, name: &str, body: &str) {
        fs::write(store.root.join("ctl").join(name), body).unwrap();
    }

    pub fn list_json(items: &[(&str, &str)]) -> String {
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
    fn render_can_give_each_pull_request_its_own_files() {
        let (_t, s) = setup();
        ctl(&s, "render.out", r##"{"doc":"# Issue 7","prs":{"10":{"description":"# Fix","diff":"diff --git a/x b/x\n+y\n"}}}"##);
        sync_with(&s, WS, "fake", quick()).unwrap();
        let slug = crate::source::item_slug(WS, "fake", "a");
        let dir = s.item_dir(&slug);
        assert_eq!(fs::read_to_string(dir.join("doc.md")).unwrap(), "# Issue 7");
        assert_eq!(fs::read_to_string(dir.join("prs/10/pr.md")).unwrap(), "# Fix");
        assert_eq!(fs::read_to_string(dir.join("prs/10/changes.diff")).unwrap(), "diff --git a/x b/x\n+y\n");
        // The docket's copy of the item gets them too, next to whatever Claude wrote there.
        let item = s.read_item(&slug).unwrap().unwrap();
        let data = item.docket.as_ref().unwrap().cwd.clone();
        fs::create_dir_all(data.join("prs/10")).unwrap();
        fs::write(data.join("prs/10/review.md"), "mine").unwrap();
        crate::docket::mirror(&s, WS, &item).unwrap();
        assert_eq!(fs::read_to_string(data.join("prs/10/pr.md")).unwrap(), "# Fix");
        assert_eq!(fs::read_to_string(data.join("prs/10/review.md")).unwrap(), "mine");
        // Output that looks like JSON but isn't a render is an error, not a doc.
        ctl(&s, "render.out", r#"{"prs":{}}"#);
        ctl(&s, "list.out", &list_json(&[("a", "2026-03-01")]));
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert!(r.errors.iter().any(|e| e.contains("render")), "{:?}", r.errors);
        assert_eq!(fs::read_to_string(dir.join("doc.md")).unwrap(), "# Issue 7", "unchanged");
    }

    #[test]
    fn parse_render_takes_markdown_or_json() {
        assert_eq!(crate::source::parse_render("# Hi\n").unwrap().doc, "# Hi\n");
        assert!(crate::source::parse_render(r#"{"doc":"d","prs":{"../x":{}}}"#).is_err(), "keys are folder names");
    }

    #[test]
    fn failed_list_changes_nothing() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        let items = s.root.join("items");
        let before = snapshot(&items);
        assert_eq!(before.len(), 4);

        ctl(&s, "list.out", &list_json(&[("c", "2026-02-01")]));
        ctl(&s, "list.exit", "1");
        assert!(matches!(sync_with(&s, WS, "fake", quick()), Err(SourceError::Exit { .. })));
        assert_eq!(snapshot(&items), before);

        fs::remove_file(s.root.join("ctl/list.exit")).unwrap();
        ctl(&s, "list.out", "{not json");
        assert!(matches!(sync_with(&s, WS, "fake", quick()), Err(SourceError::BadOutput { .. })));
        assert_eq!(snapshot(&items), before);

        ctl(&s, "list.out", &list_json(&[("c", "2026-02-01")]));
        ctl(&s, "list.sleep", "");
        assert!(matches!(sync_with(&s, WS, "fake", quick()), Err(SourceError::Timeout(_))));
        assert_eq!(snapshot(&items), before);
    }

    #[test]
    fn missing_item_is_checked() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(r.closed, 0);
        let b = s.read_item(&source::item_slug(WS, "fake", "b")).unwrap().unwrap();
        assert_eq!(b.source_state, SourceState::Open);
    }

    #[test]
    fn new_items_start_in_triage() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        let a = s.read_item(&source::item_slug(WS, "fake", "a")).unwrap().unwrap();
        assert_eq!((a.status, a.source_state), (Status::Triage, SourceState::Open));
    }

    #[test]
    fn closing_at_the_source_leaves_the_docket_status_to_the_user() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        let slug = source::item_slug(WS, "fake", "b");
        s.update_item(&slug, |r| Some(ItemRecord { status: Status::Todo, ..r? })).unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        ctl(&s, "check.out", r#"{"state":"closed"}"#);
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(r.closed, 1);
        let b = s.read_item(&slug).unwrap().unwrap();
        assert_eq!((b.status, b.source_state), (Status::Todo, SourceState::Closed));
        // Not asked again, and not counted again.
        assert_eq!(sync_with(&s, WS, "fake", quick()).unwrap().closed, 0);
        // Listed again: open at the source again; status still untouched.
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01"), ("b", "2026-01-02")]));
        assert_eq!(sync_with(&s, WS, "fake", quick()).unwrap().updated, 1);
        let b = s.read_item(&slug).unwrap().unwrap();
        assert_eq!((b.status, b.source_state), (Status::Todo, SourceState::Open));
    }

    #[test]
    fn done_and_declined_items_are_not_checked() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        for (id, st) in [("a", Status::Done), ("b", Status::Declined)] {
            s.update_item(&source::item_slug(WS, "fake", id), |r| Some(ItemRecord { status: st, ..r? })).unwrap();
        }
        ctl(&s, "list.out", &list_json(&[]));
        ctl(&s, "check.out", "not json: check must not run");
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert!(r.errors.is_empty() && r.closed == 0, "{r:?}");
    }

    #[test]
    fn the_docket_index_follows_every_change() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        let idx = s.read_index(WS).unwrap();
        assert_eq!(idx.docket, WS);
        assert_eq!(idx.items.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["b", "a"], "newest first");
        let a = source::item_slug(WS, "fake", "a");
        assert_eq!(idx.items[1].dir, s.docket_item_dir(WS, &a));
        s.update_item(&a, |r| Some(ItemRecord { status: Status::InProgress, ..r? })).unwrap();
        let e = s.read_index(WS).unwrap().items.into_iter().find(|e| e.slug == a).unwrap();
        assert_eq!((e.status, e.tags.get("k").map(String::as_str)), (Status::InProgress, Some("v")));
        // A lost or stale index is rebuilt on start.
        fs::remove_file(s.index_path(WS)).unwrap();
        s.init().unwrap();
        assert_eq!(s.read_index(WS).unwrap().items.len(), 2);
    }

    #[test]
    fn user_tags_and_docket_survive_sync() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        let slug = source::item_slug(WS, "fake", "a");
        let mut a = s.read_item(&slug).unwrap().unwrap();
        a.user_tags.insert("k".into(), "mine".into());
        a.user_tags.insert("jira".into(), "ABC-1".into());
        let data = s.docket_item_dir(WS, &slug);
        // As if it had been opened: plugins prepared a folder for it.
        let binding = crate::store::DocketBinding { name: WS.into(), cwd: data.clone(), dirs: vec!["/prepared".into()] };
        a.docket = Some(binding.clone());
        s.write_item(&a).unwrap();
        std::fs::write(data.join("notes/mine.md"), "mine").unwrap();
        ctl(&s, "list.out", &list_json(&[("a", "2026-03-01"), ("b", "2026-01-02")]));
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(r.updated, 1);
        let a = s.read_item(&slug).unwrap().unwrap();
        assert_eq!(a.updated_at, "2026-03-01");
        assert_eq!(a.user_tags.get("jira").unwrap(), "ABC-1");
        assert_eq!(a.effective_tags().get("k").unwrap(), "mine");
        assert_eq!(a.docket, Some(binding));
        // The docket copy follows the source; notes there are left alone.
        let copy: crate::store::ItemRecord = serde_json::from_slice(&std::fs::read(data.join("item.json")).unwrap()).unwrap();
        assert_eq!(copy.updated_at, "2026-03-01");
        assert_eq!(std::fs::read_to_string(data.join("doc.md")).unwrap(), std::fs::read_to_string(s.item_dir(&slug).join("doc.md")).unwrap());
        assert_eq!(std::fs::read_to_string(data.join("notes/mine.md")).unwrap(), "mine");
    }

    #[test]
    fn new_items_join_the_docket_without_preparing() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        // A docket with a real (fake) workspace plugin instance whose `prepare` would make a worktree.
        crate::docket::tests::ready_docket(&s, WS);
        fake_source(&s, "fake");
        ctl(&s, "list.out", &list_json(&[("a", "2026-01-01")]));
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(r.added, 1);
        let slug = source::item_slug(WS, "fake", "a");
        let a = s.read_item(&slug).unwrap().unwrap();
        let b = a.docket.unwrap();
        assert_eq!((b.name.as_str(), &b.cwd, b.dirs.len()), (WS, &s.docket_item_dir(WS, &slug), 0));
        // It is in the docket's folder already...
        let data = s.docket_item_dir(WS, &slug);
        assert!(data.join("item.json").is_file() && data.join("doc.md").is_file());
        // ...but no plugin prepared anything, and no session was started.
        assert!(!s.docket_dir(WS).join("code/prepare.in").exists());
        assert!(!s.docket_dir(WS).join("code/wt").exists());
        assert_eq!(a.session, None);
    }

    #[test]
    fn two_dockets_keep_their_own_copy_of_an_item() {
        let (_t, s) = setup();
        fake_source_in(&s, "other", "fake"); // same source name, other docket
        sync_with(&s, WS, "fake", quick()).unwrap();
        sync_with(&s, "other", "fake", quick()).unwrap();
        let mine = source::item_slug(WS, "fake", "a");
        let theirs = source::item_slug("other", "fake", "a");
        assert_ne!(mine, theirs);
        assert_ne!(crate::session::agent_name(&mine), crate::session::agent_name(&theirs));
        assert_eq!(s.read_item(&mine).unwrap().unwrap().docket.unwrap().name, WS);
        assert_eq!(s.read_item(&theirs).unwrap().unwrap().docket.unwrap().name, "other");
        assert_eq!(s.list_items().unwrap().len(), 4);
        // Closing in one docket leaves the other alone.
        ctl(&s, "list.out", &list_json(&[("b", "2026-01-02")]));
        ctl(&s, "check.out", r#"{"state":"closed"}"#);
        sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(s.read_item(&mine).unwrap().unwrap().source_state, SourceState::Closed);
        assert_eq!(s.read_item(&theirs).unwrap().unwrap().source_state, SourceState::Open);
        assert_eq!(s.read_index("other").unwrap().items.len(), 2, "each docket indexes its own copy");
    }

    #[test]
    fn items_synced_before_dockets_owned_sources_keep_their_slug() {
        let (_t, s) = setup();
        // An old-style slug (hash of the item id only), already in this docket.
        let old = "fake-0123456789ab";
        let mut rec = crate::docket::tests::sample_item(old);
        rec.source = "fake".into();
        rec.id = "a".into();
        rec.updated_at = "2025-01-01".into();
        rec.session = Some("dk-0123456789ab".into());
        rec.docket = Some(crate::store::DocketBinding { name: WS.into(), cwd: s.docket_item_dir(WS, old), dirs: vec![] });
        s.write_item(&rec).unwrap();
        let r = sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!((r.added, r.updated), (1, 1), "only b is new");
        assert!(s.read_item(&source::item_slug(WS, "fake", "a")).unwrap().is_none());
        let a = s.read_item(old).unwrap().unwrap();
        assert_eq!((a.updated_at.as_str(), a.session.as_deref()), ("2026-01-01", Some("dk-0123456789ab")));
    }

    #[test]
    fn user_tags_written_during_render_survive() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        ctl(&s, "render.edits_tags", "");
        ctl(&s, "list.out", &list_json(&[("a", "2026-04-01"), ("b", "2026-01-02")]));
        sync_with(&s, WS, "fake", quick()).unwrap();
        let a = s.read_item(&source::item_slug(WS, "fake", "a")).unwrap().unwrap();
        assert_eq!(a.user_tags.get("race").map(String::as_str), Some("kept"));
    }

    #[test]
    fn changed_plugin_is_disabled() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        fs::write(s.source_plugin_dir("fake").join("notes.txt"), "edited").unwrap();
        assert!(matches!(sync_with(&s, WS, "fake", quick()), Err(SourceError::Disabled(_))));
        s.enable(crate::store::PluginKind::Source, "fake").unwrap();
        assert!(sync_with(&s, WS, "fake", quick()).is_ok());
    }

    #[test]
    fn program_gets_the_source_name_and_settings() {
        let (_t, s) = setup();
        sync_with(&s, WS, "fake", quick()).unwrap();
        assert_eq!(fs::read_to_string(s.root.join("ctl/env.out")).unwrap(), r#"fake {"repo":"o/n"}"#);
    }

    #[test]
    fn paused_source_does_not_run() {
        let (_t, s) = setup();
        crate::docket::set_source_paused(&s, WS, "fake", true).unwrap();
        assert!(matches!(sync_with(&s, WS, "fake", quick()), Err(SourceError::Paused(_))));
        assert!(matches!(sync_with(&s, WS, "nope", quick()), Err(SourceError::NoSource(..))));
        assert!(s.list_items().unwrap().is_empty());
    }

    #[test]
    fn legacy_source_folders_are_moved_aside() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        let old = s.root.join("sources/github-prs");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("source.json"), r#"{"apiVersion":1,"id":"github-prs","exec":"./source.py"}"#).unwrap();
        fs::write(s.root.join("sources/README.md"), "old").unwrap();
        fake_source(&s, "mine"); // runs init
        assert!(!old.exists());
        assert!(t.path().join("legacy/sources/github-prs/source.json").exists());
        assert!(!s.root.join("sources").exists());
        s.init().unwrap();
        assert_eq!(s.list_sources().unwrap().len(), 1, "records stay");
    }

    fn global_source(s: &Store, name: &str) {
        let dir = s.root.join("sources").join(name);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("source.json"), format!(r#"{{"name":"{name}","plugin":"fake","config":{{"repo":"o/n"}},"paused":true}}"#)).unwrap();
    }

    fn old_item(s: &Store, slug: &str, source: &str, id: &str, ws: Option<&str>) {
        let mut r = crate::docket::tests::sample_item(slug);
        r.source = source.into();
        r.id = id.into();
        r.docket = ws.map(|w| crate::store::DocketBinding { name: w.into(), cwd: s.docket_item_dir(w, slug), dirs: vec![] });
        s.write_item(&r).unwrap();
    }

    #[test]
    fn global_sources_move_into_the_docket_their_items_are_in() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        s.init().unwrap();
        crate::docket::create(&s, "web").unwrap();
        crate::docket::create(&s, "ops").unwrap();
        // prs: two items in web, one in ops, one unbound. issues: nothing bound anywhere.
        global_source(&s, "prs");
        global_source(&s, "issues");
        old_item(&s, "prs-000000000001", "prs", "1", Some("web"));
        old_item(&s, "prs-000000000002", "prs", "2", Some("web"));
        old_item(&s, "prs-000000000003", "prs", "3", Some("ops"));
        old_item(&s, "prs-000000000004", "prs", "4", None);
        old_item(&s, "issues-000000000005", "issues", "5", None);
        old_item(&s, "manual-000000000006", "gone", "6", None);
        s.init().unwrap();

        assert!(!s.root.join("sources").exists());
        assert!(s.root.join("legacy/sources/prs/source.json").exists());
        let names = |ws: &str| s.read_sources(ws).unwrap().sources.into_iter().map(|r| r.name).collect::<Vec<_>>();
        // Mostly in web, so it moves there; ops keeps a copy for its item. Settings come along.
        assert_eq!(names("web"), vec!["prs"]);
        assert_eq!(names("ops"), vec!["prs"]);
        let r = s.read_source("web", "prs").unwrap().unwrap();
        assert!(r.paused && r.config["repo"] == "o/n");
        // Nothing bound: the default docket, made for it.
        assert_eq!(names(Store::DEFAULT_DOCKET), vec!["issues"]);
        assert!(s.read_docket(Store::DEFAULT_DOCKET).unwrap().is_some());
        // Sources stay out of workspace.json, which the app rewrites with plugin status.
        let raw = fs::read_to_string(s.docket_dir("web").join("docket.json")).unwrap();
        assert!(!raw.contains("prs"), "{raw}");
        let ws_of = |slug: &str| s.read_item(slug).unwrap().unwrap().docket.map(|b| b.name);
        assert_eq!(ws_of("prs-000000000003").as_deref(), Some("ops"));
        assert_eq!(ws_of("prs-000000000004").as_deref(), Some("web"), "unbound items join the source's docket");
        assert!(s.docket_item_dir("web", "prs-000000000004").join("item.json").exists());
        assert_eq!(ws_of("issues-000000000005").as_deref(), Some(Store::DEFAULT_DOCKET));
        assert_eq!(ws_of("manual-000000000006"), None, "no source to follow");
        // Running again changes nothing.
        s.init().unwrap();
        assert_eq!(names("web"), vec!["prs"]);
    }

    #[test]
    fn slug_is_stable() {
        assert_eq!(source::item_slug("w", "github-prs", "o/n#1"), source::item_slug("w", "github-prs", "o/n#1"));
        assert_ne!(source::item_slug("w", "github-prs", "o/n#1"), source::item_slug("v", "github-prs", "o/n#1"));
        assert_ne!(source::item_slug("a", "b-c", "x"), source::item_slug("a-b", "c", "x"));
        assert_eq!(source::item_slug("w", "x", "y").len(), "x-".len() + 12);
    }
    #[test]
    fn old_records_get_a_status() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path());
        s.init().unwrap();
        let base = r#""source":"s","id":"x","title":"T","updatedAt":"1""#;
        for (slug, extra, want) in [
            ("a-000000000001", r#""state":"open""#, (crate::store::Status::Triage, SourceState::Open)),
            ("a-000000000002", r#""state":"open","session":"dk-2""#, (crate::store::Status::InProgress, SourceState::Open)),
            ("a-000000000003", r#""state":"closed_at_source","session":"dk-3""#, (crate::store::Status::InProgress, SourceState::Closed)),
            ("a-000000000004", r#""state":"done""#, (crate::store::Status::Done, SourceState::Open)),
        ] {
            std::fs::create_dir_all(s.item_dir(slug)).unwrap();
            std::fs::write(s.item_dir(slug).join("item.json"), format!(r#"{{"slug":"{slug}",{base},{extra}}}"#)).unwrap();
            let i = s.read_item(slug).unwrap().unwrap();
            assert_eq!((i.status, i.source_state), want, "{slug}");
            // Written back in the new form.
            s.update_item(slug, |r| r).unwrap();
            let raw = std::fs::read_to_string(s.item_dir(slug).join("item.json")).unwrap();
            assert!(raw.contains("\"status\"") && !raw.contains("\"state\""), "{raw}");
        }
    }

}
