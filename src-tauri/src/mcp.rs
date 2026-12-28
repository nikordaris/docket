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
//! The caller decides which tools a session gets: the orchestrator gets every docket and the app,
//! an item session only its own item. The socket is only reachable by this user (0600, in a 0700
//! folder), but any of this user's processes could claim any caller, so roles keep honest sessions
//! on their own work; they are not a security boundary.
//!
//! # Wiring
//!
//! The app listens on `~/.docket/run/mcp.sock`. Each session starts with `--mcp-config` pointing at
//! a config Docket writes (`sessions/orchestrator.mcp.json`, `items/<slug>/mcp.json`) that runs
//! the shim. While a shim runs it holds a lock on a file in `run/mcp.shims/` (next to the socket),
//! so the app can tell whether a session's tools are connected ([`connected`]): Claude doesn't
//! restart an MCP server that exits. Nothing goes in the user's global Claude config. Session settings keep `item.json`,
//! `sources.json`, `docket.json` and the item doc read-only, so changes go through the tools. Notes
//! are still edited as files.
//!
//! # Tools by caller
//!
//! - `orchestrator` (see `orchestrator.rs`): every docket's items, sources and workspace plugins,
//!   each tool naming its `docket`; `list_dockets` and `create_docket`; the app's settings;
//!   `get_focus` (the docket shown and the item selected, which the app reports with `set_focus`);
//!   and `message_item` and `ask_settings_session`, which type a message into the item's session
//!   or the Settings session. It has no item doc or comment tools: item work isn't its job.
//! - `item:<slug>`: `get_item`, `tag_item` and `set_item_status` for its own item; `read_doc`,
//!   `edit_doc` and `write_doc` for its item doc and, with `doc: "plan"`, its plan (`plan.md`), each
//!   change a version by Claude (see `itemdoc.rs`); and `reply_comment` and `add_comment` on their
//!   threads. It can't resolve threads; the user
//!   does. As the item's worker: `list_agents` (the docket's agents and their start policy),
//!   `propose_plan` (the worker plan, which waits for the user's approval; see `tasks.rs`),
//!   `start_agent` (a task of the approved plan by its id, or research outside it, checked against
//!   `worker.md`; see `session::start_task`), `list_tasks`, `message_agent` and `stop_agent`. Sessions from before one session per item
//!   call as `item:<slug>:<plan|build>`, which is the same caller.
//! - `task:<slug>:<id>`: a worker task's session (`tasks.rs`): `get_item` and `read_doc` for its
//!   item, and `report_task` for its own task only. Its first `done` is queued for the worker
//!   (the item's outbox), so the worker picks up the result without polling `list_tasks`.
//!
//! `delete_source` and `set_app_settings` ask first. If the app isn't running, calls fail with a message saying so, and
//! the session keeps going.
//!
//! # Testing
//!
//! `cargo test --lib -- --ignored live_claude` (after `cargo build`) has the real `claude` CLI tag
//! an item through the shim.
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
    /// The app-wide session: every docket and the app.
    Orchestrator,
    /// An item's session, its worker: that item only, and the agents it starts.
    Item(String),
    /// A worker task's session (item, task id): reads its item and reports on its task.
    Task(String, String),
}

impl Caller {
    pub fn parse(s: &str) -> Result<Self, String> {
        if s == "orchestrator" {
            return Ok(Caller::Orchestrator);
        }
        match s.split_once(':') {
            Some(("task", rest)) => match rest.rsplit_once(':') {
                Some((slug, id)) if crate::tasks::valid_id(id) => check_slug(slug).map(|_| Caller::Task(slug.into(), id.into())),
                _ => Err(format!("unknown caller `{s}`")),
            },
            Some(("item", rest)) => match rest.rsplit_once(':') {
                // One of the two sessions items had before.
                Some((slug, "plan" | "build")) => check_slug(slug).map(|_| Caller::Item(slug.into())),
                Some(_) => Err(format!("unknown caller `{s}`")),
                None => check_slug(rest).map(|_| Caller::Item(rest.into())),
            },
            _ => Err(format!("unknown caller `{s}`")),
        }
    }

    pub fn id(&self) -> String {
        match self {
            Caller::Orchestrator => "orchestrator".into(),
            Caller::Item(s) => format!("item:{s}"),
            Caller::Task(s, id) => format!("task:{s}:{id}"),
        }
    }

