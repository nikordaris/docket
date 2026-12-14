//! Docket's MCP server: how Claude sessions change the docket, instead of editing its JSON files.
//!
//! Two halves, both in this binary:
//!
//! - **The server** runs inside the app ([`serve`]) on a Unix socket. Each request names the caller
//!   and a tool; the tool runs through the same `Inner` operations as the UI, so the same checks
//!   and locks apply whoever makes a change.
//! - **The shim** is `docket mcp --socket <path> --as <caller>` ([`shim_main`]), which Claude Code
//!   starts as a stdio MCP server from the session's `--mcp-config`. It speaks MCP to Claude,
//!   answers `initialize` and `tools/list` itself, and passes each `tools/call` to the app over a
//!   fresh connection. So a session survives the app quitting and restarting: calls in between
//!   fail with a clear message, and the next call after the restart works.
//!
//! The caller decides which tools a session gets: the Docket session gets the whole docket, an
//! item session only its own item. The socket is only reachable by this user (0600, in a 0700
//! folder), but any of this user's processes could claim any caller, so roles keep honest sessions
//! on their own work; they are not a security boundary.
use crate::app::{Inner, check_slug};
use crate::store::{ItemRecord, PluginKind, SourceState, Status, Store, Tags};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::io::{self, BufRead, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

/// The server's name in Claude's MCP config; tools show up as `mcp__docket__<tool>`.
pub const SERVER: &str = "docket";

const NOT_RUNNING: &str = "Docket isn't running on this Mac, so this change can't be made. Ask the user to open the Docket app, then try again.";

/// Where the app listens: `<root>/run/mcp.sock`, unless that path is too long for a Unix socket
/// (about 104 bytes on macOS, which a dev root deep in a worktree can pass); then a name in the
/// temp folder, unique to the root.
pub fn socket_path(store: &Store) -> PathBuf {
    let p = store.root.join("run").join("mcp.sock");
    if p.as_os_str().len() < 100 {
        return p;
    }
    let h = hex::encode(Sha256::digest(store.root.to_string_lossy().as_bytes()));
    std::env::temp_dir().join(format!("docket-{}.sock", &h[..12]))
}

// ---- Callers and their tools ----------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub enum Caller {
    /// A docket's session: that docket's items, sources and workspace plugins, and nothing else.
    Docket(String),
    /// An item's session: that item only.
    Item(String),
    /// One of an item's two sessions (planning or build): that item only, and its threads only
    /// on its own doc.
    ItemAs(String, crate::flow::Mode),
}

impl Caller {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.split_once(':') {
            Some(("docket", name)) if crate::docket::valid_name(name) => Ok(Caller::Docket(name.into())),
            Some(("item", rest)) => match rest.rsplit_once(':') {
                Some((slug, mode)) => {
                    let mode = crate::flow::Mode::parse(mode).ok_or_else(|| format!("unknown caller `{s}`"))?;
                    check_slug(slug).map(|_| Caller::ItemAs(slug.into(), mode))
                }
                None => check_slug(rest).map(|_| Caller::Item(rest.into())),
            },
            _ => Err(format!("unknown caller `{s}`")),
        }
    }

    pub fn id(&self) -> String {
        match self {
            Caller::Docket(n) => format!("docket:{n}"),
            Caller::Item(s) => format!("item:{s}"),
            Caller::ItemAs(s, m) => format!("item:{s}:{}", m.as_str()),
        }
    }

    fn instructions(&self) -> &'static str {
        match self {
            Caller::Docket(_) => {
                "Change this docket's items, sources and workspace plugins with these tools, not by editing their JSON \
                 files: the tools check each change, take the same locks as the app and sync, and the app shows the \
                 result right away. They only reach this docket. Read the files freely."
            }
            Caller::Item(_) | Caller::ItemAs(..) => {
                "Tag this work item and keep its Docket status current with these tools, not by editing item.json. \
                 Edit doc.md, notes, plan.md and artifact.md as files. Answer the user's comment threads on plan.md, \
                 artifact.md and pull requests' review.md and changes.diff with reply_comment, and ask with add_comment; comments.json is Docket's."
            }
        }
    }
}

fn obj(props: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": props, "required": required, "additionalProperties": false })
}

fn string_map(desc: &str) -> Value {
    json!({ "type": "object", "additionalProperties": { "type": "string" }, "description": desc })
}

fn tool(name: &str, description: &str, schema: Value) -> Value {
    json!({ "name": name, "description": description, "inputSchema": schema })
}