    fn instructions(&self) -> &'static str {
        match self {
            Caller::Orchestrator => {
                "Change dockets, their items, sources and workspace plugins, and the app's settings with these tools, \
                 not by editing their JSON files: the tools check each change, take the same locks as the app and sync, \
                 and the app shows the result right away. Tools on a docket take its name. Read the files freely. \
                 get_focus says what the user is looking at."
            }
            Caller::Item(_) => {
                "Tag this work item and keep its Docket status current with these tools, not by editing item.json. \
                 Change the plan (plan.md, doc \"plan\") and the item doc (doc.md) only with edit_doc or write_doc: each \
                 change is a version. item.md is the source's copy; agents keep notes in notes/. Answer the user's comment \
                 threads with reply_comment, and ask with add_comment; comments.json is Docket's. Write the plan, then \
                 propose its worker tasks with propose_plan; once the user approves it, start them with start_agent (list_agents says which agents \
                 the docket has), and follow them with list_tasks, message_agent and stop_agent."
            }
            Caller::Task(..) => {
                "You run one worker task of a Docket item. Read the item with get_item, and its plan and item doc with \
                 read_doc (doc \"plan\" for the plan). \
                 Report on your task with report_task: a short summary when something changes, and state done when \
                 you finish."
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
        Caller::Item(_) => vec![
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
                "read_doc",
                "The item doc, or the plan with `doc: \"plan\"`, as it is now: its text, and the id of its latest \
                 version. You and the user share both.",
                obj(json!({ "doc": doc_prop() }), &[]),
            ),
            tool(
                "edit_doc",
                "Replace a passage of the item doc (or the plan, `doc: \"plan\"`). `old` must be the exact text, found once \
                 unless `all` is set; read the doc again first, since the user edits it too. The change is recorded as a \
                 version by you, with `summary`.",
                obj(
                    json!({
                        "doc": doc_prop(),
                        "old": { "type": "string", "description": "The exact text to replace." },
                        "new": { "type": "string", "description": "What replaces it." },
                        "all": { "type": "boolean", "description": "Replace every occurrence." },
                        "summary": { "type": "string", "description": "What changed, in a few words." },
                    }),
                    &["old", "new", "summary"],
                ),
            ),
            tool(
                "write_doc",
                "Replace the whole item doc (or the plan, `doc: \"plan\"`) with `text`. Prefer edit_doc for a change to part \
                 of it. The change is recorded as a version by you, with `summary`.",
                obj(
                    json!({ "doc": doc_prop(), "text": { "type": "string" }, "summary": { "type": "string", "description": "What changed, in a few words." } }),
                    &["text", "summary"],
                ),
            ),
            tool(
                "reply_comment",
                "Reply in one of the user's comment threads on the item doc or the plan (the thread id comes with their comments). \
                 Always reply, even when you change nothing; change the doc or the code only if you agree or the user \
                 asks. You can't resolve threads; the user does.",
                obj(json!({ "thread": { "type": "string" }, "body": { "type": "string" } }), &["thread", "body"]),
            ),
            tool(
                "add_comment",
                "Start a thread on the item doc (or the plan, `doc: \"plan\"`), attached to a passage of it. Use kind `question` only for a real product \
                 or design preference, with `pick`: what you would choose and why. Then keep working on whatever doesn't \
                 depend on the answer.",
                obj(
                    json!({
                        "doc": doc_prop(),
                        "quote": { "type": "string", "description": "The exact text of the passage, as it is in the doc." },
                        "heading": { "type": "string", "description": "The heading above the passage." },
                        "body": { "type": "string" },
                        "kind": { "type": "string", "enum": ["comment", "question"] },
                        "pick": { "type": "string" },
                    }),
                    &["quote", "body"],
                ),
            ),
            tool(
                "list_agents",
                "The agents this item's docket has: each one's name, what it's for, and whether you may start it on your \
                 own (`auto`), only once the user approves (`approve`, they're asked when you call start_agent), or not \
                 at all (`not-allowed`).",
                obj(json!({}), &[]),
            ),
            tool(
                "propose_plan",
                "Propose the worker plan: the worker tasks that do the item's work, each with a short title, a sentence or two on what it does and why, the agent that runs it, \
                 complete instructions (the agent sees only these and the item), the item's criteria it answers for, and \
                 the tasks it waits for. Keep tasks few: one build task for the whole change (its steps in its instructions), not a chain of them. It replaces the tasks planned so far (started ones stay) and waits for the user, \
                 who sees it in Docket as a graph under the plan doc (write_doc with doc \"plan\"), may edit it, and \
                 approves it by submitting the plan.",
                obj(
                    json!({
                        "tasks": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "id": { "type": "string", "description": "t1, t2, …: new ids, not those of tasks already started." },
                                    "title": { "type": "string", "description": "A few words saying what the task does, shown on its card." },
                                    "description": { "type": "string", "description": "One or two plain sentences for the user: what the task does and why, shown under its title. Not the instructions." },
                                    "agent": { "type": "string", "description": "The agent's name, from list_agents." },
                                    "instructions": { "type": "string" },
                                    "criteria": { "type": "array", "items": { "type": "string" } },
                                    "dependsOn": { "type": "array", "items": { "type": "string" }, "description": "Ids of the tasks this one waits for." },
                                },
                                "required": ["id", "title", "description", "agent", "instructions"],
                            },
                        },
                    }),
                    &["tasks"],
                ),
            ),
            tool(
                "start_agent",
                "Start a worker task: a session of one of the docket's agents, in the item's workspace. Give `task` to \
                 start a task of the approved worker plan. Without it, give `agent` and `instructions` to start research \
                 outside the plan: only agents that change no workspace start that way. Returns the task, with its id.",
                obj(
                    json!({
                        "task": { "type": "string", "description": "A planned task's id, once the plan is approved." },
                        "agent": { "type": "string", "description": "Outside the plan: the agent's name, from list_agents." },
                        "instructions": { "type": "string", "description": "Outside the plan: what this task is to do. The agent sees only this and the item." },
                        "criteria": { "type": "array", "items": { "type": "string" }, "description": "Outside the plan: the item's criteria this task answers for." },
                    }),
                    &[],
                ),
            ),
            tool(
                "list_tasks",
                "The worker plan's version and whether the user approved it, and the item's worker tasks: each one's id, \
                 agent, instructions, criteria, the tasks it waits for, state (planned, running, done, stopped), the \
                 agent's latest summary, and its session's status now (working, idle, blocked on a dialog, or not running).",
                obj(json!({}), &[]),
            ),
            tool(
                "message_agent",
                "Send a message to a worker task's session, typed in as if from the user.",
                obj(json!({ "task": { "type": "string", "description": "The task id, such as t1." }, "text": { "type": "string" } }), &["task", "text"]),
            ),
            tool(
                "stop_agent",
                "End a worker task's session. Its record stays, as stopped unless it said it was done.",
                obj(json!({ "task": { "type": "string", "description": "The task id, such as t1." } }), &["task"]),
            ),
        ],
        Caller::Task(..) => vec![
            tool(
                "get_item",
                "This work item's record: title, source, Docket status, whether the source still has it open, tags and docket.",
                obj(json!({}), &[]),
            ),
            tool("read_doc", "The item doc as it is now: its text, and the id of its latest version.", obj(json!({}), &[])),
            tool(
                "report_task",
                "Report on your worker task for the item's worker: a short summary of where you are, or with state `done`, \
                 what you did and the evidence for each criterion.",
                obj(
                    json!({
                        "summary": { "type": "string" },
                        "state": { "type": "string", "enum": ["running", "done"], "description": "running (the default) or done." },
                    }),
                    &["summary"],
                ),
            ),
        ],
        Caller::Orchestrator => {
            let name = json!({ "type": "string", "description": "Lowercase letters, digits and dashes; starts with a letter; up to 32." });
            let kind = json!({ "type": "string", "enum": ["source", "workspace"] });
            let docket = json!({ "type": "string", "description": "The docket's name, from list_dockets." });
            // Tools that act on one docket take it as `docket`.
            let on_docket = |props: Value, required: &[&str]| {
                let mut p = props;
                p["docket"] = docket.clone();
                let mut r = vec!["docket"];
                r.extend_from_slice(required);
                obj(p, &r)
            };
            vec![
                tool(
                    "get_focus",
                    "What the user is looking at in Docket now: the docket shown (null for all dockets) and the item \
                     selected (null when none), with its summary.",
                    obj(json!({}), &[]),
                ),
                tool("list_dockets", "Every docket, with its workspace plugin instances.", obj(json!({}), &[])),
                tool("create_docket", "Make an empty docket.", obj(json!({ "name": name.clone() }), &["name"])),
                tool("get_docket", "A docket and its workspace plugin instances, with status and errors.", on_docket(json!({}), &[])),
                tool(
                    "list_items",
                    "A docket's items, newest first, without their payloads.",
                    on_docket(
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
                tool("get_item", "One of a docket's items, payload included.", on_docket(json!({ "slug": slug }), &["slug"])),
                tool(
                    "tag_item",
                    "Add, change or remove an item's user tags. Tags not named are left alone.",
                    on_docket(tag_props(true), &["slug"]),
                ),
                tool(
                    "set_item_status",
                    "Set an item's Docket status. Use it to triage new items (todo or declined) and to settle items the \
                     source has closed, as the user decides.",
                    on_docket(json!({ "slug": slug, "status": status }), &["slug", "status"]),
                ),
                tool(
                    "message_item",
                    "Type a message into an item's own Claude session, which does the item's work. Only when the user \
                     asks. Fails if the session isn't running (the user starts it from the item) or is waiting on a \
                     dialog.",
                    on_docket(json!({ "slug": slug, "text": { "type": "string" } }), &["slug", "text"]),
                ),
                tool(
                    "list_sources",
                    "The sources that fill a docket, with whether their plugin is ready and their last sync error.",
                    on_docket(json!({}), &[]),
                ),
                tool(
                    "list_plugins",
                    "Installed plugins of one kind: whether each is enabled and the config keys it takes.",
                    obj(json!({ "kind": kind }), &["kind"]),
                ),
                tool(
                    "create_source",
                    "Add a source to a docket from an enabled source plugin; it syncs right away. Names are unique \
                     within the docket. Config keys come from list_plugins.",
                    on_docket(
                        json!({ "name": name.clone(), "plugin": { "type": "string" }, "config": string_map("Settings, key to value.") }),
                        &["name", "plugin"],
                    ),
                ),
                tool(
                    "update_source",
                    "Change some of a source's settings. Keys not named keep their values; the result is checked against the plugin.",
                    on_docket(json!({ "name": { "type": "string" }, "config": string_map("Settings to change.") }), &["name", "config"]),
                ),
                tool(
                    "set_source_paused",
                    "Pause a source (it stops syncing; its items stay) or resume it.",
                    on_docket(json!({ "name": { "type": "string" }, "paused": { "type": "boolean" } }), &["name", "paused"]),
                ),
                tool(
                    "delete_source",
                    "Delete a source. Its items still in triage are deleted with it; the rest stay in the docket, detached from the source (their source becomes `<name> (removed)`) so nothing syncs them.",
                    on_docket(json!({ "name": { "type": "string" } }), &["name"]),
                ),
                tool(
                    "add_workspace_plugin",
                    "Add an enabled workspace plugin to a docket (a git clone, for example). Returns once it is \
                     recorded; the plugin's setup runs in the background, so check get_docket for `ready` or `error`.",
                    on_docket(
                        json!({
                            "name": name,
                            "plugin": { "type": "string" },
                            "config": string_map("Settings, key to value. Keys come from list_plugins."),
                        }),
                        &["name", "plugin"],
                    ),
                ),
                tool(
                    "get_app_settings",
                    "The app's settings: `tools` (program name to path; a missing one is looked up on PATH) and \
                     `extraPath` (folders put before the login shell's PATH).",
                    obj(json!({}), &[]),
                ),
                tool(
                    "set_app_settings",
                    "Replace the app's settings, as get_app_settings returns them. Programs started from now on use them.",
                    obj(
                        json!({
                            "tools": string_map("Program name to path."),
                            "extraPath": { "type": "array", "items": { "type": "string" } },
                        }),
                        &["tools", "extraPath"],
                    ),
                ),
                tool(
                    "ask_settings_session",
                    "Pass a request to write or change a plugin to Docket's Settings session, starting it if needed. The \
                     user follows it on the Settings page and enables the plugin there.",
                    obj(json!({ "text": { "type": "string" } }), &["text"]),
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

/// What the user is looking at, as the app last reported it.
fn get_focus(inner: &Inner) -> Result<Value, String> {
    let f = inner.focus();
    let item = match &f.item {
        Some(s) => inner.store.read_item(s).map_err(|e| e.to_string())?.as_ref().map(ItemSummary::from),
        None => None,
    };
    Ok(json!({ "docket": f.docket, "item": item }))
}

/// Type `text` into item `slug`'s session, if it's running.
pub fn message_item(herdr: &dyn crate::session::Herdr, slug: &str, text: &str) -> Result<(), String> {
    let agent = crate::session::agent_name(slug);
    herdr.ensure_server()?;
    if !herdr.agent_alive(&agent) {
        return Err(format!("item `{slug}` has no running session; the user starts it from the item in Docket"));
    }
    herdr.prompt(&agent, text).map_err(|e| refused(&e, "the item's worker is waiting on a dialog; ask the user to answer it: selecting the item shows its worker in the Claude panel"))
}

/// The docket's agents for item `slug`'s worker, each with its start policy.
pub fn list_agents(store: &Store, slug: &str) -> Result<Value, String> {
    let item = store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    let docket = item.docket.map(|b| b.name);
    let worker = crate::worker::load(store, docket.as_deref())?;
    let names = match &docket {
        Some(d) => crate::agent::names(store, d),
        None => crate::agent::DEFAULTS.iter().map(|(n, ..)| n.to_string()).collect(),
    };
    let agents: Vec<Value> = names
        .iter()
        .map(|n| match crate::agent::load(store, docket.as_deref(), n) {
            Ok(a) => json!({ "name": n, "description": a.description, "start": worker.start(n) }),
            Err(e) => json!({ "name": n, "error": e, "start": worker.start(n) }),
        })
        .collect();
    Ok(json!({ "agents": agents }))
}

/// What `start_agent` was asked to start: a plan task by `task`, or `agent` with `instructions`.
fn start_arg(args: &Value) -> Result<crate::session::NewTask, String> {
    match opt_str(args, "task") {
        Some(id) => {
            if args.get("agent").is_some_and(|a| !a.is_null()) || args.get("instructions").is_some_and(|a| !a.is_null()) {
                return Err("give a plan task's `task` id alone: its agent and instructions are in the plan".into());
            }
            Ok(crate::session::NewTask::Planned(id))
        }
        None => Ok(crate::session::NewTask::AdHoc {
            agent: str_arg(args, "agent")?,
            instructions: str_arg(args, "instructions")?,
            criteria: list_arg(args, "criteria")?,
        }),
    }
}

/// The names of item `slug`'s docket's agents.
pub fn agent_names(store: &Store, slug: &str) -> Result<Vec<String>, String> {
    let item = store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    Ok(match item.docket.map(|b| b.name) {
        Some(d) => crate::agent::names(store, &d),
        None => crate::agent::DEFAULTS.iter().map(|(n, ..)| n.to_string()).collect(),
    })
}

/// The `doc` a doc tool works on: the item doc (the default) or the plan.
fn doc_arg(args: &Value) -> Result<&'static str, String> {
    match args.get("doc").and_then(Value::as_str) {
        None | Some("item") => Ok(crate::itemdoc::DOC),
        Some("plan") => Ok(crate::itemdoc::PLAN),
        Some(d) => Err(format!("no doc `{d}`: \"item\" or \"plan\"")),
    }
}

fn doc_prop() -> Value {
    json!({ "type": "string", "enum": ["item", "plan"], "description": "The item doc (the default) or the plan." })
}

/// The worker proposes its plan: it replaces the planned tasks, as a new version by Claude that
/// waits for the user's approval (see `tasks.rs`).
pub fn propose_plan(store: &Store, slug: &str, args: &Value) -> Result<Value, String> {
    let plan: Vec<crate::tasks::PlannedTask> =
        serde_json::from_value(args.get("tasks").cloned().unwrap_or(Value::Null)).map_err(|e| format!("`tasks`: {e}"))?;
    let t = crate::tasks::set_plan(store, slug, plan, crate::flow::Author::Claude, &agent_names(store, slug)?)?;
    Ok(json!({
        "plan": t.plan,
        "note": if t.plan.is_approved() {
            "The plan is unchanged and approved: start its tasks with start_agent and their ids."
        } else {
            "The plan waits for the user: they see it in Docket, can edit it, and approve it by submitting it. Tell them \
             it's ready, and start its tasks with start_agent once it's approved (you'll be told)."
        },
    }))
}

/// Item `slug`'s worker tasks, each with its session's Herdr status now.
pub fn list_tasks(store: &Store, herdr: &dyn crate::session::Herdr, slug: &str) -> Result<Value, String> {
    let statuses: std::collections::HashMap<String, String> = herdr.agent_statuses().unwrap_or_default().into_iter().collect();
    let all = crate::tasks::read(store, slug);
    let tasks: Vec<Value> = all
        .tasks
        .into_iter()
        .map(|t| {
            let status = statuses.get(&crate::session::task_agent(slug, &t.id)).cloned().unwrap_or_else(|| "not running".into());
            let mut v = serde_json::to_value(&t).unwrap_or_default();
            v["session"] = json!(status);
            v
        })
        .collect();
    Ok(json!({ "plan": { "version": all.plan.version, "approved": all.plan.is_approved() }, "tasks": tasks }))
}

/// Type `text` into worker task `id`'s session.
pub fn message_agent(store: &Store, herdr: &dyn crate::session::Herdr, slug: &str, id: &str, text: &str) -> Result<(), String> {
    if !crate::tasks::read(store, slug).tasks.iter().any(|t| t.id == id) {
        return Err(format!("no task `{id}`"));
    }
    let agent = crate::session::task_agent(slug, id);
    herdr.ensure_server()?;
    if !herdr.agent_alive(&agent) {
        return Err(format!("task `{id}` has no running session; start a new task for more work"));
    }
    herdr.prompt(&agent, text).map_err(|e| refused(&e, "the task's session is waiting on a dialog; ask the user to answer it: they can open it from the item's sessions"))
}

/// Worker task `id` reports: its summary, and `done` when it finished. The first `done` goes to
/// the item's worker too, through its outbox (see `delivery.rs`): the worker doesn't watch
/// `tasks.json`, and without it would sit idle with the item doc out of date.
pub fn report_task(store: &Store, slug: &str, id: &str, summary: &str, state: Option<&str>) -> Result<Value, String> {
    use crate::tasks::State;
    let state = match state.map(State::parse).transpose()? {
        Some(State::Stopped) => return Err("a task can't stop itself; report done, or the worker stops it".into()),
        s => s.unwrap_or(State::Running),
    };
    let mut was_done = false;
    let task = crate::tasks::update(store, slug, id, |t| {
        was_done = t.state == State::Done;
        t.summary = summary.to_string();
        t.state = state;
    })?;
    if state == State::Done && !was_done {
        crate::flow::enqueue_prompt(store, slug, task_done(&task))?;
    }
    to_value(task)
}

/// What the worker is told when a task finishes.
fn task_done(t: &crate::tasks::Task) -> String {
    format!(
        "Worker task {} ({}) is done. Its report:\n\n{}\n\nUpdate the item doc with what it found, then decide what's next: \
         start the next agent, or tell the user what needs them.",
        t.id, t.agent, t.summary
    )
}

/// Type `text` into the Settings session, starting it if it isn't running.
pub fn ask_settings_session(store: &Store, herdr: &dyn crate::session::Herdr, text: &str) -> Result<String, String> {
    let agent = crate::settings_session::open_locked(store, herdr)?;
    herdr.prompt(&agent, text).map_err(|e| refused(&e, "the Settings session is waiting on a dialog; ask the user to answer it on the Settings page"))?;
    Ok(agent)
}

/// Herdr's refusal to type into a session on a dialog, said for the orchestrator.
fn refused(e: &str, blocked: &str) -> String {
    if e.contains("agent_blocked") { blocked.to_string() } else { e.to_string() }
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
    // The orchestrator names the docket a tool acts on; it must exist. Item sessions have no
    // docket tools, so they never reach this.
    let docket = || match caller {
        Caller::Orchestrator => {
            let d = str_arg(args, "docket")?;
            if !crate::docket::valid_name(&d) || inner.store.read_docket(&d).map_err(|e| e.to_string())?.is_none() {
                return Err(format!("no docket `{d}`"));
            }
            Ok(d)
        }
        Caller::Item(_) | Caller::Task(..) => Err("no docket for this session".to_string()),
    };
    // An item session's tools act on its own item; the orchestrator names an item of the docket.
    let slug = || match caller {
        Caller::Item(s) | Caller::Task(s, _) => Ok(s.clone()),
        Caller::Orchestrator => {
            let d = docket()?;
            let s = str_arg(args, "slug")?;
            check_slug(&s)?;
            match inner.store.read_item(&s).map_err(|e| e.to_string())? {
                Some(r) if in_docket(&r, &d) => Ok(s),
                _ => Err(format!("no item `{s}` in docket `{d}`")),
            }
        }
    };
    match name {
        "get_item" => get_item(inner, &slug()?),
        "get_focus" => get_focus(inner),
        "list_dockets" => to_value(inner.store.list_dockets().map_err(|e| e.to_string())?),
        "create_docket" => to_value(crate::docket::create(&inner.store, &str_arg(args, "name")?).map_err(|e| e.to_string())?),
        "message_item" => {
            let slug = slug()?;
            message_item(&inner.herdr(), &slug, &str_arg(args, "text")?)?;
            Ok(json!({ "sent": slug }))
        }
        "list_agents" => list_agents(&inner.store, &slug()?),
        "start_agent" => {
            let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
            let t = crate::session::start_task(&inner.store, &inner.tools(), &inner.herdr(), &slug()?, start_arg(args)?, now).map_err(|e| e.to_string())?;
            to_value(t)
        }
        "propose_plan" => propose_plan(&inner.store, &slug()?, args),
        "list_tasks" => list_tasks(&inner.store, &inner.herdr(), &slug()?),
        "message_agent" => {
            let (slug, id) = (slug()?, str_arg(args, "task")?);
            message_agent(&inner.store, &inner.herdr(), &slug, &id, &str_arg(args, "text")?)?;
            Ok(json!({ "sent": id }))
        }
        "stop_agent" => to_value(crate::session::stop_task(&inner.store, &inner.herdr(), &slug()?, &str_arg(args, "task")?)?),
        "report_task" => {
            let Caller::Task(slug, id) = caller else { return Err("only a worker task reports".into()) };
            report_task(&inner.store, slug, id, &str_arg(args, "summary")?, opt_str(args, "state").as_deref())
        }
        "ask_settings_session" => {
            let agent = ask_settings_session(&inner.store, &inner.herdr(), &str_arg(args, "text")?)?;
            Ok(json!({ "sent": agent }))
        }
        "get_app_settings" => to_value(crate::toolconfig::read(&inner.store).map(crate::toolconfig::normalize)?),
        "set_app_settings" => {
            let mut s = crate::toolconfig::read(&inner.store)?;
            s.tools = map_arg(args, "tools")?;
            s.extra_path = list_arg(args, "extraPath")?;
            inner.save_tool_settings(&s)?;
            to_value(crate::toolconfig::read(&inner.store).map(crate::toolconfig::normalize)?)
        }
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
        "read_doc" => {
            let (slug, doc) = (slug()?, doc_arg(args)?);
            let tools = inner.tools();
            crate::itemdoc::ensure(&tools, &inner.store, &slug)?;
            let version = crate::itemdoc::versions(&tools, &inner.store, &slug, doc)?.into_iter().next().map(|v| v.id);
            Ok(json!({ "text": crate::itemdoc::read_file(&inner.store, &slug, doc).unwrap_or_default(), "version": version }))
        }
        "edit_doc" => {
            let all = args.get("all").and_then(Value::as_bool).unwrap_or(false);
            let v = crate::itemdoc::edit_file(
                &inner.tools(),
                &inner.store,
                &slug()?,
                doc_arg(args)?,
                &str_arg(args, "old")?,
                &str_arg(args, "new")?,
                all,
                &str_arg(args, "summary").unwrap_or_default(),
            )?;
            Ok(json!({ "version": v }))
        }
        "write_doc" => {
            let text = str_arg(args, "text")?;
            let v = crate::itemdoc::write_file(
                &inner.tools(),
                &inner.store,
                &slug()?,
                doc_arg(args)?,
                &text,
                crate::flow::Author::Claude,
                &str_arg(args, "summary").unwrap_or_default(),
            )?;
            Ok(json!({ "version": v }))
        }
        "reply_comment" => {
            let (slug, thread) = (slug()?, str_arg(args, "thread")?);
            to_value(crate::flow::reply(&inner.store, &slug, &thread, &str_arg(args, "body")?, crate::flow::Author::Claude)?)
        }
        "add_comment" => {
            let mut c: crate::flow::NewComment = serde_json::from_value(args.clone()).map_err(|e| e.to_string())?;
            c.doc = doc_arg(args)?.into();
            to_value(crate::flow::add_comment(&inner.store, &slug()?, c, crate::flow::Author::Claude)?)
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
/// deleting a source and changing the app's settings (Claude Code asks).
pub fn allow_rules() -> Vec<String> {
    vec![format!("mcp__{SERVER}")]
}
pub fn ask_rules() -> Vec<String> {
    ["delete_source", "set_app_settings"].map(|t| format!("mcp__{SERVER}__{t}")).to_vec()
}

// ---- Whether a session's tools are connected ------------------------------

/// Where running shims mark themselves, next to the socket: a file per shim, `<caller>.<pid>`,
/// which the shim holds locked while it runs. The lock goes with the process however it ends, so a
/// file nobody holds is stale.
fn shims_dir(socket: &Path) -> PathBuf {
    socket.with_extension("shims")
}

/// A shim's mark; removed when the shim exits normally.
pub(crate) struct Running {
    path: PathBuf,
    _file: std::fs::File,
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Mark this process as `caller`'s shim, for [`connected`].
pub(crate) fn mark_running(socket: &Path, caller: &Caller) -> io::Result<Running> {
    use std::os::unix::fs::PermissionsExt;
    let dir = shims_dir(socket);
    std::fs::create_dir_all(&dir)?;
    std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))?;
    let name = format!("{}.{}", caller.id(), std::process::id());
    let path = dir.join(&name);
    // Locked before it gets its name, so `connected` never sees it unlocked and removes it.
    let tmp = dir.join(format!("{name}.new"));
    let file = std::fs::File::create(&tmp)?;
    file.lock()?;
    std::fs::rename(&tmp, &path)?;
    Ok(Running { path, _file: file })
}

/// Whether `caller`'s shim is running: Claude has started that session's Docket tools. Removes
/// stale marks on the way.
pub fn connected(store: &Store, caller: &Caller) -> bool {
    let prefix = format!("{}.", caller.id());
    let Ok(entries) = std::fs::read_dir(shims_dir(&socket_path(store))) else { return false };
    let mut found = false;
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let Some(pid) = name.strip_prefix(&prefix) else { continue };
        if pid.is_empty() || !pid.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        let Ok(f) = std::fs::File::open(e.path()) else { continue };
        match f.try_lock() {
            Err(std::fs::TryLockError::WouldBlock) => found = true,
            Ok(()) => {
                let _ = std::fs::remove_file(e.path());
            }
            Err(_) => {}
        }
    }
    found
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
        eprintln!("usage: docket mcp --socket <path> --as orchestrator|item:<slug>");
        return 2;
    };
    let _running = mark_running(&socket, &caller).map_err(|e| eprintln!("docket mcp: can't mark this shim running: {e}"));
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
        assert_eq!(Caller::parse("orchestrator").unwrap(), Caller::Orchestrator);
        assert_eq!(Caller::parse(&Caller::Orchestrator.id()).unwrap(), Caller::Orchestrator);
        let c = Caller::parse("item:github-prs-0123456789ab").unwrap();
        assert_eq!(c, Caller::Item("github-prs-0123456789ab".into()));
        assert_eq!(Caller::parse(&c.id()).unwrap(), c);
        // A session from before one session per item is the item's caller.
        assert_eq!(Caller::parse("item:github-prs-0123456789ab:build").unwrap(), Caller::Item("github-prs-0123456789ab".into()));
        let c = Caller::parse("task:manual-aaaaaaaaaaaa:t3").unwrap();
        assert_eq!(c, Caller::Task("manual-aaaaaaaaaaaa".into(), "t3".into()));
        assert_eq!(Caller::parse(&c.id()).unwrap(), c);
        // Dockets no longer have sessions of their own.
        for bad in ["", "item:", "item:../x", "item:x:nope", "item::plan", "settings", "docket", "docket:web", "orchestrator:x", "task:x", "task:x:../t1", "task:../x:t1", "task:x:t"] {
            assert!(Caller::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn item_sessions_only_get_their_own_item() {
        let item = names(&Caller::Item("manual-aaaaaaaaaaaa".into()));
        assert_eq!(
            item,
            ["get_item", "tag_item", "set_item_status", "read_doc", "edit_doc", "write_doc", "reply_comment", "add_comment", "list_agents", "propose_plan", "start_agent", "list_tasks", "message_agent", "stop_agent"]
        );
        assert!(!item.iter().any(|t| t.contains("resolve")), "only the user resolves threads");
        for t in tools(&Caller::Item("x".into())) {
            assert!(t["inputSchema"]["properties"].get("slug").is_none(), "{t}");
        }
    }

    #[test]
    fn the_orchestrator_names_the_docket_and_does_no_item_work() {
        let all = tools(&Caller::Orchestrator);
        let names: Vec<&str> = all.iter().map(|t| t["name"].as_str().unwrap()).collect();
        for want in ["get_focus", "list_dockets", "create_docket", "create_source", "add_workspace_plugin", "message_item", "ask_settings_session", "set_app_settings"] {
            assert!(names.contains(&want), "missing {want}: {names:?}");
        }
        for not in ["read_doc", "edit_doc", "write_doc", "reply_comment", "add_comment"] {
            assert!(!names.contains(&not), "item work isn't the orchestrator's: {not}");
        }
        let global = ["get_focus", "list_dockets", "create_docket", "list_plugins", "get_app_settings", "set_app_settings", "ask_settings_session"];
        for t in &all {
            let n = t["name"].as_str().unwrap();
            let takes = t["inputSchema"]["required"].as_array().unwrap().contains(&json!("docket"));
            assert_eq!(takes, !global.contains(&n), "{n}");
        }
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
            std::fs::write(crate::flow::doc_dir(&inner.store, s).join(crate::itemdoc::DOC), "x\n").unwrap();
        }
        let theirs = crate::flow::add_comment(
            &inner.store,
            b,
            crate::flow::NewComment { quote: "x".into(), body: "why?".into(), ..Default::default() },
            crate::flow::Author::You,
        )
        .unwrap();
        let me = Caller::Item(a.into());
        let e = call(&inner, &me, "reply_comment", &json!({ "thread": theirs.id, "body": "hi" })).unwrap_err();
        assert!(e.contains("no thread"), "{e}");
        let t = call(&inner, &me, "add_comment", &json!({ "quote": "x", "body": "Is X right?" })).unwrap();
        assert_eq!((t["by"].as_str(), t["messages"][0]["state"].as_str()), (Some("claude"), Some("delivered")));
        let r = call(&inner, &me, "reply_comment", &json!({ "thread": t["id"], "body": "more" })).unwrap();
        assert_eq!(r["messages"].as_array().unwrap().len(), 2);
        assert!(call(&inner, &me, "resolve_thread", &json!({ "thread": t["id"] })).unwrap_err().contains("no tool"));
        assert_eq!(crate::flow::read_comments(&inner.store, b).threads[0].messages.len(), 1, "not the other item");
    }

    #[test]
    fn the_session_changes_its_item_doc_as_versions_by_claude() {
        let (_t, inner) = setup();
        let (a, b) = ("manual-aaaaaaaaaaaa", "manual-bbbbbbbbbbbb");
        let me = Caller::Item(a.into());
        let r = call(&inner, &me, "read_doc", &json!({})).unwrap();
        assert_eq!((r["text"].as_str(), r["version"].is_null()), (Some(""), true));
        let w = call(&inner, &me, "write_doc", &json!({ "text": "# Plan\n\nUse a queue.\n", "summary": "Wrote the plan" })).unwrap();
        assert_eq!(w["version"]["author"], "claude");
        let e = call(&inner, &me, "edit_doc", &json!({ "old": "a stack", "new": "x", "summary": "" })).unwrap_err();
        assert!(e.contains("isn't in the doc"), "{e}");
        call(&inner, &me, "edit_doc", &json!({ "old": "a queue", "new": "a stack", "summary": "Stack, not queue" })).unwrap();
        let r = call(&inner, &me, "read_doc", &json!({ "slug": b })).unwrap();
        assert_eq!(r["text"], "# Plan\n\nUse a stack.\n", "its own item, whatever the slug says");
        let h = crate::itemdoc::history(&inner.tools(), &inner.store, a).unwrap();
        assert_eq!(h.iter().map(|v| v.summary.as_str()).collect::<Vec<_>>(), ["Stack, not queue", "Wrote the plan"]);
        assert_eq!(r["version"], h[0].id.as_str());
        assert!(crate::itemdoc::read(&inner.store, b).is_none(), "not the other item");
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
        let o = Caller::Orchestrator;
        inner.set_status("manual-bbbbbbbbbbbb", Status::Done).unwrap();
        let active = call(&inner, &o, "list_items", &json!({ "docket": "web" })).unwrap();
        assert_eq!(active.as_array().unwrap().len(), 1, "done is not active");
        assert!(active[0].get("payload").is_none());
        assert_eq!((active[0]["slug"].as_str(), active[0]["docket"].as_str()), (Some("manual-aaaaaaaaaaaa"), Some("web")));
        assert_eq!(active[0]["status"], "triage");
        let done = call(&inner, &o, "list_items", &json!({ "docket": "web", "status": "done" })).unwrap();
        assert_eq!(done[0]["slug"], "manual-bbbbbbbbbbbb");
        let all = call(&inner, &o, "list_items", &json!({ "docket": "web", "status": "all", "tag": "pr=7" })).unwrap();
        assert_eq!(all.as_array().unwrap().len(), 2, "ops's item is not listed");
        let none = call(&inner, &o, "list_items", &json!({ "docket": "web", "status": "all", "tag": "pr=8" })).unwrap();
        assert!(none.as_array().unwrap().is_empty());
        let closed = call(&inner, &o, "list_items", &json!({ "docket": "web", "status": "all", "sourceState": "closed" })).unwrap();
        assert!(closed.as_array().unwrap().is_empty());
    }

    #[test]
    fn each_call_reaches_only_the_docket_it_names() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        assert!(call(&inner, &o, "list_items", &json!({})).unwrap_err().contains("`docket` is required"));
        assert!(call(&inner, &o, "get_docket", &json!({ "docket": "nope" })).unwrap_err().contains("no docket `nope`"));
        assert!(call(&inner, &o, "get_docket", &json!({ "docket": "../x" })).is_err());
        let other = json!({ "docket": "web", "slug": "manual-cccccccccccc", "set": { "x": "y" } });
        assert!(call(&inner, &o, "tag_item", &other).unwrap_err().contains("no item `manual-cccccccccccc` in docket `web`"));
        assert!(call(&inner, &o, "get_item", &json!({ "docket": "web", "slug": "manual-cccccccccccc" })).is_err());
        assert!(inner.store.read_item("manual-cccccccccccc").unwrap().unwrap().user_tags.get("x").is_none());
        call(&inner, &o, "tag_item", &json!({ "docket": "ops", "slug": "manual-cccccccccccc", "set": { "x": "y" } })).unwrap();
        assert_eq!(inner.store.read_item("manual-cccccccccccc").unwrap().unwrap().user_tags["x"], "y");
        assert_eq!(call(&inner, &o, "get_docket", &json!({ "docket": "web" })).unwrap()["name"], "web");

        inner.store.enable(PluginKind::Source, "fake").unwrap();
        call(&inner, &o, "create_source", &json!({ "docket": "ops", "name": "prs", "plugin": "fake", "config": { "repo": "o/n" } })).unwrap();
        assert!(call(&inner, &o, "list_sources", &json!({ "docket": "web" })).unwrap().as_array().unwrap().is_empty());
        assert!(call(&inner, &o, "delete_source", &json!({ "docket": "web", "name": "prs" })).unwrap_err().contains("no source"));
        assert!(inner.store.read_source("ops", "prs").unwrap().is_some());
    }

    #[test]
    fn it_lists_and_makes_dockets() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        call(&inner, &o, "create_docket", &json!({ "name": "home" })).unwrap();
        let all = call(&inner, &o, "list_dockets", &json!({})).unwrap();
        let mut names: Vec<&str> = all.as_array().unwrap().iter().map(|d| d["name"].as_str().unwrap()).collect();
        names.sort();
        assert_eq!(names, ["home", "ops", "web"]);
        assert!(call(&inner, &o, "create_docket", &json!({ "name": "home" })).is_err());
    }

    #[test]
    fn focus_is_what_the_app_last_reported() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        assert_eq!(call(&inner, &o, "get_focus", &json!({})).unwrap(), json!({ "docket": null, "item": null }));
        inner.set_focus(crate::app::Focus { docket: Some("web".into()), item: Some("manual-aaaaaaaaaaaa".into()) });
        let f = call(&inner, &o, "get_focus", &json!({})).unwrap();
        assert_eq!((f["docket"].as_str(), f["item"]["slug"].as_str()), (Some("web"), Some("manual-aaaaaaaaaaaa")));
        assert!(f["item"].get("payload").is_none());
        inner.set_focus(crate::app::Focus { docket: None, item: Some("gone-aaaaaaaaaaaa".into()) });
        assert_eq!(call(&inner, &o, "get_focus", &json!({})).unwrap()["item"], Value::Null, "an item that's gone is none");
    }

    #[test]
    fn messages_reach_running_sessions_only() {
        use crate::session::tests::FakeHerdr;
        let (_t, inner) = setup();
        let h = FakeHerdr::default();
        let slug = "manual-aaaaaaaaaaaa";
        let e = message_item(&h, slug, "hi").unwrap_err();
        assert!(e.contains("no running session"), "{e}");
        let agent = crate::session::agent_name(slug);
        h.agents.lock().unwrap().push(agent.clone());
        message_item(&h, slug, "look at the tests").unwrap();
        assert!(h.calls.lock().unwrap().contains(&format!("prompt {agent}: look at the tests")));
        h.statuses.lock().unwrap().insert(agent, "blocked".into());
        assert!(message_item(&h, slug, "hi").unwrap_err().contains("waiting on a dialog"));

        // The Settings session starts if needed, then gets the request.
        let a = ask_settings_session(&inner.store, &h, "write a Linear source plugin").unwrap();
        assert_eq!(a, crate::settings_session::AGENT);
        let calls = h.calls.lock().unwrap().clone();
        let start = calls.iter().position(|c| c.starts_with("start dk-settings")).unwrap();
        let prompt = calls.iter().position(|c| c == "prompt dk-settings: write a Linear source plugin").unwrap();
        assert!(start < prompt, "{calls:?}");
    }

    #[test]
    fn app_settings_keep_keys_docket_does_not_know() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        std::fs::write(crate::toolconfig::settings_file(&inner.store), r#"{"tools":{},"extraPath":[],"theme":"dark"}"#).unwrap();
        let r = call(&inner, &o, "set_app_settings", &json!({ "tools": { "gh": "/opt/gh" }, "extraPath": ["/opt/bin"] })).unwrap();
        assert_eq!((r["tools"]["gh"].as_str(), r["extraPath"][0].as_str()), (Some("/opt/gh"), Some("/opt/bin")));
        let saved: Value = serde_json::from_slice(&std::fs::read(crate::toolconfig::settings_file(&inner.store)).unwrap()).unwrap();
        assert_eq!(saved["theme"], "dark");
        assert_eq!(call(&inner, &o, "get_app_settings", &json!({})).unwrap()["tools"]["gh"], "/opt/gh");
    }

    #[test]
    fn sources_are_checked_against_their_plugin() {
        let (_t, inner) = setup();
        let d = Caller::Orchestrator;
        let make = json!({ "docket": "web", "name": "prs", "plugin": "fake", "config": { "repo": "o/n" } });
        assert!(call(&inner, &d, "create_source", &make).unwrap_err().contains("not enabled"));
        inner.store.enable(PluginKind::Source, "fake").unwrap();
        let r = call(&inner, &d, "create_source", &make).unwrap();
        assert_eq!(r["config"]["kind"], "pr", "defaults filled in");
        assert!(call(&inner, &d, "create_source", &make).unwrap_err().contains("already exists"));
        let listed = call(&inner, &d, "list_sources", &json!({ "docket": "web" })).unwrap();
        assert_eq!((listed[0]["docket"].as_str(), listed[0]["name"].as_str()), (Some("web"), Some("prs")));

        let bad = call(&inner, &d, "update_source", &json!({ "docket": "web", "name": "prs", "config": { "kind": "nope" } }));
        assert!(bad.unwrap_err().contains("nope"));
        assert_eq!(inner.store.read_source("web", "prs").unwrap().unwrap().config["kind"], "pr", "a bad change writes nothing");
        call(&inner, &d, "update_source", &json!({ "docket": "web", "name": "prs", "config": { "kind": "issue" } })).unwrap();
        let s = inner.store.read_source("web", "prs").unwrap().unwrap();
        assert_eq!((s.config["repo"].as_str(), s.config["kind"].as_str()), ("o/n", "issue"));

        call(&inner, &d, "set_source_paused", &json!({ "docket": "web", "name": "prs", "paused": true })).unwrap();
        assert!(inner.store.read_source("web", "prs").unwrap().unwrap().paused);
        call(&inner, &d, "delete_source", &json!({ "docket": "web", "name": "prs" })).unwrap();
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
        assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 14);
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
    fn connected_while_the_shim_runs() {
        let (_t, inner) = setup();
        let store = &inner.store;
        assert!(!connected(store, &Caller::Orchestrator), "no shim yet");
        let running = mark_running(&socket_path(store), &Caller::Orchestrator).unwrap();
        assert!(connected(store, &Caller::Orchestrator));
        assert!(!connected(store, &Caller::Item("web-1".into())), "another caller's shim doesn't count");
        drop(running);
        assert!(!connected(store, &Caller::Orchestrator), "gone when it exits");

        // A shim that was killed leaves its file, unlocked: stale, and cleared away.
        let stale = shims_dir(&socket_path(store)).join("orchestrator.99999");
        std::fs::write(&stale, "").unwrap();
        assert!(!connected(store, &Caller::Orchestrator));
        assert!(!stale.exists());
    }

    #[test]
    fn config_runs_the_shim() {
        let v = config(Path::new("/A/docket"), Path::new("/r/run/mcp.sock"), &Caller::Orchestrator);
        let s = &v["mcpServers"]["docket"];
        assert_eq!(s["command"], "/A/docket");
        assert_eq!(s["args"], json!(["mcp", "--socket", "/r/run/mcp.sock", "--as", "orchestrator"]));
    }

    #[test]
    fn a_task_reads_its_item_and_reports_on_its_own_task() {
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        crate::tasks::add(&inner.store, slug, "plan", "Plan.", vec![], 1).unwrap();
        crate::tasks::add(&inner.store, slug, "build", "Build.", vec![], 2).unwrap();
        let me = Caller::Task(slug.into(), "t2".into());
        assert_eq!(names(&me), ["get_item", "read_doc", "report_task"]);
        assert_eq!(call(&inner, &me, "get_item", &json!({})).unwrap()["slug"], slug);
        assert!(call(&inner, &me, "start_agent", &json!({ "agent": "plan", "instructions": "x" })).unwrap_err().contains("no tool"));
        let r = call(&inner, &me, "report_task", &json!({ "summary": "Built; tests pass.", "state": "done", "task": "t1" })).unwrap();
        assert_eq!((r["id"].as_str(), r["state"].as_str()), (Some("t2"), Some("done")), "its own task, whatever it names");
        let t = crate::tasks::read(&inner.store, slug).tasks;
        assert_eq!((t[0].summary.as_str(), t[1].summary.as_str()), ("", "Built; tests pass."));
        assert!(call(&inner, &me, "report_task", &json!({ "summary": "x", "state": "stopped" })).is_err());
        // Finishing tells the worker, once.
        let b = crate::flow::claim(&inner.store, slug).expect("the worker is told");
        let p = b.prompt.unwrap();
        assert!(p.contains("t2 (build) is done") && p.contains("Built; tests pass."), "{p}");
        call(&inner, &me, "report_task", &json!({ "summary": "Built again.", "state": "done" })).unwrap();
        assert!(crate::flow::claim(&inner.store, slug).is_none(), "not again");
        // The worker can't report for a task.
        let worker = Caller::Item(slug.into());
        assert!(call(&inner, &worker, "report_task", &json!({ "summary": "x" })).is_err());
    }

    #[test]
    fn the_worker_sees_its_agents_and_tasks() {
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        std::fs::write(crate::worker::path(&inner.store, "web"), "---\nagents:\n  plan: auto\n  build: approve\n---\n").unwrap();
        let a = list_agents(&inner.store, slug).unwrap();
        assert_eq!(a["agents"][0]["name"], "build");
        assert_eq!((a["agents"][0]["start"].as_str(), a["agents"][1]["start"].as_str()), (Some("approve"), Some("auto")));
        assert!(a["agents"][1]["description"].as_str().unwrap().contains("Changes no code"));

        let h = crate::session::tests::FakeHerdr::default();
        crate::tasks::add(&inner.store, slug, "plan", "Plan.", vec![], 1).unwrap();
        crate::tasks::add(&inner.store, slug, "build", "Build.", vec![], 2).unwrap();
        h.agents.lock().unwrap().push(crate::session::task_agent(slug, "t1"));
        h.statuses.lock().unwrap().insert(crate::session::task_agent(slug, "t1"), "working".into());
        let t = list_tasks(&inner.store, &h, slug).unwrap();
        assert_eq!((t["tasks"][0]["session"].as_str(), t["tasks"][1]["session"].as_str()), (Some("working"), Some("not running")));

        message_agent(&inner.store, &h, slug, "t1", "Check the tests too.").unwrap();
        assert!(h.calls.lock().unwrap().iter().any(|c| c.ends_with("-t1: Check the tests too.")));
        assert!(message_agent(&inner.store, &h, slug, "t2", "hi").unwrap_err().contains("no running session"));
        assert!(message_agent(&inner.store, &h, slug, "t7", "hi").unwrap_err().contains("no task"));
        h.statuses.lock().unwrap().insert(crate::session::task_agent(slug, "t1"), "blocked".into());
        assert!(message_agent(&inner.store, &h, slug, "t1", "hi").unwrap_err().contains("waiting on a dialog"));
    }

    #[test]
    fn the_worker_writes_the_plan_doc_and_the_user_comments_on_it() {
        use crate::itemdoc::{versions, DOC, PLAN};
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        let me = Caller::Item(slug.into());
        let tools = inner.tools();
        let quote = json!({ "doc": "plan", "quote": "a queue", "body": "Why?" });
        assert!(call(&inner, &me, "add_comment", &quote).unwrap_err().contains("no plan yet"));
        call(&inner, &me, "write_doc", &json!({ "doc": "plan", "text": "# Plan\n\nUse a queue.\n", "summary": "Wrote the plan" })).unwrap();
        call(&inner, &me, "edit_doc", &json!({ "doc": "plan", "old": "a queue", "new": "a bounded queue", "summary": "Bounded" })).unwrap();
        let r = call(&inner, &me, "read_doc", &json!({ "doc": "plan" })).unwrap();
        assert_eq!(r["text"], "# Plan\n\nUse a bounded queue.\n");
        assert_eq!(r["version"], json!(versions(&tools, &inner.store, slug, PLAN).unwrap()[0].id));
        assert_eq!(call(&inner, &me, "read_doc", &json!({})).unwrap()["text"], "", "the item doc is apart");
        assert!(versions(&tools, &inner.store, slug, DOC).unwrap().is_empty());
        assert!(call(&inner, &me, "read_doc", &json!({ "doc": "brief" })).unwrap_err().contains("no doc `brief`"));

        let t = call(&inner, &me, "add_comment", &json!({ "doc": "plan", "quote": "a bounded queue", "body": "Sized how?" })).unwrap();
        assert_eq!(t["doc"], PLAN);
        let mine = crate::flow::add_comment(&inner.store, slug, crate::flow::NewComment { doc: PLAN.into(), quote: "Plan".into(), body: "And retries?".into(), ..Default::default() }, crate::flow::Author::You).unwrap();
        crate::flow::submit(&inner.store, slug).unwrap();
        let b = crate::flow::claim(&inner.store, slug).unwrap();
        let text = crate::flow::render_batch(&b, &crate::flow::doc_dir(&inner.store, slug));
        assert!(text.contains(&format!("Thread {} on the plan (", mine.id)) && text.contains("plan.md"), "{text}");
    }

    #[test]
    fn approving_after_your_plan_edit_says_to_read_it_again() {
        use crate::itemdoc::{write_file, PLAN};
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        let tools = inner.tools();
        let t = crate::tasks::read(&inner.store, slug);
        write_file(&tools, &inner.store, slug, PLAN, "# Plan\n", crate::flow::Author::Claude, "Wrote the plan").unwrap();
        assert!(!crate::app::approval_prompt(&tools, &inner.store, slug, &t, false).unwrap().contains("read it again"));
        write_file(&tools, &inner.store, slug, PLAN, "# Plan\n\nMine.\n", crate::flow::Author::You, "Edited the plan").unwrap();
        assert!(crate::app::approval_prompt(&tools, &inner.store, slug, &t, false).unwrap().contains("The user edited the plan (plan.md)"));
    }

    #[test]
    fn each_doc_has_its_own_history_to_restore_from() {
        use crate::itemdoc::{file_at, read_file, versions, write_brief, write_file, BRIEF, PLAN};
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        let tools = inner.tools();
        write_brief(&tools, &inner.store, slug, "# One\n").unwrap();
        write_brief(&tools, &inner.store, slug, "# Two\n").unwrap();
        write_file(&tools, &inner.store, slug, PLAN, "# Plan one\n", crate::flow::Author::Claude, "").unwrap();
        write_file(&tools, &inner.store, slug, PLAN, "# Plan two\n", crate::flow::Author::Claude, "").unwrap();
        let h = versions(&tools, &inner.store, slug, BRIEF).unwrap();
        assert_eq!(file_at(&tools, &inner.store, slug, BRIEF, &h[1].id).unwrap(), "# One\n");
        crate::app::restore_version(&tools, &inner.store, slug, BRIEF, &h[1].id).unwrap();
        assert_eq!(crate::itemdoc::read_brief(&inner.store, slug).unwrap(), "# One\n");
        let p = versions(&tools, &inner.store, slug, PLAN).unwrap();
        crate::app::restore_version(&tools, &inner.store, slug, PLAN, &p[1].id).unwrap();
        assert_eq!(read_file(&inner.store, slug, PLAN).unwrap(), "# Plan one\n");
        assert_eq!(versions(&tools, &inner.store, slug, PLAN).unwrap()[0].author, crate::flow::Author::You);
        assert_eq!(crate::flow::read(&inner.store, slug).docs[PLAN].seen, "# Plan one\n", "what you restored you've seen");
        assert!(crate::itemdoc::read(&inner.store, slug).is_none(), "the item doc is untouched");
    }

    #[test]
    fn the_worker_proposes_a_plan_that_waits_for_the_user() {
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        let me = Caller::Item(slug.into());
        let plan = json!({ "tasks": [
            { "id": "t1", "agent": "build", "instructions": "Build it.", "criteria": ["Carts survive expiry"] },
            { "id": "t2", "agent": "plan", "instructions": "Review it.", "dependsOn": ["t1"] },
        ] });
        let r = call(&inner, &me, "propose_plan", &plan).unwrap();
        assert_eq!(r["plan"], json!({ "version": 1, "approved": 0, "by": "claude" }));
        assert!(r["note"].as_str().unwrap().contains("waits for the user"));
        assert!(call(&inner, &me, "propose_plan", &json!({ "tasks": [{ "id": "t1", "agent": "deploy", "instructions": "x" }] }))
            .unwrap_err()
            .contains("no agent `deploy`"));
        assert!(call(&inner, &me, "propose_plan", &json!({ "tasks": "t1" })).unwrap_err().contains("`tasks`"));
        let t = list_tasks(&inner.store, &crate::session::tests::FakeHerdr::default(), slug).unwrap();
        assert_eq!(t["plan"], json!({ "version": 1, "approved": false }));
        assert_eq!((t["tasks"][1]["state"].as_str(), &t["tasks"][1]["dependsOn"]), (Some("planned"), &json!(["t1"])));
        // A plan task is started by its id alone.
        assert!(start_arg(&json!({ "task": "t1", "agent": "build" })).unwrap_err().contains("alone"));
        assert!(matches!(start_arg(&json!({ "task": "t1" })).unwrap(), crate::session::NewTask::Planned(id) if id == "t1"));
        assert!(start_arg(&json!({ "agent": "plan" })).is_err(), "research needs instructions");
    }

}