/// The tools `caller` may use, as MCP tool definitions.
pub fn tools(caller: &Caller) -> Vec<Value> {
    let slug = json!({ "type": "string", "description": "The item's slug, from list_items." });
    let tag_props = |with_slug: bool| {
        let mut p = json!({
            "set": string_map("Tags to add or change, name to value. They win over the source's tags of the same name."),
            "remove": { "type": "array", "items": { "type": "string" }, "description": "User tag names to remove." },
        });
        if with_slug {
            p["slug"] = slug.clone();
        }
        p
    };
    let status = json!({
        "type": "string",
        "enum": Status::ALL.iter().map(|s| s.as_str()).collect::<Vec<_>>(),
        "description": "Docket's own status: triage (new), todo (accepted), in_progress, done, or declined (archived; \
                        set another status to revive it). It never changes anything at the source.",
    });
    match caller {
        Caller::Item(_) | Caller::ItemAs(..) => vec![
            tool(
                "get_item",
                "This work item's record: title, source, Docket status, whether the source still has it open, tags and docket.",
                obj(json!({}), &[]),
            ),
            tool(
                "tag_item",
                "Add, change or remove this item's user tags. Tags not named are left alone.",
                obj(tag_props(false), &[]),
            ),
            tool("set_item_status", "Set this item's Docket status.", obj(json!({ "status": status }), &["status"])),
            tool(
                "refresh_item",
                "Fetch this item from its source again now (normally Docket does it every few minutes): after you open \
                 its pull request, so it shows under the item. Returns the item's pull requests.",
                obj(json!({}), &[]),
            ),
            tool(
                "get_threads",
                "The comment threads on this item's docs, with every message and its state (queued: the user hasn't \
                 sent it yet; submitted/delivered: sent to a session; posted: on the pull request), and whether the user \
                 resolved it. Check here when you're unsure whether the user answered something: Docket sends you new \
                 messages, but a session that wasn't running may have missed one.",
                obj(json!({ "open": { "type": "boolean", "description": "Only threads the user hasn't resolved." } }), &[]),
            ),
            tool(
                "reply_comment",
                "Reply in one of the user's comment threads on plan.md, artifact.md or a pull request's review.md or \
                 changes.diff (the thread id comes with their comments). Always reply, even when you change nothing; change the doc or the code only if you agree \
                 or the user asks. You can't resolve threads; the user does.",
                obj(json!({ "thread": { "type": "string" }, "body": { "type": "string" } }), &["thread", "body"]),
            ),
            tool(
                "add_comment",
                "Start a thread on plan.md (while planning) or artifact.md (once building), attached to a passage of it. \
                 Use kind `question` only for a real product or design preference, with `pick`: what you would choose \
                 and why. Then keep working on whatever doesn't depend on the answer.",
                obj(
                    json!({
                        "doc": { "type": "string", "enum": [crate::flow::PLAN, crate::flow::ARTIFACT, crate::flow::BUILD_DIFF, crate::flow::REVIEW_DOC, crate::sync::PR_DIFF] },
                        "pr": { "type": "string", "description": "The pull request, for its review.md or changes.diff." },
                        "line": {
                            "type": "object",
                            "description": "For changes.diff: the line. `new` numbers added and unchanged lines as in the new file, `old` removed lines as in the old file. Docket fills in `quote` with the line's text.",
                            "properties": { "path": { "type": "string" }, "side": { "type": "string", "enum": ["new", "old"] }, "line": { "type": "integer" } },
                            "required": ["path", "side", "line"],
                        },
                        "quote": { "type": "string", "description": "The exact text of the passage, as it is in the doc (optional for changes.diff)." },
                        "heading": { "type": "string", "description": "The heading above the passage." },
                        "body": { "type": "string" },
                        "kind": { "type": "string", "enum": ["comment", "question"] },
                        "pick": { "type": "string" },
                    }),
                    &["doc", "body"],
                ),
            ),
            tool(
                "mark_posted",
                "After posting the user's submitted comments to the source (a pull request review), record it: the \
                 threads you posted and the URL of the review or comment.",
                obj(
                    json!({
                        "threads": { "type": "array", "items": { "type": "string" }, "description": "Thread ids from the event." },
                        "url": { "type": "string" },
                    }),
                    &["threads", "url"],
                ),
            ),
        ],
        Caller::Docket(_) => {
            let name = json!({ "type": "string", "description": "Lowercase letters, digits and dashes; starts with a letter; up to 32." });
            let kind = json!({ "type": "string", "enum": ["source", "workspace"] });
            vec![
                tool(
                    "list_items",
                    "This docket's items, newest first, without their payloads.",
                    obj(
                        json!({
                            "status": {
                                "type": "string",
                                "enum": ["active", "all", "triage", "todo", "in_progress", "done", "declined"],
                                "description": "Default active: triage, todo and in_progress.",
                            },
                            "sourceState": { "type": "string", "enum": ["open", "closed"], "description": "Only items the source has open, or has closed." },
                            "source": { "type": "string", "description": "Only items from this source." },
                            "tag": { "type": "string", "description": "Only items with this tag: `name` or `name=value`." },
                        }),
                        &[],
                    ),
                ),
                tool("get_item", "One of this docket's items, payload included.", obj(json!({ "slug": slug }), &["slug"])),
                tool(
                    "tag_item",
                    "Add, change or remove an item's user tags. Tags not named are left alone.",
                    obj(tag_props(true), &["slug"]),
                ),
                tool(
                    "set_item_status",
                    "Set an item's Docket status. Use it to triage new items (todo or declined) and to settle items the \
                     source has closed.",
                    obj(json!({ "slug": slug, "status": status }), &["slug", "status"]),
                ),
                tool(
                    "list_sources",
                    "The sources that fill this docket, with whether their plugin is ready and their last sync error.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "list_plugins",
                    "Installed plugins of one kind: whether each is enabled and the config keys it takes.",
                    obj(json!({ "kind": kind }), &["kind"]),
                ),
                tool(
                    "create_source",
                    "Add a source to this docket from an enabled source plugin; it syncs right away. Names are unique \
                     within the docket. Config keys come from list_plugins.",
                    obj(
                        json!({ "name": name, "plugin": { "type": "string" }, "config": string_map("Settings, key to value.") }),
                        &["name", "plugin"],
                    ),
                ),
                tool(
                    "update_source",
                    "Change some of a source's settings. Keys not named keep their values; the result is checked against the plugin.",
                    obj(json!({ "name": { "type": "string" }, "config": string_map("Settings to change.") }), &["name", "config"]),
                ),
                tool(
                    "set_source_paused",
                    "Pause a source (it stops syncing; its items stay) or resume it.",
                    obj(json!({ "name": { "type": "string" }, "paused": { "type": "boolean" } }), &["name", "paused"]),
                ),
                tool(
                    "delete_source",
                    "Delete a source. Its items still in triage are deleted with it; the rest stay in the docket, detached from the source (their source becomes `<name> (removed)`) so nothing syncs them.",
                    obj(json!({ "name": { "type": "string" } }), &["name"]),
                ),
                tool("get_docket", "This docket and its workspace plugin instances, with status and errors.", obj(json!({}), &[])),
                tool(
                    "add_workspace_plugin",
                    "Add an enabled workspace plugin to this docket (a git clone, for example). Returns once it is \
                     recorded; the plugin's setup runs in the background, so check get_docket for `ready` or `error`.",
                    obj(
                        json!({
                            "name": name,
                            "plugin": { "type": "string" },
                            "config": string_map("Settings, key to value. Keys come from list_plugins."),
                        }),
                        &["name", "plugin"],
                    ),
                ),
            ]
        }
    }
}

// ---- Running tools (in the app) ------------------------------------------

fn str_arg(args: &Value, key: &str) -> Result<String, String> {
    args.get(key).and_then(Value::as_str).map(str::to_string).ok_or_else(|| format!("`{key}` is required"))
}

fn opt_str(args: &Value, key: &str) -> Option<String> {
    args.get(key).and_then(Value::as_str).map(str::to_string)
}

/// A string-to-string object; numbers and booleans are taken as their text.
fn map_arg(args: &Value, key: &str) -> Result<BTreeMap<String, String>, String> {
    let Some(v) = args.get(key).filter(|v| !v.is_null()) else { return Ok(BTreeMap::new()) };
    let o = v.as_object().ok_or_else(|| format!("`{key}` must be an object"))?;
    o.iter()
        .map(|(k, v)| match v {
            Value::String(s) => Ok((k.clone(), s.clone())),
            Value::Number(_) | Value::Bool(_) => Ok((k.clone(), v.to_string())),
            _ => Err(format!("`{key}.{k}` must be a string")),
        })
        .collect()
}

fn list_arg(args: &Value, key: &str) -> Result<Vec<String>, String> {
    let Some(v) = args.get(key).filter(|v| !v.is_null()) else { return Ok(vec![]) };
    let a = v.as_array().ok_or_else(|| format!("`{key}` must be a list"))?;
    a.iter().map(|x| x.as_str().map(str::to_string).ok_or_else(|| format!("`{key}` must hold strings"))).collect()
}

fn status_arg(args: &Value) -> Result<Status, String> {
    let s = str_arg(args, "status")?;
    Status::parse(&s).ok_or_else(|| {
        format!("unknown status `{s}`; use one of {}", Status::ALL.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))
    })
}

/// An item without its payload, for lists.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemSummary {
    slug: String,
    title: String,
    source: String,
    status: Status,
    source_state: SourceState,
    updated_at: String,
    tags: Tags,
    docket: Option<String>,
}

impl From<&ItemRecord> for ItemSummary {
    fn from(r: &ItemRecord) -> Self {
        ItemSummary {
            slug: r.slug.clone(),
            title: r.title.clone(),
            source: r.source.clone(),
            status: r.status,
            source_state: r.source_state,
            updated_at: r.updated_at.clone(),
            tags: r.effective_tags(),
            docket: r.docket.as_ref().map(|b| b.name.clone()),
        }
    }
}

fn to_value<T: Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

fn get_item(inner: &Inner, slug: &str) -> Result<Value, String> {
    check_slug(slug)?;
    let r = inner.store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    to_value(r)
}

fn list_items(inner: &Inner, docket: &str, args: &Value) -> Result<Value, String> {
    let want: Option<Vec<Status>> = match opt_str(args, "status").as_deref().unwrap_or("active") {
        "all" => None,
        "active" => Some(vec![Status::Triage, Status::Todo, Status::InProgress]),
        s => Some(vec![Status::parse(s).ok_or_else(|| format!("unknown status `{s}`"))?]),
    };
    let source_state: Option<SourceState> = match opt_str(args, "sourceState") {
        None => None,
        Some(s) => Some(serde_json::from_value(json!(s)).map_err(|_| format!("sourceState must be `open` or `closed`, not `{s}`"))?),
    };
    let source = opt_str(args, "source");
    let tag = opt_str(args, "tag").map(|t| match t.split_once('=') {
        Some((k, v)) => (k.to_string(), Some(v.to_string())),
        None => (t, None),
    });
    let items: Vec<ItemSummary> = inner
        .store
        .list_items()
        .map_err(|e| e.to_string())?
        .iter()
        .filter(|r| want.as_ref().is_none_or(|s| s.contains(&r.status)))
        .filter(|r| source_state.is_none_or(|s| r.source_state == s))
        .filter(|r| source.as_ref().is_none_or(|s| &r.source == s))
        .filter(|r| in_docket(r, docket))
        .filter(|r| {
            tag.as_ref().is_none_or(|(k, v)| {
                let t = r.effective_tags();
                t.get(k).is_some_and(|have| v.as_ref().is_none_or(|v| have == v))
            })
        })
        .map(ItemSummary::from)
        .collect();
    to_value(items)
}

fn in_docket(r: &ItemRecord, docket: &str) -> bool {
    r.docket.as_ref().is_some_and(|b| b.name == docket)
}

/// Run one tool for `caller`.
pub fn call(inner: &Arc<Inner>, caller: &Caller, name: &str, args: &Value) -> Result<Value, String> {
    if !tools(caller).iter().any(|t| t["name"] == name) {
        return Err(format!("no tool `{name}` for this session"));
    }
    let args = if args.is_null() { &json!({}) } else { args };
    // An item session's tools act on its own item; a docket session names one of its own items.
    let slug = || match caller {
        Caller::Item(s) | Caller::ItemAs(s, _) => Ok(s.clone()),
        Caller::Docket(d) => {
            let s = str_arg(args, "slug")?;
            check_slug(&s)?;
            match inner.store.read_item(&s).map_err(|e| e.to_string())? {
                Some(r) if in_docket(&r, d) => Ok(s),
                _ => Err(format!("no item `{s}` in docket `{d}`")),
            }
        }
    };
    // Item sessions have no docket tools, so this is only reached by a docket session.
    let docket = || match caller {
        Caller::Docket(d) => Ok(d.clone()),
        Caller::Item(_) | Caller::ItemAs(..) => Err("no docket for this session".to_string()),
    };
    match name {
        "get_item" => get_item(inner, &slug()?),
        "list_items" => list_items(inner, &docket()?, args),
        "tag_item" => {
            let r = inner.patch_user_tags(&slug()?, &map_arg(args, "set")?, &list_arg(args, "remove")?)?;
            to_value(ItemSummary::from(&r))
        }
        "set_item_status" => {
            let r = inner.set_status(&slug()?, status_arg(args)?)?;
            to_value(ItemSummary::from(&r))
        }
        "list_sources" => {
            let d = docket()?;
            to_value(inner.source_infos()?.into_iter().filter(|s| s.docket == d).collect::<Vec<_>>())
        }
        "list_plugins" => {
            let kind: PluginKind = serde_json::from_value(json!(str_arg(args, "kind")?)).map_err(|_| "kind must be `source` or `workspace`")?;
            to_value(inner.plugin_infos(kind)?)
        }
        "create_source" => {
            to_value(inner.create_source(&docket()?, &str_arg(args, "name")?, &str_arg(args, "plugin")?, &map_arg(args, "config")?)?)
        }
        "update_source" => to_value(inner.update_source_config(&docket()?, &str_arg(args, "name")?, &map_arg(args, "config")?)?),
        "set_source_paused" => {
            let paused = args.get("paused").and_then(Value::as_bool).ok_or("`paused` is required")?;
            to_value(inner.set_source_paused(&docket()?, &str_arg(args, "name")?, paused)?)
        }
        "delete_source" => {
            let n = str_arg(args, "name")?;
            let r = inner.delete_source(&docket()?, &n)?;
            Ok(json!({ "deleted": n, "itemsRemoved": r.removed, "itemsKept": r.kept }))
        }
        "get_docket" => {
            let d = docket()?;
            to_value(inner.store.read_docket(&d).map_err(|e| e.to_string())?.ok_or_else(|| format!("no docket `{d}`"))?)
        }
        "refresh_item" => {
            let slug = slug()?;
            let r = inner.store.read_item(&slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
            let d = r.docket.as_ref().ok_or("this item isn't in a docket")?;
            inner.sync_one(&d.name, &r.source);
            let now = inner.store.read_item(&slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
            if let Some(e) = inner.status.lock().unwrap().get(&crate::app::source_key(&d.name, &r.source)).and_then(|s| s.last_error.clone()) {
                return Err(format!("fetching from source `{}` failed: {e}", r.source));
            }
            Ok(json!({ "prs": now.payload.get("prs").cloned().unwrap_or(json!([])) }))
        }
        "get_threads" => {
            let open = args.get("open").and_then(|v| v.as_bool()).unwrap_or(false);
            let threads: Vec<_> = crate::flow::read_comments(&inner.store, &slug()?).threads.into_iter().filter(|t| !open || !t.resolved).collect();
            to_value(threads)
        }
        "reply_comment" => {
            let (slug, thread) = (slug()?, str_arg(args, "thread")?);
            if let Caller::ItemAs(_, m) = caller {
                let t = crate::flow::read_comments(&inner.store, &slug).threads.into_iter().find(|t| t.id == thread);
                if let Some(t) = t.filter(|t| !crate::flow::may_comment(&inner.store, &slug, *m, &t.doc, t.pr.as_deref())) {
                    return Err(format!("thread `{thread}` is on {}; another session answers it", t.doc));
                }
            }
            to_value(crate::flow::reply(&inner.store, &slug, &thread, &str_arg(args, "body")?, crate::flow::Author::Claude)?)
        }
        "add_comment" => {
            let c: crate::flow::NewComment = serde_json::from_value(args.clone()).map_err(|e| e.to_string())?;
            let slug = slug()?;
            if let Caller::ItemAs(_, m) = caller
                && !crate::flow::may_comment(&inner.store, &slug, *m, &c.doc, c.pr.as_deref())
            {
                return Err(format!("this session comments on {}, not {}", m.doc(), c.doc));
            }
            to_value(crate::flow::add_comment(&inner.store, &slug, c, crate::flow::Author::Claude)?)
        }
        "mark_posted" => {
            let ids: Vec<String> = serde_json::from_value(args.get("threads").cloned().unwrap_or_default()).map_err(|_| "`threads` is a list of thread ids".to_string())?;
            to_value(crate::flow::mark_posted(&inner.store, &slug()?, &ids, &str_arg(args, "url")?)?)
        }
        "add_workspace_plugin" => {
            let n = str_arg(args, "name")?;
            inner.add_workspace_plugin(&docket()?, &n, &str_arg(args, "plugin")?, map_arg(args, "config")?)?;
            Ok(json!({ "name": n, "status": "creating" }))
        }
        _ => Err(format!("no tool `{name}`")),
    }
}

// ---- The socket (app side) ------------------------------------------------

/// One line from the shim to the app.
#[derive(Serialize, Deserialize)]
struct Request {
    caller: String,
    tool: String,
    #[serde(default)]
    arguments: Value,
}

/// One line back.
#[derive(Serialize, Deserialize)]
struct Response {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

fn answer(inner: &Arc<Inner>, line: &str) -> Response {
    let res = serde_json::from_str::<Request>(line)
        .map_err(|e| format!("bad request: {e}"))
        .and_then(|r| Caller::parse(&r.caller).map(|c| (c, r)))
        .and_then(|(c, r)| call(inner, &c, &r.tool, &r.arguments));
    match res {
        Ok(v) => Response { result: Some(v), error: None },
        Err(e) => Response { result: None, error: Some(e) },
    }
}

fn serve_conn(inner: Arc<Inner>, stream: UnixStream) {
    let Ok(mut out) = stream.try_clone() else { return };
    for line in BufReader::new(stream).lines() {
        let Ok(line) = line else { return };
        if line.trim().is_empty() {
            continue;
        }
        let r = answer(&inner, &line);
        let mut bytes = serde_json::to_vec(&r).expect("serializable");
        bytes.push(b'\n');
        if out.write_all(&bytes).is_err() {
            return;
        }
    }
}

/// Listen on [`socket_path`] in the background. Refuses to take the socket over from another
/// running Docket on the same root.
pub fn serve(inner: Arc<Inner>) -> io::Result<PathBuf> {
    use std::os::unix::fs::PermissionsExt;
    let path = socket_path(&inner.store);
    let dir = path.parent().expect("socket has a folder");
    if dir.starts_with(&inner.store.root) {
        std::fs::create_dir_all(dir)?;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    }
    if UnixStream::connect(&path).is_ok() {
        return Err(io::Error::new(io::ErrorKind::AddrInUse, format!("another Docket is serving {}", path.display())));
    }
    let _ = std::fs::remove_file(&path);
    let listener = UnixListener::bind(&path)?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    std::thread::spawn(move || {
        for conn in listener.incoming() {
            let Ok(conn) = conn else { continue };
            let inner = inner.clone();
            std::thread::spawn(move || serve_conn(inner, conn));
        }
    });
    Ok(path)
}

// ---- Session config ---------------------------------------------------------

/// The `--mcp-config` file for a session: the shim, run from this binary.
pub fn config(exe: &Path, socket: &Path, caller: &Caller) -> Value {
    json!({
        "mcpServers": {
            SERVER: {
                "type": "stdio",
                "command": exe,
                "args": ["mcp", "--socket", socket, "--as", caller.id()],
            }
        }
    })
}

/// Write [`config`] to `path` for this running binary.
pub fn write_config(store: &Store, path: &Path, caller: &Caller) -> io::Result<()> {
    let exe = std::env::current_exe()?;
    let v = config(&exe, &socket_path(store), caller);
    crate::store::write_atomic(path, &serde_json::to_vec_pretty(&v).expect("serializable"))
}

/// Permission rules a session's settings need: every Docket tool runs without asking, except
/// deleting a source (Claude Code asks, in the app or on the phone through Remote Control).
pub fn allow_rules() -> Vec<String> {
    vec![format!("mcp__{SERVER}")]
}
pub fn ask_rules() -> Vec<String> {
    vec![format!("mcp__{SERVER}__delete_source")]
}

// ---- The shim (in the Claude session) -------------------------------------

/// Pass one tool call to the app.
fn forward(socket: &Path, caller: &Caller, tool: &str, args: &Value) -> Result<Value, String> {
    let mut s = UnixStream::connect(socket).map_err(|_| NOT_RUNNING.to_string())?;
    s.set_read_timeout(Some(Duration::from_secs(120))).ok();
    let req = Request { caller: caller.id(), tool: tool.into(), arguments: args.clone() };
    let mut bytes = serde_json::to_vec(&req).expect("serializable");
    bytes.push(b'\n');
    s.write_all(&bytes).map_err(|_| NOT_RUNNING.to_string())?;
    let mut line = String::new();
    BufReader::new(s).read_line(&mut line).map_err(|e| format!("no answer from Docket: {e}"))?;
    if line.is_empty() {
        return Err("Docket closed the connection without answering (did it just quit?)".into());
    }
    let r: Response = serde_json::from_str(&line).map_err(|e| format!("bad answer from Docket: {e}"))?;
    match (r.result, r.error) {
        (_, Some(e)) => Err(e),
        (Some(v), None) => Ok(v),
        (None, None) => Ok(Value::Null),
    }
}

fn rpc_ok(id: &Value, result: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "result": result })
}

fn rpc_err(id: &Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// Answer one MCP message; `None` for notifications. `forward` runs a tool call.
pub fn handle(caller: &Caller, msg: &Value, forward: &dyn Fn(&str, &Value) -> Result<Value, String>) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let params = msg.get("params").cloned().unwrap_or(Value::Null);
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    Some(match method {
        "initialize" => {
            // Tools work the same in every protocol version so far: take the client's.
            let version = params.get("protocolVersion").and_then(Value::as_str).unwrap_or("2025-06-18");
            rpc_ok(
                &id,
                json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": {} },
                    "serverInfo": { "name": SERVER, "version": env!("CARGO_PKG_VERSION") },
                    "instructions": caller.instructions(),
                }),
            )
        }
        "ping" => rpc_ok(&id, json!({})),
        "tools/list" => rpc_ok(&id, json!({ "tools": tools(caller) })),
        "tools/call" => {
            let Some(name) = params.get("name").and_then(Value::as_str) else {
                return Some(rpc_err(&id, -32602, "tools/call needs a `name`"));
            };
            let args = params.get("arguments").cloned().unwrap_or(json!({}));
            let (text, is_error) = match forward(name, &args) {
                Ok(v) => (serde_json::to_string_pretty(&v).expect("serializable"), false),
                Err(e) => (e, true),
            };
            rpc_ok(&id, json!({ "content": [{ "type": "text", "text": text }], "isError": is_error }))
        }
        _ => rpc_err(&id, -32601, &format!("unknown method `{method}`")),
    })
}

/// `docket mcp --socket <path> --as <caller>`: MCP over stdin and stdout. Returns the exit code.
pub fn shim_main(args: &[String]) -> i32 {
    let mut socket = None;
    let mut caller = None;
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--socket" => socket = it.next().map(PathBuf::from),
            "--as" => caller = it.next().map(|c| Caller::parse(c)),
            _ => {}
        }
    }
    let (Some(socket), Some(Ok(caller))) = (socket, caller) else {
        eprintln!("usage: docket mcp --socket <path> --as docket|item:<slug>");
        return 2;
    };
    let stdout = io::stdout();
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let out = match serde_json::from_str::<Value>(&line) {
            Ok(msg) => handle(&caller, &msg, &|t, a| forward(&socket, &caller, t, a)),
            Err(e) => Some(rpc_err(&Value::Null, -32700, &format!("parse error: {e}"))),
        };
        if let Some(out) = out {
            let mut o = stdout.lock();
            let _ = serde_json::to_writer(&mut o, &out);
            let _ = o.write_all(b"\n");
            let _ = o.flush();
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::Tools;
    use crate::docket::tests::sample_item;

    fn setup() -> (tempfile::TempDir, Arc<Inner>) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        // A source plugin that never needs to run: these tests only make and change sources.
        let dir = store.source_plugin_dir("fake");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("plugin.json"),
            r#"{"apiVersion":1,"id":"fake","name":"Fake","exec":"./missing","intervalSeconds":300,
                "config":[{"key":"repo","label":"Repository"},
                          {"key":"kind","label":"Kind","type":"choices","default":"pr","options":[{"value":"pr","label":"PR"},{"value":"issue","label":"Issue"}]}]}"#,
        )
        .unwrap();
        crate::docket::create(&store, "web").unwrap();
        crate::docket::create(&store, "ops").unwrap();
        for (slug, ws) in [("manual-aaaaaaaaaaaa", Some("web")), ("manual-bbbbbbbbbbbb", Some("web")), ("manual-cccccccccccc", Some("ops"))] {
            let mut i = sample_item(slug);
            i.docket = ws.map(|w| crate::store::DocketBinding { name: w.into(), cwd: store.docket_item_dir(w, slug), dirs: vec![] });
            store.write_item(&i).unwrap();
        }
        (t, Arc::new(Inner::new(store, Tools::current())))
    }

    fn names(c: &Caller) -> Vec<String> {
        tools(c).iter().map(|t| t["name"].as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn callers_parse_and_round_trip() {
        assert_eq!(Caller::parse("docket:web").unwrap(), Caller::Docket("web".into()));
        assert_eq!(Caller::parse(&Caller::Docket("web".into()).id()).unwrap(), Caller::Docket("web".into()));
        let c = Caller::parse("item:github-prs-0123456789ab").unwrap();
        assert_eq!(c, Caller::Item("github-prs-0123456789ab".into()));
        assert_eq!(Caller::parse(&c.id()).unwrap(), c);
        let c = Caller::parse("item:github-prs-0123456789ab:build").unwrap();
        assert_eq!(c, Caller::ItemAs("github-prs-0123456789ab".into(), crate::flow::Mode::Build));
        assert_eq!(Caller::parse(&c.id()).unwrap(), c);
        for bad in ["", "item:", "item:../x", "item:x:nope", "item::plan", "settings", "docket", "docket:", "docket:../x", "docket:Web"] {
            assert!(Caller::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn item_sessions_only_get_their_own_item() {
        let item = names(&Caller::Item("manual-aaaaaaaaaaaa".into()));
        assert_eq!(item, ["get_item", "tag_item", "set_item_status", "refresh_item", "get_threads", "reply_comment", "add_comment", "mark_posted"]);
        assert!(!item.iter().any(|t| t.contains("resolve")), "only the user resolves threads");
        for t in tools(&Caller::Item("x".into())) {
            assert!(t["inputSchema"]["properties"].get("slug").is_none(), "{t}");
        }
        let docket = names(&Caller::Docket("web".into()));
        assert!(docket.contains(&"create_source".to_string()) && docket.contains(&"add_workspace_plugin".to_string()));
        assert!(!docket.iter().any(|t| t.contains("dockets") || t == "create_docket"), "one docket only: {docket:?}");
    }

    #[test]
    fn item_tools_act_on_the_callers_item() {
        let (_t, inner) = setup();
        let me = Caller::Item("manual-aaaaaaaaaaaa".into());
        // A slug argument is ignored: the caller's item is the only one it can reach.
        let args = json!({ "slug": "manual-bbbbbbbbbbbb", "set": { "jira": "X-1" }, "remove": ["pr"] });
        let r = call(&inner, &me, "tag_item", &args).unwrap();
        assert_eq!(r["slug"], "manual-aaaaaaaaaaaa");
        let a = inner.store.read_item("manual-aaaaaaaaaaaa").unwrap().unwrap();
        assert_eq!(a.user_tags, Tags::from([("jira".into(), "X-1".into())]));
        assert_eq!(inner.store.read_item("manual-bbbbbbbbbbbb").unwrap().unwrap().user_tags["pr"], "7");

        let r = call(&inner, &me, "set_item_status", &json!({ "status": "todo" })).unwrap();
        assert_eq!((r["status"].as_str(), r["sourceState"].as_str()), (Some("todo"), Some("open")));
        call(&inner, &me, "set_item_status", &json!({ "status": "declined" })).unwrap();
        assert_eq!(inner.store.read_item("manual-aaaaaaaaaaaa").unwrap().unwrap().status, Status::Declined);
        assert_eq!(inner.store.read_item("manual-bbbbbbbbbbbb").unwrap().unwrap().status, Status::Triage, "not the other item");
        assert!(call(&inner, &me, "set_item_status", &json!({ "status": "closed" })).unwrap_err().contains("unknown status"));
        assert!(call(&inner, &me, "create_source", &json!({ "name": "x", "plugin": "fake" })).unwrap_err().contains("no tool"));
    }

    #[test]
    fn comment_tools_reach_only_the_callers_threads() {
        let (_t, inner) = setup();
        let (a, b) = ("manual-aaaaaaaaaaaa", "manual-bbbbbbbbbbbb");
        for s in [a, b] {
            crate::flow::start_plan(&inner.store, s).unwrap();
        }
        let theirs = crate::flow::add_comment(
            &inner.store,
            b,
            crate::flow::NewComment { doc: "plan.md".into(), quote: "x".into(), body: "why?".into(), ..Default::default() },
            crate::flow::Author::You,
        )
        .unwrap();
        let me = Caller::Item(a.into());
        let e = call(&inner, &me, "reply_comment", &json!({ "thread": theirs.id, "body": "hi" })).unwrap_err();
        assert!(e.contains("no thread"), "{e}");
        let t = call(&inner, &me, "add_comment", &json!({ "doc": "plan.md", "quote": "x", "body": "Is X right?" })).unwrap();
        assert_eq!((t["by"].as_str(), t["messages"][0]["state"].as_str()), (Some("claude"), Some("delivered")));
        let r = call(&inner, &me, "reply_comment", &json!({ "thread": t["id"], "body": "more" })).unwrap();
        assert_eq!(r["messages"].as_array().unwrap().len(), 2);
        assert!(call(&inner, &me, "resolve_thread", &json!({ "thread": t["id"] })).unwrap_err().contains("no tool"));
        let all = call(&inner, &me, "get_threads", &json!({})).unwrap();
        assert_eq!(all.as_array().unwrap().len(), 1, "its own item's threads only");
        assert_eq!(all[0]["messages"][1]["body"], "more");
        crate::flow::resolve(&inner.store, a, t["id"].as_str().unwrap()).unwrap();
        assert_eq!(call(&inner, &me, "get_threads", &json!({ "open": true })).unwrap(), json!([]));
        let e = call(&inner, &me, "refresh_item", &json!({})).unwrap_err();
        assert!(e.contains("no source `manual`"), "a failed fetch says why: {e}");
        assert_eq!(crate::flow::read_comments(&inner.store, b).threads[0].messages.len(), 1, "not the other item");
    }

    #[test]
    fn each_session_answers_threads_on_its_own_doc() {
        use crate::flow::{self, Author, Mode, NewComment};
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        flow::start_plan(&inner.store, slug).unwrap();
        let on_plan = flow::add_comment(
            &inner.store,
            slug,
            NewComment { doc: "plan.md".into(), quote: "x".into(), body: "why?".into(), ..Default::default() },
            Author::You,
        )
        .unwrap();
        let (plan, build) = (Caller::ItemAs(slug.into(), Mode::Plan), Caller::ItemAs(slug.into(), Mode::Build));
        let e = call(&inner, &build, "reply_comment", &json!({ "thread": on_plan.id, "body": "hi" })).unwrap_err();
        assert!(e.contains("another session"), "{e}");
        call(&inner, &plan, "reply_comment", &json!({ "thread": on_plan.id, "body": "because" })).unwrap();
        let e = call(&inner, &plan, "add_comment", &json!({ "doc": "artifact.md", "quote": "x", "body": "?" })).unwrap_err();
        assert!(e.contains("comments on plan.md"), "{e}");
        assert_eq!(names(&plan), names(&Caller::Item(slug.into())));

        // Someone else's pull request: the review session answers its threads and records the post.
        let mut i = inner.store.read_item(slug).unwrap().unwrap();
        i.payload = json!({ "prs": [{ "number": 8, "role": "reviewer" }] });
        inner.store.write_item(&i).unwrap();
        let pr = flow::pr_dir(&inner.store, slug, "8").unwrap();
        std::fs::create_dir_all(&pr).unwrap();
        std::fs::write(pr.join("changes.diff"), "diff --git a/a.rs b/a.rs\n@@ -1,2 +1,3 @@\n a\n b\n+x\n").unwrap();
        let line = json!({ "path": "a.rs", "side": "new", "line": 3 });
        let review = Caller::ItemAs(slug.into(), Mode::Review);
        let on_diff: flow::Thread = serde_json::from_value(
            call(&inner, &review, "add_comment", &json!({ "doc": "changes.diff", "pr": "8", "line": line, "quote": "x", "body": "?" })).unwrap(),
        )
        .unwrap();
        assert!(call(&inner, &build, "reply_comment", &json!({ "thread": on_diff.id, "body": "hi" })).unwrap_err().contains("another session"));
        call(&inner, &review, "reply_comment", &json!({ "thread": on_diff.id, "body": "ok" })).unwrap();
        assert!(call(&inner, &build, "add_comment", &json!({ "doc": "changes.diff", "pr": "8", "line": line, "quote": "x", "body": "?" })).is_err());
        let p = call(&inner, &review, "mark_posted", &json!({ "threads": [on_diff.id], "url": "https://x/r/1" })).unwrap();
        assert_eq!(p[0]["posted"], "https://x/r/1");
    }

    #[test]
    fn concurrent_tagging_keeps_every_tag() {
        let (_t, inner) = setup();
        let threads: Vec<_> = (0..4)
            .map(|n| {
                let inner = inner.clone();
                std::thread::spawn(move || {
                    let me = Caller::Item("manual-aaaaaaaaaaaa".into());
                    for i in 0..25 {
                        call(&inner, &me, "tag_item", &json!({ "set": { format!("t{n}-{i}"): "x" } })).unwrap();
                    }
                })
            })
            .collect();
        for t in threads {
            t.join().unwrap();
        }
        let r = inner.store.read_item("manual-aaaaaaaaaaaa").unwrap().unwrap();
        assert_eq!(r.user_tags.len(), 1 + 100, "lost updates: {:?}", r.user_tags.keys());
    }

    #[test]
    fn list_items_filters() {
        let (_t, inner) = setup();
        let web = Caller::Docket("web".into());
        inner.set_status("manual-bbbbbbbbbbbb", Status::Done).unwrap();
        let active = call(&inner, &web, "list_items", &json!({})).unwrap();
        assert_eq!(active.as_array().unwrap().len(), 1, "done is not active");
        assert!(active[0].get("payload").is_none());
        assert_eq!((active[0]["slug"].as_str(), active[0]["docket"].as_str()), (Some("manual-aaaaaaaaaaaa"), Some("web")));
        assert_eq!(active[0]["status"], "triage");
        let done = call(&inner, &web, "list_items", &json!({ "status": "done" })).unwrap();
        assert_eq!(done[0]["slug"], "manual-bbbbbbbbbbbb");
        let all = call(&inner, &web, "list_items", &json!({ "status": "all", "tag": "pr=7" })).unwrap();
        assert_eq!(all.as_array().unwrap().len(), 2, "ops's item is not listed");
        let none = call(&inner, &web, "list_items", &json!({ "status": "all", "tag": "pr=8" })).unwrap();
        assert!(none.as_array().unwrap().is_empty());
        let closed = call(&inner, &web, "list_items", &json!({ "status": "all", "sourceState": "closed" })).unwrap();
        assert!(closed.as_array().unwrap().is_empty());
    }

    #[test]
    fn a_docket_session_only_reaches_its_own_docket() {
        let (_t, inner) = setup();
        let web = Caller::Docket("web".into());
        let other = json!({ "slug": "manual-cccccccccccc", "set": { "x": "y" } });
        assert!(call(&inner, &web, "tag_item", &other).unwrap_err().contains("no item `manual-cccccccccccc` in docket `web`"));
        assert!(call(&inner, &web, "get_item", &json!({ "slug": "manual-cccccccccccc" })).is_err());
        assert!(call(&inner, &web, "set_item_status", &json!({ "slug": "manual-cccccccccccc", "status": "done" })).is_err());
        assert!(inner.store.read_item("manual-cccccccccccc").unwrap().unwrap().user_tags.get("x").is_none());
        call(&inner, &web, "tag_item", &json!({ "slug": "manual-aaaaaaaaaaaa", "set": { "x": "y" } })).unwrap();
        assert_eq!(call(&inner, &web, "get_docket", &json!({})).unwrap()["name"], "web");

        inner.store.enable(PluginKind::Source, "fake").unwrap();
        let ops = Caller::Docket("ops".into());
        call(&inner, &ops, "create_source", &json!({ "name": "prs", "plugin": "fake", "config": { "repo": "o/n" } })).unwrap();
        assert!(call(&inner, &web, "list_sources", &json!({})).unwrap().as_array().unwrap().is_empty());
        assert!(call(&inner, &web, "delete_source", &json!({ "name": "prs" })).unwrap_err().contains("no source"));
        assert!(inner.store.read_source("ops", "prs").unwrap().is_some());
    }

    #[test]
    fn sources_are_checked_against_their_plugin() {
        let (_t, inner) = setup();
        let d = Caller::Docket("web".into());
        let make = json!({ "name": "prs", "plugin": "fake", "config": { "repo": "o/n" } });
        assert!(call(&inner, &d, "create_source", &make).unwrap_err().contains("not enabled"));
        inner.store.enable(PluginKind::Source, "fake").unwrap();
        let r = call(&inner, &d, "create_source", &make).unwrap();
        assert_eq!(r["config"]["kind"], "pr", "defaults filled in");
        assert!(call(&inner, &d, "create_source", &make).unwrap_err().contains("already exists"));
        let listed = call(&inner, &d, "list_sources", &json!({})).unwrap();
        assert_eq!((listed[0]["docket"].as_str(), listed[0]["name"].as_str()), (Some("web"), Some("prs")));

        let bad = call(&inner, &d, "update_source", &json!({ "name": "prs", "config": { "kind": "nope" } }));
        assert!(bad.unwrap_err().contains("nope"));
        assert_eq!(inner.store.read_source("web", "prs").unwrap().unwrap().config["kind"], "pr", "a bad change writes nothing");
        call(&inner, &d, "update_source", &json!({ "name": "prs", "config": { "kind": "issue" } })).unwrap();
        let s = inner.store.read_source("web", "prs").unwrap().unwrap();
        assert_eq!((s.config["repo"].as_str(), s.config["kind"].as_str()), ("o/n", "issue"));

        call(&inner, &d, "set_source_paused", &json!({ "name": "prs", "paused": true })).unwrap();
        assert!(inner.store.read_source("web", "prs").unwrap().unwrap().paused);
        call(&inner, &d, "delete_source", &json!({ "name": "prs" })).unwrap();
        assert!(inner.store.read_source("web", "prs").unwrap().is_none());
    }

    #[test]
    fn protocol() {
        let me = Caller::Item("manual-aaaaaaaaaaaa".into());
        let fwd = |t: &str, a: &Value| -> Result<Value, String> {
            if t == "boom" { Err("nope".into()) } else { Ok(json!({ "tool": t, "args": a })) }
        };
        let init = handle(&me, &json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-11-25" } }), &fwd).unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-11-25");
        assert!(init["result"]["capabilities"]["tools"].is_object());
        assert!(handle(&me, &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }), &fwd).is_none());
        let list = handle(&me, &json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }), &fwd).unwrap();
        assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 8);
        let ok = handle(&me, &json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "get_item" } }), &fwd).unwrap();
        assert_eq!(ok["result"]["isError"], false);
        assert!(ok["result"]["content"][0]["text"].as_str().unwrap().contains("get_item"));
        let bad = handle(&me, &json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "boom" } }), &fwd).unwrap();
        assert_eq!((bad["result"]["isError"].clone(), bad["result"]["content"][0]["text"].clone()), (json!(true), json!("nope")));
        let unknown = handle(&me, &json!({ "jsonrpc": "2.0", "id": 5, "method": "resources/list" }), &fwd).unwrap();
        assert_eq!(unknown["error"]["code"], -32601);
    }

    #[test]
    fn over_the_socket() {
        let (_t, inner) = setup();
        let socket = socket_path(&inner.store);
        let me = Caller::Item("manual-aaaaaaaaaaaa".into());
        assert_eq!(forward(&socket, &me, "get_item", &json!({})).unwrap_err(), NOT_RUNNING);

        assert_eq!(serve(inner.clone()).unwrap(), socket);
        assert!(serve(inner.clone()).is_err(), "a second server must not steal the socket");
        let r = forward(&socket, &me, "tag_item", &json!({ "set": { "jira": "X-2" } })).unwrap();
        assert_eq!(r["tags"]["jira"], "X-2");
        assert!(forward(&socket, &me, "delete_source", &json!({ "name": "x" })).unwrap_err().contains("no tool"));
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&socket).unwrap().permissions().mode() & 0o777, 0o600);
    }

    #[test]
    fn long_roots_get_a_short_socket() {
        let short = Store::new("/tmp/dk");
        assert_eq!(socket_path(&short), PathBuf::from("/tmp/dk/run/mcp.sock"));
        let long = Store::new(format!("/Users/someone/{}/.docket-dev", "deep/".repeat(20)));
        let p = socket_path(&long);
        assert!(p.as_os_str().len() < 104 && p.to_string_lossy().ends_with(".sock"), "{}", p.display());
        assert_eq!(p, socket_path(&long), "stable, so session configs stay valid");
    }

    /// Live: the real `claude` CLI starts the shim (the built `docket` binary) from an
    /// `--mcp-config` and tags an item through it. Needs `cargo build` first and spends a few
    /// tokens. Run with `cargo test --lib -- --ignored live_claude`.
    #[test]
    #[ignore]
    fn live_claude_uses_the_tools() {
        let (_t, inner) = setup();
        serve(inner.clone()).unwrap();
        let exe = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/debug/docket");
        assert!(exe.exists(), "run `cargo build` first");
        let cfg = inner.store.root.join("mcp.json");
        let me = Caller::Item("manual-aaaaaaaaaaaa".into());
        std::fs::write(&cfg, serde_json::to_vec(&config(&exe, &socket_path(&inner.store), &me)).unwrap()).unwrap();
        let out = std::process::Command::new("claude")
            .current_dir(&inner.store.root)
            .args(["-p", "Use the docket tag_item tool to set the tag reviewed=yes on this item, then reply DONE."])
            .args(["--mcp-config", cfg.to_str().unwrap(), "--strict-mcp-config", "--allowedTools", "mcp__docket"])
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(out.status.success(), "{text}\n{}", String::from_utf8_lossy(&out.stderr));
        let r = inner.store.read_item("manual-aaaaaaaaaaaa").unwrap().unwrap();
        assert_eq!(r.user_tags.get("reviewed").map(String::as_str), Some("yes"), "claude said: {text}");
    }

    #[test]
    fn config_runs_the_shim() {
        let v = config(Path::new("/A/docket"), Path::new("/r/run/mcp.sock"), &Caller::Docket("web".into()));
        let s = &v["mcpServers"]["docket"];
        assert_eq!(s["command"], "/A/docket");
        assert_eq!(s["args"], json!(["mcp", "--socket", "/r/run/mcp.sock", "--as", "docket:web"]));
    }
}
