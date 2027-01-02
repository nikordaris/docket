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
//! `docket.json` and the item doc read-only, so changes go through the tools. Notes
//! are still edited as files.
//!
//! # Tools by caller
//!
//! [`docs/lifecycle.md`](../../docs/lifecycle.md) lists them for users: keep its table in step.
//!
//! - `orchestrator` (see `orchestrator.rs`): every docket's items, each tool naming its `docket`; the
//!   dockets themselves (`list_`, `create_`, `update_`, `delete_` and `set_docket_paused`); workspaces and agents (`list_`, `create_` and
//!   `remove_`, `update_workspace`, and `write_config_file` for their files, see `configfile.rs`);
//!   `list_plugins`, `enable_plugin` and `disable_plugin` (it writes plugins as files); the app's settings;
//!   `get_focus` (the view, docket, item and Settings section shown, which the app reports with
//!   `set_focus`); `message_item`, which types a message into the item's session; and every button
//!   of an item's flow (`submit_brief` … `start_over`), its docs, versions and threads, `sync_docket`,
//!   `check_tools` and the update. These run through the same `Inner` methods as the Tauri commands,
//!   and write docs and comments as the user (`Author::You`): the user approved each call. The item's
//!   work itself stays with its session. Item tools also report the item's step and attention
//!   status (`flow::step`, `flow::attention`).
//!
//!   Each orchestrator tool has a [`Kind`] (read, write or destructive) in one list, [`kind`]. It
//!   sets the tool's MCP annotations, which Claude Code's plan mode goes by, and which tools ask
//!   ([`asks`]: every write but `NO_ASK`). Reads are named with a [`READ_PREFIXES`] prefix and nothing
//!   else is, so users' glob rules can tell them apart. Approving the plan, accepting the work and
//!   starting over take the item's title as `item` ([`check_title`]), so Claude Code's dialog names it.
//! - `item:<slug>`: `get_item`, `tag_item` and `set_item_status` for its own item; `read_doc`,
//!   `edit_doc` and `write_doc` for its item doc and, with `doc: "plan"`, its plan (`plan.md`), each
//!   change a version by Claude (see `itemdoc.rs`); and `reply_comment` and `add_comment` on their
//!   threads. It can't resolve threads; the user does. Sessions from before one session per item
//!   call as `item:<slug>:<plan|build>`, which is the same caller.
//!   All of them are marked `readOnlyHint`, because Claude Code's plan mode refuses any other MCP
//!   tool, and neither an allow rule nor a hook overrides that. They change only Docket's records,
//!   never the workspace.
//!
//! The ones in [`ask_rules`] ask first, in the orchestrator's settings only. If the app isn't
//! running, calls fail with a message saying so, and the session keeps going. After a call that
//! changes something, the UI is told (`Inner::notify`) without waiting for the file watcher.
//!
//! # Testing
//!
//! `cargo test --lib -- --ignored live_claude` (after `cargo build`) has the real `claude` CLI tag
//! an item through the shim.
use crate::app::{Inner, check_slug};
use crate::store::{ItemRecord, SourceState, Status, Store, Tags};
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
    /// An item's session: that item only.
    Item(String),
}

impl Caller {
    pub fn parse(s: &str) -> Result<Self, String> {
        if s == "orchestrator" {
            return Ok(Caller::Orchestrator);
        }
        match s.split_once(':') {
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
        }
    }

    fn instructions(&self) -> &'static str {
        match self {
            Caller::Orchestrator => {
                "Change dockets and their items, workspaces, agents and the app's settings, and turn plugins \
                 on and off, with these tools, not by editing their files: the tools check each change, take the same locks as the app and sync, \
                 and the app shows the result right away. Tools on a docket take its name. Read the files freely. \
                 get_focus says what the user is looking at; list_attention, what needs them. You can take an item \
                 through its brief, plan and review as the user's buttons do, but only as the user says: approving \
                 the plan and accepting the work are their decisions, and the tools that change an item ask them."
            }
            Caller::Item(_) => {
                "Tag this work item and keep its Docket status current with these tools, not by editing item.json. \
                 Change the plan (plan.md, doc \"plan\") and the item doc (doc.md) only with edit_doc or write_doc: each \
                 change is a version. item.md is the source's copy; agents keep notes in notes/. Answer the user's comment \
                 threads with reply_comment, and ask with add_comment; comments.json is Docket's. The plan you present \
                 with ExitPlanMode becomes plan.md, the item's Plan doc."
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

/// Mark tools `readOnlyHint`, so Claude Code's plan mode lets the item session use them. Plan mode
/// refuses every other MCP tool, and neither an allow rule nor a PreToolUse hook gets past that. The
/// item's tools change only Docket's own records (its docs, threads, tags and status), never the
/// workspace, which is what plan mode keeps safe while the session plans.
fn plan_mode_safe(tools: Vec<Value>) -> Vec<Value> {
    tools
        .into_iter()
        .map(|mut t| {
            t["annotations"] = json!({ "readOnlyHint": true });
            t
        })
        .collect()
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
        Caller::Item(_) => {
            let mut item_tools = plan_mode_safe(vec![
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
                "report_prs",
                "Record the pull requests you opened or updated for this item (the whole stack, each with its URL and title). \
                 Docket links them on the item, watches them, and sends you new review comments on them. Reporting one again \
                 updates its title; none is removed.",
                obj(
                    json!({
                        "prs": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": { "url": { "type": "string" }, "title": { "type": "string" } },
                                "required": ["url", "title"],
                            },
                        },
                    }),
                    &["prs"],
                ),
            ),
        ]);
            // It posts on GitHub as the user, so plan mode refuses it, and it asks unless the agent
            // allows it (`agent::Output::Comment`).
            let mut reply = tool(
                "reply_pr_comment",
                "Answer a review comment on one of this item's pull requests, on GitHub. Docket posts it as the user, labeled as \
                 yours (Claude's). With `in_reply_to` (an inline comment's id) it goes in that comment's thread; without, it's a \
                 comment on the pull request. It only comments: it can't merge, approve or resolve.",
                obj(
                    json!({
                        "url": { "type": "string", "description": "The pull request's URL." },
                        "in_reply_to": { "type": ["string", "integer"], "description": "The inline comment's id, from the comments Docket sent." },
                        "body": { "type": "string", "description": "Your answer, in Markdown. The label is added for you." },
                    }),
                    &["url", "body"],
                ),
            );
            reply["annotations"] = json!({ "readOnlyHint": false, "destructiveHint": false, "openWorldHint": true });
            item_tools.push(reply);
            item_tools
        }
        Caller::Orchestrator => {
            let name = json!({ "type": "string", "description": "Lowercase letters, digits and dashes; starts with a letter; up to 32." });
            let title = json!({ "type": "string", "description": "What to call it, in the user's words (\"Web app\"). Docket makes its id from it: the `name` in the result, which the other tools take." });
            let new_title = json!({ "type": "string", "description": "Call it this from now on. Its `name` stays." });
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
                tool(
                    "list_dockets",
                    "Every docket: its workspace, the plugin and settings that fill it, whether the plugin is ready, and its last sync's error.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "create_docket",
                    "Make a docket in a workspace: a queue of items that an enabled source plugin fills, by its settings. It syncs \
                     right away. Titles are unique within the workspace. Config keys come from list_plugins.",
                    obj(
                        json!({
                            "workspace": { "type": "string", "description": "The workspace its items are worked in, from list_workspaces." },
                            "title": title.clone(), "plugin": { "type": "string" }, "config": string_map("Settings, key to value."),
                        }),
                        &["workspace", "title", "plugin"],
                    ),
                ),
                tool(
                    "update_docket",
                    "Change what a docket is called, or some of its settings. Keys not named keep their values; the result is \
                     checked against the plugin. Its workspace and plugin can't change: make another docket for that.",
                    on_docket(json!({ "title": new_title.clone(), "config": string_map("Settings to change.") }), &[]),
                ),
                tool(
                    "set_docket_paused",
                    "Pause a docket (it stops syncing; its items stay) or resume it.",
                    on_docket(json!({ "paused": { "type": "boolean" } }), &["paused"]),
                ),
                tool(
                    "delete_docket",
                    "Delete a docket with all its items and their notes. The user is asked. Refused while an item in it has a Claude session.",
                    on_docket(json!({}), &[]),
                ),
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
                    "list_plugins",
                    "Installed source plugins: whether each is enabled and the config keys it takes.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "enable_plugin",
                    "Turn on a plugin, as its files are now. The user is asked every time, and sees these arguments: first \
                     tell them what the plugin does and reaches. An enabled plugin runs as the user, with no sandbox; a \
                     change to its files turns it off again.",
                    obj(
                        json!({
                            "id": { "type": "string", "description": "The plugin's folder name, from list_plugins." },
                            "summary": { "type": "string", "description": "What it does and what it reaches, in a sentence, for the user to approve." },
                            "env": {
                                "type": "array",
                                "items": { "type": "string" },
                                "description": "Every environment variable its manifest asks for ([] for none). Refused if this doesn't match the manifest.",
                            },
                        }),
                        &["id", "summary", "env"],
                    ),
                ),
                tool(
                    "disable_plugin",
                    "Turn a plugin off: its dockets stop syncing until it's enabled again.",
                    obj(json!({ "id": { "type": "string" } }), &["id"]),
                ),
                tool(
                    "list_workspaces",
                    "Every workspace (a folder of the user's and how items are worked in it): its `folder`, whether items get git \
                     worktrees of it, any `problem` with it, its agent (`agents.build`), where Docket keeps its files (`dir`), \
                     and its open items.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "create_workspace",
                    "Make a workspace for a folder the user has, such as their checkout of a repo. Sessions can change what's \
                     in it, so the user is asked. In a git repo each item gets a worktree, and the user's checkout stays as it \
                     is. Docket doesn't clone: ask the user where the code is. Then make dockets in it.",
                    obj(
                        json!({
                            "title": title,
                            "folder": { "type": "string", "description": "The folder's full path. It has to exist." },
                        }),
                        &["title", "folder"],
                    ),
                ),
                tool(
                    "update_workspace",
                    "Change what it's called, its folder (refused while an item is open in it), or the agent that works on its \
                     items, from their next session. What isn't named stays.",
                    obj(
                        json!({
                            "name": { "type": "string" },
                            "title": new_title,
                            "folder": { "type": "string", "description": "The folder's full path. It has to exist." },
                            "agent": { "type": "string", "description": "From list_agents." },
                        }),
                        &["name"],
                    ),
                ),
                tool(
                    "remove_workspace",
                    "Delete a workspace: its instructions, permissions and skills. The user's folder stays. Refused while it has dockets.",
                    obj(json!({ "name": { "type": "string" } }), &["name"]),
                ),
                tool(
                    "list_agents",
                    "Every agent (what an item's session is for and may do), with its folder and the workspaces that run it.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "create_agent",
                    "Make an agent as a copy of another (`build` unless `from` says). Then change its files with write_config_file.",
                    obj(json!({ "name": name, "from": { "type": "string" } }), &["name"]),
                ),
                tool(
                    "remove_agent",
                    "Delete an agent. Refused for Docket's own `build`, and while a workspace runs it.",
                    obj(json!({ "name": { "type": "string" } }), &["name"]),
                ),
                tool(
                    "write_config_file",
                    "Write one of an agent's or a workspace's files: AGENTS.md, settings.json (Claude Code settings: permission \
                     rules and so on), or a file in rules/ or skills/. A workspace's skills/on-<event>/SKILL.md handles that \
                     event. Read the file first; this replaces it. Without `text`, deletes a rule or skill file. The user is asked.",
                    obj(
                        json!({
                            "owner": { "type": "string", "enum": ["agent", "workspace"] },
                            "name": { "type": "string" },
                            "path": { "type": "string", "description": "Within its folder, e.g. skills/on-work-accepted/SKILL.md." },
                            "text": { "type": "string" },
                        }),
                        &["owner", "name", "path"],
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
                // ---- An item's flow, as the user's buttons do it ----
                tool(
                    "list_attention",
                    "Every item, in every docket, that needs the user now, and why: a session waiting on a dialog \
                     (with what it asks), a plan waiting for approval, its code (CI failed, conflicts, changes \
                     requested or new review comments, accepted but not pushed or no pull request, ready to merge, \
                     far behind its base, all merged), an item doc ready to verify, or work that started but has \
                     no session running.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "submit_brief",
                    "Submit the item's brief to its session, as the user's Submit does: the first time it starts the session \
                     planning; after that a running session gets what changed. Without `text`, the brief as saved \
                     (write it first with write_doc, doc \"brief\"). The user is asked.",
                    on_docket(json!({ "slug": slug, "text": { "type": "string", "description": "The whole brief, if not as saved." } }), &["slug"]),
                ),
                tool(
                    "start_item",
                    "Open the item's session, starting it the first time, as Start does. If its workspace couldn't \
                     prepare (say, a worktree), fix the cause and call it again: that's the retry. The user is asked.",
                    on_docket(json!({ "slug": slug }), &["slug"]),
                ),
                tool(
                    "approve_plan",
                    "Approve the item's plan, so its session builds it. Only when the user says so. `approval` is Claude's own \
                     choice: accept-edits (auto-accept edits), manual-edits (approve each edit) or clear-accept-edits \
                     (clear context, then auto-accept). `item` must be the item's title, so the user's dialog names it. \
                     Refused without a plan, or once approved.",
                    on_docket(
                        json!({
                            "slug": slug,
                            "item": item_title(),
                            "approval": { "type": "string", "enum": ["accept-edits", "manual-edits", "clear-accept-edits"] },
                        }),
                        &["slug", "item", "approval"],
                    ),
                ),
                tool(
                    "keep_planning",
                    "\"No, keep planning\": send the user's queued comments on the plan, with word to revise it. Refused \
                     when none is queued (add_comment first). The user is asked.",
                    on_docket(json!({ "slug": slug }), &["slug"]),
                ),
                tool(
                    "accept_work",
                    "Accept the work as the item doc says it is now; the session then publishes it (by default, its pull \
                     request). Only when the user says so. `item` must be the item's title, so the user's dialog names it. \
                     Refused before the plan is approved, without an item doc, or while Claude is still at work.",
                    on_docket(json!({ "slug": slug, "item": item_title() }), &["slug", "item"]),
                ),
                tool(
                    "keep_building",
                    "\"No, keep building\": send the user's queued comments on the item doc and their edits to it, for the \
                     session to change the work to match. Refused when there's neither. The user is asked.",
                    on_docket(json!({ "slug": slug }), &["slug"]),
                ),
                tool(
                    "end_session",
                    "End the item's session and delete its working folders (uncommitted changes there are lost; commits \
                     stay). Returns why folders couldn't be deleted; they then stay on record, and calling again with \
                     `force` ends it anyway, leaving them on disk. The user is asked.",
                    on_docket(json!({ "slug": slug, "force": { "type": "boolean" } }), &["slug"]),
                ),
                tool(
                    "start_over",
                    "End the item's session and forget its work: the approval, the plan and item doc (their history keeps \
                     them), notes and threads, and its working folders. The brief stays. `item` must be the item's title, \
                     so the user's dialog names it. `force` as for end_session.",
                    on_docket(json!({ "slug": slug, "item": item_title(), "force": { "type": "boolean" } }), &["slug", "item"]),
                ),
                // ---- An item's docs and threads, as the user ----
                tool(
                    "read_doc",
                    "One of the item's docs as it is now: the brief, the plan or the item doc (the default), with the id of \
                     its latest version and its comment threads.",
                    on_docket(json!({ "slug": slug, "doc": user_doc_prop() }), &["slug"]),
                ),
                tool(
                    "edit_doc",
                    "Replace a passage of one of the item's docs, as the user. `old` must be the exact text, found once \
                     unless `all`. Read it again first: the session writes the plan and the item doc too. The brief is \
                     read-only once there's a plan, the plan once approved. The user is asked.",
                    on_docket(
                        json!({
                            "slug": slug,
                            "doc": user_doc_prop(),
                            "old": { "type": "string" },
                            "new": { "type": "string" },
                            "all": { "type": "boolean" },
                            "summary": { "type": "string", "description": "What changed, in a few words." },
                        }),
                        &["slug", "old", "new"],
                    ),
                ),
                tool(
                    "write_doc",
                    "Replace one of the item's docs with `text`, as the user. Prefer edit_doc for part of it. The user is asked.",
                    on_docket(
                        json!({ "slug": slug, "doc": user_doc_prop(), "text": { "type": "string" }, "summary": { "type": "string" } }),
                        &["slug", "text"],
                    ),
                ),
                tool(
                    "list_versions",
                    "Every version of one of the item's docs, newest first: id, who wrote it, when, and what changed.",
                    on_docket(json!({ "slug": slug, "doc": user_doc_prop() }), &["slug"]),
                ),
                tool(
                    "read_version",
                    "One of the item's docs at a version, from list_versions.",
                    on_docket(json!({ "slug": slug, "doc": user_doc_prop(), "id": { "type": "string" } }), &["slug", "id"]),
                ),
                tool(
                    "restore_version",
                    "Bring back an earlier version of one of the item's docs, as a new version by the user. The user is asked.",
                    on_docket(json!({ "slug": slug, "doc": user_doc_prop(), "id": { "type": "string" } }), &["slug", "id"]),
                ),
                tool(
                    "add_comment",
                    "Comment on a passage of the plan or the item doc, as the user. It waits, queued, until submit_comments, \
                     keep_planning or keep_building sends it. The user is asked.",
                    on_docket(
                        json!({
                            "slug": slug,
                            "doc": { "type": "string", "enum": ["item", "plan"], "description": "The item doc (the default) or the plan." },
                            "quote": { "type": "string", "description": "The exact text of the passage, as it is in the doc." },
                            "heading": { "type": "string", "description": "The heading above the passage." },
                            "body": { "type": "string" },
                        }),
                        &["slug", "quote", "body"],
                    ),
                ),
                tool(
                    "reply_comment",
                    "Reply in one of the item's threads, as the user; queued like add_comment. The user is asked.",
                    on_docket(json!({ "slug": slug, "thread": { "type": "string" }, "body": { "type": "string" } }), &["slug", "thread", "body"]),
                ),
                tool(
                    "resolve_thread",
                    "Resolve one of the item's threads, as the user: on Claude's last word (a question's pick too) that's \
                     the user's answer, and the session is told. The user is asked.",
                    on_docket(json!({ "slug": slug, "thread": { "type": "string" } }), &["slug", "thread"]),
                ),
                tool(
                    "discard_comment",
                    "Throw away one of the user's comments or replies that hasn't been sent yet, by its message id from read_doc. The user is asked.",
                    on_docket(json!({ "slug": slug, "message": { "type": "string" } }), &["slug", "message"]),
                ),
                tool(
                    "submit_comments",
                    "Send the user's queued comments and replies on the item to its session. Returns how many went. The user is asked.",
                    on_docket(json!({ "slug": slug }), &["slug"]),
                ),
                // ---- Dockets and the app ----
                tool(
                    "sync_docket",
                    "Sync a docket from its source now, whatever its interval. Returns the docket with how the sync went.",
                    on_docket(json!({}), &[]),
                ),
                tool(
                    "check_tools",
                    "Check every program Docket needs: found or not, its version, and the GitHub login. Reuses results \
                     still good unless `force`.",
                    obj(json!({ "force": { "type": "boolean" } }), &[]),
                ),
                tool(
                    "get_update",
                    "Whether an update of the installed app is available, being installed, or failed.",
                    obj(json!({}), &[]),
                ),
                tool(
                    "install_update",
                    "Install the update get_update found. The app restarts when it's done; tool calls fail until it's back, \
                     and this chat stays. The user is asked.",
                    obj(json!({}), &[]),
                ),
            ]
            .into_iter()
            .map(annotate)
            .collect()
        }
    }
}

fn item_title() -> Value {
    json!({ "type": "string", "description": "The item's title, exactly as get_item says it." })
}

/// The `doc` the orchestrator's doc tools take: the user's three docs.
fn user_doc_prop() -> Value {
    json!({ "type": "string", "enum": ["item", "plan", "brief"], "description": "The item doc (the default), the plan or the brief." })
}

/// What an orchestrator tool does, for the user's permission rules and Claude Code's plan mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// Changes nothing.
    Read,
    /// Changes something that can be changed back (a version, a setting) or sends something on.
    Write,
    /// Deletes or replaces what can't simply be had back: a docket and its items, a workspace's or an
    /// agent's files, a session's working folders, an item's work.
    Destructive,
}

/// Each orchestrator tool's [`Kind`]: one list, so annotations and ask rules can't drift apart.
/// Read tools are named `list_`, `get_`, `read_` or `check_`, and nothing else is, so a glob
/// permission rule on a prefix catches only reads.
pub fn kind(name: &str) -> Option<Kind> {
    use Kind::*;
    Some(match name {
        "get_focus" | "list_dockets" | "list_items" | "get_item" | "list_plugins" | "list_workspaces" | "list_agents"
        | "get_app_settings" | "list_attention" | "read_doc" | "list_versions" | "read_version" | "check_tools" | "get_update" => Read,
        "delete_docket" | "remove_workspace" | "remove_agent" | "write_config_file" | "end_session" | "start_over" | "restore_version" => {
            Destructive
        }
        "create_docket" | "update_docket" | "set_docket_paused" | "tag_item" | "set_item_status" | "message_item" | "enable_plugin"
        | "disable_plugin" | "create_workspace" | "update_workspace" | "create_agent" | "set_app_settings" | "submit_brief"
        | "start_item" | "approve_plan" | "keep_planning" | "accept_work" | "keep_building" | "edit_doc" | "write_doc" | "add_comment"
        | "reply_comment" | "resolve_thread" | "discard_comment" | "submit_comments" | "sync_docket" | "install_update" => Write,
        _ => return None,
    })
}

/// The name prefixes of read tools.
pub const READ_PREFIXES: [&str; 4] = ["list_", "get_", "read_", "check_"];

/// Writes that run without asking: the user's triage (tags, status), chores (pausing, syncing), and
/// messages the user asked to send. They change no setup and no item's flow or docs. Every other
/// write asks, setting up dockets, plugins and agents included.
const NO_ASK: [&str; 5] = ["tag_item", "set_item_status", "set_docket_paused", "sync_docket", "message_item"];

/// Whether the orchestrator's tool `name` asks the user every time.
pub fn asks(name: &str) -> bool {
    kind(name).is_some_and(|k| k != Kind::Read) && !NO_ASK.contains(&name)
}

/// Set an orchestrator tool's MCP annotations from its [`Kind`]. MCP takes a tool that says nothing
/// as destructive, so writes say they aren't.
fn annotate(mut t: Value) -> Value {
    let k = kind(t["name"].as_str().unwrap_or_default());
    t["annotations"] = match k {
        Some(Kind::Read) => json!({ "readOnlyHint": true }),
        Some(Kind::Write) => json!({ "readOnlyHint": false, "destructiveHint": false }),
        Some(Kind::Destructive) | None => json!({ "readOnlyHint": false, "destructiveHint": true }),
    };
    t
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
    let tag = opt_str(args, "tag").map(|t| match t.split_once('=') {
        Some((k, v)) => (k.to_string(), Some(v.to_string())),
        None => (t, None),
    });
    let states = crate::app::agent_statuses();
    let items: Vec<Value> = inner
        .store
        .list_items()
        .map_err(|e| e.to_string())?
        .iter()
        .filter(|r| want.as_ref().is_none_or(|s| s.contains(&r.status)))
        .filter(|r| source_state.is_none_or(|s| r.source_state == s))
        .filter(|r| in_docket(r, docket))
        .filter(|r| {
            tag.as_ref().is_none_or(|(k, v)| {
                let t = r.effective_tags();
                t.get(k).is_some_and(|have| v.as_ref().is_none_or(|v| have == v))
            })
        })
        .map(|r| with_state(inner, r, &states, to_value(ItemSummary::from(r))?))
        .collect::<Result<_, String>>()?;
    Ok(Value::Array(items))
}

/// What the user is looking at, as the app last reported it.
fn get_focus(inner: &Inner) -> Result<Value, String> {
    let f = inner.focus();
    let item = match &f.item {
        Some(s) => inner.store.read_item(s).map_err(|e| e.to_string())?.as_ref().map(ItemSummary::from),
        None => None,
    };
    Ok(json!({ "view": f.view, "docket": f.docket, "item": item, "section": f.section }))
}

/// Type `text` into item `slug`'s session, if it's running.
pub fn message_item(herdr: &dyn crate::session::Herdr, slug: &str, text: &str) -> Result<(), String> {
    let agent = crate::session::agent_name(slug);
    herdr.ensure_server()?;
    if !herdr.agent_alive(&agent) {
        return Err(format!("item `{slug}` has no running session; the user starts it from the item in Docket"));
    }
    herdr.prompt(&agent, text).map_err(|e| refused(&e, "the item's session is waiting on a dialog; ask the user to answer it: selecting the item shows its session in the Claude panel"))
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

/// Enable a plugin the user has just approved in Claude Code's dialog. What the dialog showed must be
/// true, so the variables named have to be the manifest's.
fn enable_plugin(inner: &Arc<Inner>, args: &Value) -> Result<Value, String> {
    let id = str_arg(args, "id")?;
    if str_arg(args, "summary")?.trim().is_empty() {
        return Err("`summary` must say what the plugin does".into());
    }
    let sorted = |mut v: Vec<String>| (v.sort(), v.dedup(), v).2;
    let p = inner.plugin_infos()?.into_iter().find(|p| p.id == id).ok_or_else(|| format!("no plugin `{id}`"))?;
    if let Some(e) = p.manifest_error {
        return Err(e);
    }
    let (told, wants) = (sorted(list_arg(args, "env")?), sorted(p.env));
    if args.get("env").is_none() || told != wants {
        return Err(format!("the plugin asks for these environment variables: [{}]. Tell the user, then call again with exactly those in `env`", wants.join(", ")));
    }
    inner.enable_plugin(&id)?;
    Ok(json!({ "enabled": id }))
}

/// Herdr's refusal to type into a session on a dialog, said for the orchestrator.
fn refused(e: &str, blocked: &str) -> String {
    if e.contains("agent_blocked") { blocked.to_string() } else { e.to_string() }
}

fn in_docket(r: &ItemRecord, docket: &str) -> bool {
    r.docket.as_ref().is_some_and(|b| b.name == docket)
}

/// Where an item stands, for the orchestrator: its step, attention status (`flow::attention`), the
/// sessions waiting on a dialog, and why it needs the user.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemState {
    step: crate::flow::Step,
    attention: Option<crate::flow::Attention>,
    waiting: Vec<Waiting>,
    #[serde(skip_serializing_if = "Option::is_none")]
    why: Option<String>,
}

/// A session waiting on a dialog: its Herdr agent, and what it asks when Claude said.
#[derive(Serialize)]
struct Waiting {
    agent: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    msg: Option<String>,
}

fn item_state(inner: &Inner, r: &ItemRecord, states: &[crate::delivery::AgentState]) -> ItemState {
    use crate::flow::Attention::*;
    let p = crate::flow::progress(&inner.store, &r.slug);
    let mine: Vec<_> = states.iter().filter(|s| s.slug.as_deref() == Some(r.slug.as_str())).cloned().collect();
    let code = crate::code::read(&inner.store, &r.slug);
    let attention = crate::flow::attention(r.status, &p, &mine, code.as_ref());
    let code_reasons: Vec<String> = code.as_ref().map(|c| crate::code::reasons(c, p.accepted, false)).unwrap_or_default().into_iter().map(|r| r.text).collect();
    let waiting: Vec<Waiting> = mine
        .iter()
        .filter(|s| s.status == "blocked")
        .map(|s| Waiting { agent: s.agent.clone(), kind: s.kind.clone(), msg: s.msg.clone() })
        .collect();
    let why = match attention {
        Some(NeedsYou) if !waiting.is_empty() => {
            let what: Vec<String> = waiting.iter().map(|w| w.msg.clone().or_else(|| w.kind.clone()).unwrap_or_else(|| "a dialog".into())).collect();
            Some(format!("its session waits on you: {}. The user answers in the item's session.", what.join("; ")))
        }
        Some(NeedsYou) if p.plan && !p.approved => Some("the plan waits for the user's approval".into()),
        Some(NeedsYou) if !code_reasons.is_empty() => Some(format!("its code needs the user: {}", code_reasons.join("; "))),
        Some(NeedsYou) => Some("the work started, but no session runs and nothing waits for review: start the item again, or submit the brief again".into()),
        Some(Verify) => Some("Claude stopped building: the item doc waits for the user's review (accept_work or keep_building)".into()),
        Some(Blocked) => Some(match code.as_ref().and_then(crate::code::waiting) {
            Some(w) => format!("the user accepted the work: {w}"),
            None => "the user accepted the work: it waits on what's outside Docket, such as its pull request, until they set the item done".into(),
        }),
        Some(Running) => Some("Claude is at work".into()),
        Some(Done) | None => None,
    };
    ItemState { step: crate::flow::step(&p), attention, waiting, why }
}

/// `v` (an item as JSON) with its [`ItemState`]'s fields.
fn with_state(inner: &Inner, r: &ItemRecord, states: &[crate::delivery::AgentState], v: Value) -> Result<Value, String> {
    let mut v = v;
    if let (Some(o), Value::Object(s)) = (v.as_object_mut(), to_value(item_state(inner, r, states))?) {
        o.extend(s);
    }
    Ok(v)
}

/// Items that need the user, in every docket.
fn list_attention(inner: &Inner) -> Result<Value, String> {
    use crate::flow::Attention::*;
    let states = crate::app::agent_statuses();
    let mut out = vec![];
    for r in inner.store.list_items().map_err(|e| e.to_string())? {
        if r.docket.is_none() {
            continue;
        }
        let s = item_state(inner, &r, &states);
        if matches!(s.attention, Some(NeedsYou | Verify)) {
            out.push(with_state(inner, &r, &states, to_value(ItemSummary::from(&r))?)?);
        }
    }
    Ok(Value::Array(out))
}

/// The `doc` an orchestrator doc tool works on: the item doc (the default), the plan or the brief.
fn user_doc_arg(args: &Value) -> Result<&'static str, String> {
    match args.get("doc").and_then(Value::as_str) {
        None | Some("item") => Ok(crate::itemdoc::DOC),
        Some("plan") => Ok(crate::itemdoc::PLAN),
        Some("brief") => Ok(crate::itemdoc::BRIEF),
        Some(d) => Err(format!("no doc `{d}`: \"item\", \"plan\" or \"brief\"")),
    }
}

/// The steps the user approves name the item in `item`, so Claude Code's dialog, which shows the
/// arguments, says which item it is. It has to be the item's own title.
fn check_title(inner: &Inner, slug: &str, args: &Value) -> Result<(), String> {
    let r = inner.store.read_item(slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
    if opt_str(args, "item").as_deref().map(str::trim) != Some(r.title.trim()) {
        return Err(format!(
            "`item` must be the item's title, so the user's dialog says which item this is: call again with `item` set to {:?}",
            r.title
        ));
    }
    Ok(())
}

/// Read one of the item's docs for the orchestrator, with its threads.
fn read_user_doc(inner: &Inner, slug: &str, doc: &str) -> Result<Value, String> {
    let tools = inner.tools();
    crate::itemdoc::ensure(&tools, &inner.store, slug)?;
    crate::itemdoc::ensure_brief(&tools, &inner.store, slug)?;
    let version = crate::itemdoc::versions(&tools, &inner.store, slug, doc)?.into_iter().next().map(|v| v.id);
    let threads: Vec<_> = crate::flow::read_comments(&inner.store, slug).threads.into_iter().filter(|t| t.doc == doc).collect();
    let mut v = json!({ "text": crate::itemdoc::read_file(&inner.store, slug, doc).unwrap_or_default(), "version": version, "threads": threads });
    if doc == crate::itemdoc::BRIEF {
        v["submitted"] = json!(crate::flow::read(&inner.store, slug).brief);
    }
    Ok(v)
}

/// Write one of the item's docs as the user, as the app's editor saves it.
fn write_user_doc(inner: &Inner, slug: &str, doc: &str, text: &str, summary: Option<String>) -> Result<Value, String> {
    let tools = inner.tools();
    let v = if doc == crate::itemdoc::BRIEF {
        crate::itemdoc::write_brief(&tools, &inner.store, slug, text)?
    } else {
        let summary = summary.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| {
            if doc == crate::itemdoc::PLAN { "Edited the plan" } else { "Edited the doc" }.into()
        });
        let v = crate::itemdoc::write_file(&tools, &inner.store, slug, doc, text, crate::flow::Author::You, &summary)?;
        crate::flow::mark_seen_doc(&inner.store, slug, doc, text)?;
        v
    };
    Ok(json!({ "version": v }))
}

/// Run one tool for `caller`, then tell the UI if it changed something.
pub fn call(inner: &Arc<Inner>, caller: &Caller, name: &str, args: &Value) -> Result<Value, String> {
    let r = run(inner, caller, name, args);
    if r.is_ok() && !READ_PREFIXES.iter().any(|p| name.starts_with(p)) {
        inner.notify("items-changed");
        inner.notify("dockets-changed");
    }
    r
}

fn run(inner: &Arc<Inner>, caller: &Caller, name: &str, args: &Value) -> Result<Value, String> {
    if !tools(caller).iter().any(|t| t["name"] == name) {
        return Err(format!("no tool `{name}` for this session"));
    }
    let orchestrator = *caller == Caller::Orchestrator;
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
        Caller::Item(_) => Err("no docket for this session".to_string()),
    };
    // An item session's tools act on its own item; the orchestrator names an item of the docket.
    let slug = || match caller {
        Caller::Item(s) => Ok(s.clone()),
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
        "get_item" => {
            let slug = slug()?;
            let r = inner.store.read_item(&slug).map_err(|e| e.to_string())?.ok_or_else(|| format!("no item `{slug}`"))?;
            with_state(inner, &r, &crate::app::agent_statuses(), get_item(inner, &slug)?)
        }
        "list_attention" => list_attention(inner),
        "submit_brief" => {
            let slug = slug()?;
            let text = match opt_str(args, "text") {
                Some(t) => t,
                None => {
                    crate::itemdoc::ensure_brief(&inner.tools(), &inner.store, &slug)?;
                    crate::itemdoc::read_brief(&inner.store, &slug).unwrap_or_default()
                }
            };
            to_value(inner.submit_brief(&slug, &text)?)
        }
        "start_item" => to_value(inner.start_item(&slug()?)?),
        "approve_plan" => {
            let slug = slug()?;
            check_title(inner, &slug, args)?;
            let approval: crate::flow::Approval = serde_json::from_value(json!(str_arg(args, "approval")?))
                .map_err(|_| "`approval` must be accept-edits, manual-edits or clear-accept-edits".to_string())?;
            let restarted = inner.approve_plan(&slug, approval)?;
            Ok(json!({ "approved": slug, "mode": approval.mode(), "newSession": restarted }))
        }
        "keep_planning" => Ok(json!({ "sent": inner.keep_planning(&slug()?)? })),
        "accept_work" => {
            let slug = slug()?;
            check_title(inner, &slug, args)?;
            inner.accept_work(&slug)?;
            Ok(json!({ "accepted": slug }))
        }
        "keep_building" => Ok(json!({ "sent": inner.keep_building(&slug()?)? })),
        "end_session" => {
            let force = args.get("force").and_then(Value::as_bool).unwrap_or(false);
            Ok(json!({ "notDeleted": inner.end_session(&slug()?, force)? }))
        }
        "start_over" => {
            let slug = slug()?;
            check_title(inner, &slug, args)?;
            let force = args.get("force").and_then(Value::as_bool).unwrap_or(false);
            Ok(json!({ "notDeleted": inner.start_over(&slug, force)? }))
        }
        "read_doc" if orchestrator => read_user_doc(inner, &slug()?, user_doc_arg(args)?),
        "write_doc" if orchestrator => write_user_doc(inner, &slug()?, user_doc_arg(args)?, &str_arg(args, "text")?, opt_str(args, "summary")),
        "edit_doc" if orchestrator => {
            let (slug, doc) = (slug()?, user_doc_arg(args)?);
            let all = args.get("all").and_then(Value::as_bool).unwrap_or(false);
            let now = crate::itemdoc::read_file(&inner.store, &slug, doc).unwrap_or_default();
            let next = crate::itemdoc::replaced(&now, &str_arg(args, "old")?, &str_arg(args, "new")?, all)?;
            write_user_doc(inner, &slug, doc, &next, opt_str(args, "summary"))
        }
        "list_versions" => to_value(crate::itemdoc::versions(&inner.tools(), &inner.store, &slug()?, user_doc_arg(args)?)?),
        "read_version" => {
            let text = crate::itemdoc::file_at(&inner.tools(), &inner.store, &slug()?, user_doc_arg(args)?, &str_arg(args, "id")?)?;
            Ok(json!({ "text": text }))
        }
        "restore_version" => {
            let (slug, doc) = (slug()?, user_doc_arg(args)?);
            crate::app::restore_version(&inner.tools(), &inner.store, &slug, doc, &str_arg(args, "id")?)?;
            Ok(json!({ "restored": str_arg(args, "id")? }))
        }
        "add_comment" if orchestrator => {
            let slug = slug()?;
            let c = crate::flow::NewComment {
                doc: doc_arg(args)?.into(),
                quote: str_arg(args, "quote")?,
                heading: opt_str(args, "heading"),
                body: str_arg(args, "body")?,
                ..Default::default()
            };
            to_value(crate::flow::add_comment(&inner.store, &slug, c, crate::flow::Author::You)?)
        }
        "reply_comment" if orchestrator => {
            let slug = slug()?;
            to_value(crate::flow::reply(&inner.store, &slug, &str_arg(args, "thread")?, &str_arg(args, "body")?, crate::flow::Author::You)?)
        }
        "resolve_thread" => {
            let slug = slug()?;
            to_value(crate::flow::resolve(&inner.store, &slug, &str_arg(args, "thread")?)?)
        }
        "discard_comment" => {
            let slug = slug()?;
            crate::flow::discard(&inner.store, &slug, &str_arg(args, "message")?)?;
            Ok(json!({ "discarded": str_arg(args, "message")? }))
        }
        "submit_comments" => Ok(json!({ "sent": crate::flow::submit(&inner.store, &slug()?)? })),
        "sync_docket" => {
            let d = docket()?;
            inner.sync_now(&d)?;
            let info = inner.docket_infos()?.into_iter().find(|i| i.record.name == d);
            to_value(info)
        }
        "check_tools" => to_value(inner.check_tools(args.get("force").and_then(Value::as_bool).unwrap_or(false))),
        "get_update" => to_value(inner.update_status()),
        "install_update" => {
            inner.install_update()?;
            Ok(json!({ "installing": true }))
        }
        "get_focus" => get_focus(inner),
        "list_dockets" => to_value(inner.docket_infos()?),
        "create_docket" => to_value(inner.create_docket(&str_arg(args, "workspace")?, &str_arg(args, "title")?, &str_arg(args, "plugin")?, &map_arg(args, "config")?)?),
        "update_docket" => to_value(inner.update_docket(&docket()?, opt_str(args, "title").as_deref(), &map_arg(args, "config")?)?),
        "set_docket_paused" => {
            let paused = args.get("paused").and_then(Value::as_bool).ok_or("`paused` is required")?;
            to_value(inner.set_docket_paused(&docket()?, paused)?)
        }
        "delete_docket" => {
            let d = docket()?;
            inner.delete_docket(&d)?;
            Ok(json!({ "deleted": d }))
        }
        "message_item" => {
            let slug = slug()?;
            message_item(&inner.herdr(), &slug, &str_arg(args, "text")?)?;
            Ok(json!({ "sent": slug }))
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
        "list_plugins" => to_value(inner.plugin_infos()?),
        "enable_plugin" => enable_plugin(inner, args),
        "disable_plugin" => {
            let id = str_arg(args, "id")?;
            inner.disable_plugin(&id)?;
            Ok(json!({ "disabled": id }))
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
        "report_prs" => {
            let list: Vec<(String, String)> = args
                .get("prs")
                .and_then(Value::as_array)
                .ok_or("`prs` must be a list of { url, title }")?
                .iter()
                .map(|p| (p.get("url").and_then(Value::as_str).unwrap_or("").to_string(), p.get("title").and_then(Value::as_str).unwrap_or("").to_string()))
                .collect();
            let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            to_value(json!({ "prs": crate::prs::report(&inner.store, &slug()?, &list, &crate::code::iso(now))? }))
        }
        "reply_pr_comment" => {
            let slug = slug()?;
            let mut mine: Vec<String> = crate::prs::read(&inner.store, &slug).prs.into_iter().map(|p| p.url).collect();
            mine.extend(crate::code::read(&inner.store, &slug).map(|c| c.prs.into_iter().map(|p| p.url).collect::<Vec<_>>()).unwrap_or_default());
            let in_reply_to = match args.get("in_reply_to") {
                Some(Value::Number(n)) => Some(n.to_string()),
                Some(Value::String(s)) if !s.trim().is_empty() => Some(s.trim().to_string()),
                _ => None,
            };
            let url = crate::prs::reply(&inner.tools(), &inner.store, &slug, &mine, &str_arg(args, "url")?, in_reply_to.as_deref(), &str_arg(args, "body")?)?;
            Ok(json!({ "posted": url }))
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
        "list_workspaces" => to_value(inner.workspace_infos()?),
        "create_workspace" => to_value(inner.create_workspace(&str_arg(args, "title")?, &str_arg(args, "folder")?)?),
        "update_workspace" => {
            let n = str_arg(args, "name")?;
            if let Some(f) = opt_str(args, "folder") {
                crate::workspace::set_folder(&inner.store, &n, &f).map_err(|e| e.to_string())?;
            }
            if let Some(a) = opt_str(args, "agent") {
                crate::workspace::set_agent(&inner.store, &n, &a).map_err(|e| e.to_string())?;
            }
            if let Some(t) = opt_str(args, "title") {
                inner.rename_workspace(&n, &t)?;
            }
            to_value(crate::workspace::read(&inner.store, &n).map_err(|e| e.to_string())?)
        }
        "remove_workspace" => {
            let n = str_arg(args, "name")?;
            crate::workspace::remove(&inner.store, &n).map_err(|e| e.to_string())?;
            Ok(json!({ "removed": n }))
        }
        "list_agents" => to_value(inner.agent_infos()?),
        "create_agent" => {
            let n = str_arg(args, "name")?;
            crate::agent::copy(&inner.store, &opt_str(args, "from").unwrap_or_else(|| crate::agent::BUILD.into()), &n)?;
            Ok(json!({ "created": n, "dir": crate::agent::dir(&inner.store).join(&n) }))
        }
        "remove_agent" => {
            let n = str_arg(args, "name")?;
            crate::agent::remove(&inner.store, &n)?;
            Ok(json!({ "removed": n }))
        }
        "write_config_file" => {
            let owner = serde_json::from_value(json!(str_arg(args, "owner")?)).map_err(|_| "owner must be `agent` or `workspace`")?;
            let (n, path) = (str_arg(args, "name")?, str_arg(args, "path")?);
            let text = opt_str(args, "text");
            crate::configfile::write(&inner.store, owner, &n, &path, text.as_deref())?;
            Ok(json!({ "written": path }))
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

/// Permission rules a session's settings need: every Docket tool runs without asking, except the
/// orchestrator's that [`asks`]: every write but the few in `NO_ASK`. Claude Code asks for those
/// every time: an ask rule beats an allow rule, a saved "don't ask again" included. Only the
/// orchestrator's settings take the ask rules, so item sessions' tools of the same name don't ask.
pub fn allow_rules() -> Vec<String> {
    vec![format!("mcp__{SERVER}")]
}
pub fn ask_rules() -> Vec<String> {
    tools(&Caller::Orchestrator)
        .iter()
        .filter_map(|t| t["name"].as_str())
        .filter(|n| asks(n))
        .map(|n| format!("mcp__{SERVER}__{n}"))
        .collect()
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
    connected_at(&socket_path(store), caller)
}

fn connected_at(socket: &Path, caller: &Caller) -> bool {
    let prefix = format!("{}.", caller.id());
    let Ok(entries) = std::fs::read_dir(shims_dir(socket)) else { return false };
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

// ---- Telling a session its tools are missing -------------------------------

/// How long a prompt waits for the tools: Claude takes prompts while its MCP servers still start.
const TOOLS_WAIT: Duration = Duration::from_secs(10);

/// Where `caller`'s session notes that it took a prompt without its tools.
fn missing_path(socket: &Path, caller: &Caller) -> PathBuf {
    shims_dir(socket).join(format!("{}.missing", caller.id()))
}

pub(crate) fn mark_missing(socket: &Path, caller: &Caller) -> io::Result<()> {
    std::fs::create_dir_all(shims_dir(socket))?;
    std::fs::write(missing_path(socket, caller), "")
}

/// Whether `caller`'s session last took a prompt without its tools. Forgets it.
pub fn take_missing(store: &Store, caller: &Caller) -> bool {
    std::fs::remove_file(missing_path(&socket_path(store), caller)).is_ok()
}

/// A `UserPromptSubmit` hook command that tells Claude, and the user, when `caller`'s tools aren't
/// connected. It never blocks the prompt: the user can work out with Claude what's wrong. `config`
/// is the session's MCP config file. If the check can't run, Claude is told that instead.
pub fn check_hook(exe: &Path, socket: &Path, caller: &Caller, config: &Path) -> String {
    use crate::hooks::sh_quote;
    let [q_exe, socket, q_config] = [exe, socket, config].map(|p| sh_quote(&p.display().to_string()));
    let failed = format!(
        "Docket couldn't check whether its tools are connected, because {} didn't run. It also runs the tools, so \
         they're probably missing. {HELP}",
        exe.display()
    );
    format!(
        "{q_exe} check-tools --socket {socket} --as {} --config {q_config} || echo {}",
        sh_quote(&caller.id()),
        sh_quote(&failed)
    )
}

/// What Claude does about missing tools.
const HELP: &str = "Tell the user, and help them find out why and fix it. Until the tools are back, don't do Docket's \
    work another way, such as by editing its files or with scripts.";

/// `docket check-tools --socket <path> --as <caller> --config <path>`: [`check_hook`]'s check. Prints
/// the hook's answer, or nothing when all is well.
pub fn check_main(args: &[String]) -> i32 {
    let config = args.iter().skip_while(|a| *a != "--config").nth(1);
    let (Some((socket, caller)), Some(config)) = (parse_args(args), config) else {
        eprintln!("usage: docket check-tools --socket <path> --as orchestrator|item:<slug> --config <path>");
        return 1;
    };
    if let Some(v) = check(&socket, &caller, Path::new(config), TOOLS_WAIT) {
        println!("{v}");
    }
    0
}

fn check(socket: &Path, caller: &Caller, config: &Path, wait: Duration) -> Option<Value> {
    let context = |text: String| json!({ "hookEventName": "UserPromptSubmit", "additionalContext": text });
    let known = missing_path(socket, caller);
    // Once they're known to be missing, waiting again would hold up every message.
    let wait = if known.exists() { Duration::ZERO } else { wait };
    let start = std::time::Instant::now();
    while !connected_at(socket, caller) {
        if start.elapsed() < wait {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        }
        let _ = mark_missing(socket, caller);
        let app = if UnixStream::connect(socket).is_ok() { "is running and answering" } else { "isn't answering" };
        let text = format!(
            "Docket's MCP tools (`mcp__{SERVER}__*`) aren't connected to this session. {HELP}\n\n\
             - Claude Code starts them from {config}: the `{SERVER}` server there is a program that passes each call to \
             the Docket app over the socket {socket}. The app {app} on it now.\n\
             - To see why the server fails, run its command and args from that file yourself, with an MCP \
             `initialize` request on stdin. It should answer at once.\n\
             - The user can type `/mcp reconnect {SERVER}`, which keeps this chat (you can't run it). Quitting and \
             reopening Docket starts a new chat with the tools started afresh.",
            config = config.display(),
            socket = socket.display(),
        );
        return Some(json!({
            "systemMessage": format!("Docket's tools aren't connected. Claude knows, and can help you fix it. To reconnect them, type /mcp reconnect {SERVER}."),
            "hookSpecificOutput": context(text),
        }));
    }
    std::fs::remove_file(known).ok()?;
    Some(json!({ "hookSpecificOutput": context("Docket's MCP tools are connected again. Use them as usual.".into()) }))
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

/// `--socket <path> --as <caller>`.
fn parse_args(args: &[String]) -> Option<(PathBuf, Caller)> {
    let mut socket = None;
    let mut caller = None;
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--socket" => socket = it.next().map(PathBuf::from),
            "--as" => caller = it.next().and_then(|c| Caller::parse(c).ok()),
            _ => {}
        }
    }
    Some((socket?, caller?))
}

/// `docket mcp --socket <path> --as <caller>`: MCP over stdin and stdout. Returns the exit code.
pub fn shim_main(args: &[String]) -> i32 {
    let Some((socket, caller)) = parse_args(args) else {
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

    #[test]
    fn the_lifecycle_doc_lists_every_tool_and_event() {
        let doc = include_str!("../../docs/lifecycle.md");
        for t in tools(&Caller::Item("manual-aaaaaaaaaaaa".into())) {
            let name = t["name"].as_str().unwrap();
            assert!(doc.contains(&format!("`{name}`")), "{name}");
        }
        // The orchestrator's table: each tool once, bold when it asks, with its kind.
        let kinds = [(Kind::Read, "read"), (Kind::Write, "write"), (Kind::Destructive, "destructive")];
        for t in tools(&Caller::Orchestrator) {
            let name = t["name"].as_str().unwrap();
            let cell = if asks(name) { format!("**`{name}`**") } else { format!("`{name}`") };
            let k = kinds.iter().find(|(k, _)| Some(*k) == kind(name)).unwrap().1;
            assert!(doc.contains(&format!("| {cell} | {k} |")), "{name}: the doc's row should be `| {cell} | {k} |`");
        }
        for (event, _) in crate::events::DEFAULT_SKILLS {
            assert!(doc.contains(&format!("| `{event}` | `on-{}` |", event.replace(['.', '_'], "-"))), "{event}");
        }
    }

    fn setup() -> (tempfile::TempDir, Arc<Inner>) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        // A source plugin that never needs to run: these tests only make and change dockets.
        let dir = store.source_plugin_dir("fake");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("plugin.json"),
            r#"{"apiVersion":1,"id":"fake","name":"Fake","exec":"./missing","intervalSeconds":300,
                "config":[{"key":"repo","label":"Repository"},
                          {"key":"kind","label":"Kind","type":"choices","default":"pr","options":[{"value":"pr","label":"PR"},{"value":"issue","label":"Issue"}]}]}"#,
        )
        .unwrap();
        crate::docket::tests::plain(&store, "web");
        crate::docket::tests::plain(&store, "ops");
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
        // Dockets no longer have sessions of their own.
        for bad in ["", "item:", "item:../x", "item:x:nope", "item::plan", "settings", "docket", "docket:web", "orchestrator:x", "task:x:t1"] {
            assert!(Caller::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn item_sessions_only_get_their_own_item() {
        let item = names(&Caller::Item("manual-aaaaaaaaaaaa".into()));
        assert_eq!(
            item,
            ["get_item", "tag_item", "set_item_status", "read_doc", "edit_doc", "write_doc", "reply_comment", "add_comment", "report_prs", "reply_pr_comment"]
        );
        assert!(!item.iter().any(|t| t.contains("resolve") || t.contains("merge")), "only the user resolves threads and merges");
        for t in tools(&Caller::Item("x".into())) {
            assert!(t["inputSchema"]["properties"].get("slug").is_none(), "{t}");
            // Replying posts on GitHub: plan mode refuses it, and it asks unless the agent allows it.
            let posts = t["name"] == "reply_pr_comment";
            assert_eq!(t["annotations"]["readOnlyHint"], !posts, "plan mode refuses it otherwise: {t}");
        }
        assert!(crate::agent::Output::Comment.rules().contains(&"mcp__docket__reply_pr_comment"));
    }

    #[test]
    fn an_item_session_reports_its_own_pull_requests() {
        let (_t, inner) = setup();
        let (a, b) = ("manual-aaaaaaaaaaaa", "manual-bbbbbbbbbbbb");
        let me = Caller::Item(a.into());
        let prs = json!({ "slug": b, "prs": [
            { "url": "https://github.com/o/n/pull/7/files", "title": "Part 1" },
            { "url": "https://github.com/o/n/pull/8", "title": "Part 2" },
        ] });
        let r = call(&inner, &me, "report_prs", &prs).unwrap();
        assert_eq!(r["prs"].as_array().unwrap().len(), 2);
        assert_eq!(r["prs"][0]["url"], "https://github.com/o/n/pull/7");
        assert!(crate::prs::read(&inner.store, b).prs.is_empty(), "not the other item");
        // The item shows them, and Accept passes them on.
        let c = crate::code::with_reported(&inner.store, a).unwrap();
        assert_eq!(c.reported.iter().map(|p| p.title.as_str()).collect::<Vec<_>>(), ["Part 1", "Part 2"]);
        assert_eq!(crate::prs::as_data(&inner.store, a)[1], json!({ "url": "https://github.com/o/n/pull/8", "title": "Part 2" }));
        assert!(call(&inner, &me, "report_prs", &json!({ "prs": [{ "url": "#7", "title": "x" }] })).unwrap_err().contains("isn't a link"));
        // Replies only go on its own pull requests.
        let e = call(&inner, &me, "reply_pr_comment", &json!({ "url": "https://github.com/o/n/pull/9", "body": "hi" })).unwrap_err();
        assert!(e.contains("isn't one of this item's"), "{e}");
    }

    #[test]
    fn the_orchestrator_names_the_docket_of_what_it_acts_on() {
        let all = tools(&Caller::Orchestrator);
        let names: Vec<&str> = all.iter().map(|t| t["name"].as_str().unwrap()).collect();
        for want in ["get_focus", "list_dockets", "create_docket", "update_docket", "delete_docket", "create_workspace", "update_workspace", "write_config_file", "message_item", "enable_plugin", "disable_plugin", "set_app_settings",
            "submit_brief", "approve_plan", "accept_work", "start_over", "read_doc", "edit_doc", "resolve_thread", "sync_docket", "check_tools", "install_update"] {
            assert!(names.contains(&want), "missing {want}: {names:?}");
        }
        let global = ["get_focus", "list_dockets", "create_docket", "list_plugins", "enable_plugin", "disable_plugin", "get_app_settings", "set_app_settings",
            "list_workspaces", "create_workspace", "update_workspace", "remove_workspace", "list_agents", "create_agent", "remove_agent", "write_config_file",
            "list_attention", "check_tools", "get_update", "install_update"];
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
        assert!(call(&inner, &me, "create_docket", &json!({ "title": "x", "plugin": "fake" })).unwrap_err().contains("no tool"));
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
    fn the_orchestrator_sets_up_workspaces_agents_and_dockets_with_the_apps_checks() {
        let (_t, inner) = setup();
        let me = Caller::Orchestrator;
        let run = |tool: &str, args: Value| call(&inner, &me, tool, &args);
        crate::agent::ensure_defaults(&inner.store).unwrap();
        inner.store.enable("fake").unwrap();
        let code = tempfile::tempdir().unwrap();
        let folder = code.path().canonicalize().unwrap();

        assert!(run("create_workspace", json!({ "title": "site", "folder": "/" })).unwrap_err().contains("too much"), "folders are checked");
        assert_eq!(run("create_workspace", json!({ "title": "site", "folder": folder })).unwrap()["folder"], json!(folder));
        assert!(run("create_workspace", json!({ "title": "site", "folder": folder })).unwrap_err().contains("already exists"));

        run("create_agent", json!({ "name": "reviewer" })).unwrap();
        assert!(run("update_workspace", json!({ "name": "site", "agent": "nobody" })).unwrap_err().contains("no agent"));
        assert!(run("update_workspace", json!({ "name": "site", "folder": "/nowhere" })).unwrap_err().contains("no folder"));
        run("update_workspace", json!({ "name": "site", "agent": "reviewer" })).unwrap();
        let file = |owner: &str, name: &str, path: &str, text: &str| run("write_config_file", json!({ "owner": owner, "name": name, "path": path, "text": text }));
        file("workspace", "site", "settings.json", "{\"permissions\":{\"allow\":[\"Bash(make:*)\"]}}").unwrap();
        assert!(file("workspace", "site", "workspace.json", "{}").is_err(), "Docket's record isn't one of the files");
        assert!(file("agent", "reviewer", "settings.json", "[]").is_err());

        let new = json!({ "workspace": "nope", "title": "My PRs", "plugin": "fake", "config": { "repo": "o/n" } });
        assert!(run("create_docket", new.clone()).unwrap_err().contains("no workspace `nope`"));
        let mut new = new;
        new["workspace"] = json!("site");
        let made = run("create_docket", new).unwrap();
        assert_eq!((&made["name"], &made["title"], &made["workspace"]), (&json!("my-prs"), &json!("My PRs"), &json!("site")), "the result says the id");
        assert_eq!(run("update_workspace", json!({ "name": "site", "title": "The Site" })).unwrap()["title"], "The Site");
        run("update_workspace", json!({ "name": "site", "title": "site" })).unwrap();
        let w = run("list_workspaces", json!({})).unwrap();
        assert_eq!((&w[0]["openItems"], &w[0]["agents"]["build"]), (&json!([]), &json!("reviewer")));
        assert_eq!((&w[0]["worktrees"], &w[0]["problem"]), (&json!(false), &Value::Null), "a plain folder");
        assert!(run("remove_workspace", json!({ "name": "site" })).unwrap_err().contains("in use by docket My PRs"));
        assert!(run("remove_agent", json!({ "name": "reviewer" })).unwrap_err().contains("in use by workspace site"));
        run("delete_docket", json!({ "docket": "my-prs" })).unwrap();
        run("remove_workspace", json!({ "name": "site" })).unwrap();
        run("remove_agent", json!({ "name": "reviewer" })).unwrap();
        assert!(run("remove_agent", json!({ "name": "build" })).is_err(), "Docket's own stay");
        for t in ["delete_docket", "create_workspace", "update_workspace", "remove_workspace", "remove_agent", "write_config_file"] {
            assert!(ask_rules().contains(&format!("mcp__docket__{t}")), "{t} asks");
        }
    }

    #[test]
    fn every_orchestrator_tool_says_whether_it_reads_or_writes() {
        for t in tools(&Caller::Orchestrator) {
            let n = t["name"].as_str().unwrap();
            let k = kind(n).unwrap_or_else(|| panic!("{n} has no kind"));
            let a = &t["annotations"];
            assert_eq!(a["readOnlyHint"], k == Kind::Read, "{n}: plan mode goes by this");
            if k != Kind::Read {
                assert_eq!(a["destructiveHint"], k == Kind::Destructive, "{n}: MCP takes a silent write as destructive");
            }
            assert_eq!(READ_PREFIXES.iter().any(|p| n.starts_with(p)), k == Kind::Read, "{n}: a read's name says so, and only a read's");
            if k == Kind::Read {
                assert!(!asks(n), "{n}: reading never asks");
            }
            if k == Kind::Destructive {
                assert!(asks(n), "{n}: destructive tools always ask");
            }
        }
        for n in NO_ASK {
            assert_eq!(kind(n), Some(Kind::Write), "{n} is a write that doesn't ask");
        }
    }

    #[test]
    fn these_orchestrator_tools_ask_and_no_others() {
        let mut want = vec![
            // An item's flow and docs.
            "submit_brief", "start_item", "approve_plan", "keep_planning", "accept_work", "keep_building", "end_session", "start_over",
            "edit_doc", "write_doc", "restore_version", "add_comment", "reply_comment", "resolve_thread", "discard_comment", "submit_comments",
            // Deleting, running new code, and what sessions may do.
            "delete_docket", "enable_plugin", "create_workspace", "update_workspace", "remove_workspace", "remove_agent", "write_config_file",
            // Setting up dockets, plugins and agents.
            "create_docket", "update_docket", "disable_plugin", "create_agent",
            // The app.
            "set_app_settings", "install_update",
        ];
        let mut got: Vec<String> = ask_rules().into_iter().map(|r| r.trim_start_matches("mcp__docket__").to_string()).collect();
        want.sort();
        got.sort();
        assert_eq!(got, want);
    }

    /// An item with a plan, in docket `web`.
    fn planned(inner: &Inner) -> &'static str {
        let slug = "manual-aaaaaaaaaaaa";
        let tools = inner.tools();
        crate::itemdoc::write_file(&tools, &inner.store, slug, crate::itemdoc::PLAN, "# Plan\n\nUse a queue.\n", crate::flow::Author::Claude, "Plan").unwrap();
        slug
    }

    #[test]
    fn the_orchestrator_works_an_items_docs_as_the_user() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        let run = |tool: &str, mut args: Value| {
            args["docket"] = json!("web");
            args["slug"] = json!("manual-aaaaaaaaaaaa");
            call(&inner, &o, tool, &args)
        };
        let b = run("read_doc", json!({ "doc": "brief" })).unwrap();
        assert!(b["text"].as_str().unwrap().starts_with("# "), "the brief starts from the item: {b}");
        assert_eq!(b["submitted"], Value::Null);
        run("write_doc", json!({ "doc": "brief", "text": "# Login\n\nKeep sessions.\n" })).unwrap();
        run("edit_doc", json!({ "doc": "brief", "old": "Keep sessions.", "new": "Keep sessions a week." })).unwrap();
        assert_eq!(crate::itemdoc::read_brief(&inner.store, "manual-aaaaaaaaaaaa").unwrap(), "# Login\n\nKeep sessions a week.\n");
        let v = run("list_versions", json!({ "doc": "brief" })).unwrap();
        assert_eq!(v[0]["author"], "you");

        planned(&inner);
        assert!(run("write_doc", json!({ "doc": "brief", "text": "x" })).unwrap_err().contains("read-only"), "the same rule as the editor");
        let t = run("add_comment", json!({ "doc": "plan", "quote": "a queue", "body": "Why a queue?" })).unwrap();
        assert_eq!((t["by"].as_str(), t["messages"][0]["state"].as_str()), (Some("you"), Some("queued")), "queued until sent, as in the app");
        let p = run("read_doc", json!({ "doc": "plan" })).unwrap();
        assert_eq!(p["threads"][0]["id"], t["id"]);
        run("reply_comment", json!({ "thread": t["id"], "body": "And how big?" })).unwrap();
        let m = crate::flow::read_comments(&inner.store, "manual-aaaaaaaaaaaa").threads[0].messages[1].id.clone();
        run("discard_comment", json!({ "message": m })).unwrap();
        assert_eq!(run("keep_planning", json!({})).unwrap()["sent"], 1);
        assert!(run("keep_planning", json!({})).unwrap_err().contains("comment on the plan first"));
        run("resolve_thread", json!({ "thread": t["id"] })).unwrap();

        run("edit_doc", json!({ "doc": "plan", "old": "a queue", "new": "a bounded queue" })).unwrap();
        let v = run("list_versions", json!({ "doc": "plan" })).unwrap();
        assert_eq!((v[0]["author"].as_str(), v[0]["summary"].as_str()), (Some("you"), Some("Edited the plan")));
        assert_eq!(run("read_version", json!({ "doc": "plan", "id": v[1]["id"] })).unwrap()["text"], "# Plan\n\nUse a queue.\n");
        run("restore_version", json!({ "doc": "plan", "id": v[1]["id"] })).unwrap();
        assert_eq!(crate::itemdoc::read_file(&inner.store, "manual-aaaaaaaaaaaa", crate::itemdoc::PLAN).unwrap(), "# Plan\n\nUse a queue.\n");
        assert!(run("read_doc", json!({ "doc": "notes" })).unwrap_err().contains("no doc"));
        // Only for items of the docket named.
        let other = json!({ "docket": "web", "slug": "manual-cccccccccccc" });
        assert!(call(&inner, &o, "read_doc", &other).unwrap_err().contains("no item `manual-cccccccccccc` in docket `web`"));
    }

    #[test]
    fn approving_and_accepting_name_the_item_and_refusing_changes_nothing() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        let slug = "manual-aaaaaaaaaaaa";
        let title = inner.store.read_item(slug).unwrap().unwrap().title;
        let run = |tool: &str, mut args: Value| {
            args["docket"] = json!("web");
            args["slug"] = json!(slug);
            call(&inner, &o, tool, &args)
        };
        let approve = |item: &str| run("approve_plan", json!({ "item": item, "approval": "accept-edits" }));
        assert!(approve(&title).unwrap_err().contains("no plan"), "nothing to approve yet");
        planned(&inner);
        let e = approve("Some other item").unwrap_err();
        assert!(e.contains("`item` must be the item's title") && e.contains(&title), "{e}");
        assert!(run("approve_plan", json!({ "approval": "accept-edits" })).is_err());
        assert!(run("approve_plan", json!({ "item": title, "approval": "yes" })).unwrap_err().contains("accept-edits"));
        assert_eq!(crate::flow::read(&inner.store, slug).mode, None, "refused: still planning");
        assert!(run("accept_work", json!({ "item": title })).unwrap_err().contains("nothing built"));

        let r = approve(&title).unwrap();
        assert_eq!((r["mode"].as_str(), r["newSession"].as_bool()), (Some("acceptEdits"), Some(false)));
        assert!(approve(&title).unwrap_err().contains("already approved"));
        assert!(run("accept_work", json!({ "item": title })).unwrap_err().contains("nothing built"));
        crate::itemdoc::write(&inner.tools(), &inner.store, slug, "# Built\n", crate::flow::Author::Claude, "Built").unwrap();
        assert!(run("keep_building", json!({})).unwrap_err().contains("comment on the doc or edit it"));
        run("edit_doc", json!({ "old": "Built", "new": "Built, with retries" })).unwrap();
        assert_eq!(run("keep_building", json!({})).unwrap()["sent"], 0, "the user's edits went, as a prompt");
        assert!(run("accept_work", json!({ "item": "x" })).unwrap_err().contains("title"));
        assert!(!crate::flow::progress(&inner.store, slug).accepted);
        run("accept_work", json!({ "item": title })).unwrap();
        assert!(crate::flow::progress(&inner.store, slug).accepted);
        let it = run("get_item", json!({})).unwrap();
        assert_eq!((it["step"].as_str(), it["attention"].as_str()), (Some("review"), Some("blocked")));

        assert!(run("start_over", json!({ "item": "x" })).unwrap_err().contains("title"));
        assert!(crate::flow::progress(&inner.store, slug).accepted, "refused: nothing forgotten");
    }

    #[test]
    fn accepting_waits_for_claude_to_stop() {
        let (_t, inner) = setup();
        let slug = "manual-dddddddddddd";
        let mut i = sample_item(slug);
        i.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd: inner.store.docket_item_dir("web", slug), dirs: vec![] });
        inner.store.write_item(&i).unwrap();
        let tools = inner.tools();
        crate::itemdoc::write_file(&tools, &inner.store, slug, crate::itemdoc::PLAN, "# Plan\n", crate::flow::Author::Claude, "").unwrap();
        crate::flow::approve(&inner.store, slug, crate::flow::Approval::AcceptEdits).unwrap();
        crate::itemdoc::write(&tools, &inner.store, slug, "# Built\n", crate::flow::Author::Claude, "").unwrap();
        let state = |status: &str| crate::delivery::AgentState {
            agent: crate::session::agent_name(slug),
            slug: Some(slug.into()),
            status: status.into(),
            kind: Some("permission".into()),
            msg: Some("Allow Bash(npm test)?".into()),
            ..Default::default()
        };
        let args = json!({ "docket": "web", "slug": slug, "item": i.title });
        crate::app::report_agent_state(state("blocked"));
        let att = call(&inner, &Caller::Orchestrator, "list_attention", &json!({})).unwrap();
        let mine = att.as_array().unwrap().iter().find(|a| a["slug"] == slug).unwrap().clone();
        assert_eq!((mine["attention"].as_str(), mine["waiting"][0]["msg"].as_str()), (Some("needs_you"), Some("Allow Bash(npm test)?")));
        assert!(mine["why"].as_str().unwrap().contains("Allow Bash(npm test)?"));
        crate::app::report_agent_state(state("working"));
        assert!(call(&inner, &Caller::Orchestrator, "accept_work", &args).unwrap_err().contains("still at work"));
        crate::app::report_agent_state(state("idle"));
        let att = call(&inner, &Caller::Orchestrator, "list_attention", &json!({})).unwrap();
        assert_eq!(att.as_array().unwrap().iter().find(|a| a["slug"] == slug).unwrap()["attention"], "verify");
        call(&inner, &Caller::Orchestrator, "accept_work", &args).unwrap();
    }

    #[test]
    fn code_that_needs_the_user_is_listed_with_its_reason() {
        use crate::code::{Ci, CodeState, Pr};
        let (_t, inner) = setup();
        let slug = "manual-eeeeeeeeeeee";
        let mut i = sample_item(slug);
        i.docket = Some(crate::store::DocketBinding { name: "web".into(), cwd: inner.store.docket_item_dir("web", slug), dirs: vec![] });
        inner.store.write_item(&i).unwrap();
        let tools = inner.tools();
        crate::itemdoc::write_file(&tools, &inner.store, slug, crate::itemdoc::PLAN, "# Plan\n", crate::flow::Author::Claude, "").unwrap();
        crate::flow::approve(&inner.store, slug, crate::flow::Approval::AcceptEdits).unwrap();
        crate::itemdoc::write(&tools, &inner.store, slug, "# Built\n", crate::flow::Author::Claude, "").unwrap();
        crate::flow::accept(&inner.store, slug, "# Built\n").unwrap();
        let code = |ci: &str| {
            let failing = if ci == "failing" { vec![crate::code::Check { name: "test".into(), url: None }] } else { vec![] };
            let c = CodeState {
                branch: Some("b".into()),
                upstream: Some("origin/b".into()),
                prs: vec![Pr { number: 9, state: "open".into(), review: Some("review_required".into()), mergeable: "clean".into(), ci: Ci { state: ci.into(), failing }, ..Default::default() }],
                ..Default::default()
            };
            std::fs::write(inner.store.item_dir(slug).join(crate::code::FILE), serde_json::to_vec(&c).unwrap()).unwrap();
        };
        let listed = || call(&inner, &Caller::Orchestrator, "list_attention", &json!({})).unwrap().as_array().unwrap().iter().find(|a| a["slug"] == slug).cloned();

        code("pending");
        assert!(listed().is_none(), "CI pending and waiting on review stay quiet");
        let item = call(&inner, &Caller::Orchestrator, "get_item", &json!({ "docket": "web", "slug": slug })).unwrap();
        assert_eq!(item["attention"], "blocked");
        assert!(item["why"].as_str().unwrap().contains("#9 waits on review; CI pending"), "{}", item["why"]);

        code("failing");
        let mine = listed().expect("listed");
        assert_eq!(mine["attention"], "needs_you");
        assert!(mine["why"].as_str().unwrap().contains("#9: CI failed (test)"), "{}", mine["why"]);
    }

    #[test]
    fn deleting_a_docket_is_refused_while_an_item_has_a_session() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        let mut i = inner.store.read_item("manual-aaaaaaaaaaaa").unwrap().unwrap();
        i.session = Some("dk-x".into());
        inner.store.write_item(&i).unwrap();
        let e = call(&inner, &o, "delete_docket", &json!({ "docket": "web" })).unwrap_err();
        assert!(e.contains("end the Claude sessions") && e.contains(&i.title), "{e}");
        assert!(inner.store.read_docket("web").unwrap().is_some(), "refused: nothing deleted");
        call(&inner, &o, "delete_docket", &json!({ "docket": "ops" })).unwrap();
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
        assert!(call(&inner, &o, "list_items", &json!({ "docket": "nope" })).unwrap_err().contains("no docket `nope`"));
        assert!(call(&inner, &o, "list_items", &json!({ "docket": "../x" })).is_err());
        let other = json!({ "docket": "web", "slug": "manual-cccccccccccc", "set": { "x": "y" } });
        assert!(call(&inner, &o, "tag_item", &other).unwrap_err().contains("no item `manual-cccccccccccc` in docket `web`"));
        assert!(call(&inner, &o, "get_item", &json!({ "docket": "web", "slug": "manual-cccccccccccc" })).is_err());
        assert!(inner.store.read_item("manual-cccccccccccc").unwrap().unwrap().user_tags.get("x").is_none());
        call(&inner, &o, "tag_item", &json!({ "docket": "ops", "slug": "manual-cccccccccccc", "set": { "x": "y" } })).unwrap();
        assert_eq!(inner.store.read_item("manual-cccccccccccc").unwrap().unwrap().user_tags["x"], "y");
    }

    #[test]
    fn focus_is_what_the_app_last_reported() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        assert_eq!(call(&inner, &o, "get_focus", &json!({})).unwrap(), json!({ "view": null, "docket": null, "item": null, "section": null }));
        let item = |s: &str| crate::app::Focus { view: Some("item".into()), docket: Some("web".into()), item: Some(s.into()), section: None };
        inner.set_focus(item("manual-aaaaaaaaaaaa"));
        let f = call(&inner, &o, "get_focus", &json!({})).unwrap();
        assert_eq!((f["view"].as_str(), f["docket"].as_str(), f["item"]["slug"].as_str()), (Some("item"), Some("web"), Some("manual-aaaaaaaaaaaa")));
        assert!(f["item"].get("payload").is_none());
        inner.set_focus(item("gone-aaaaaaaaaaaa"));
        assert_eq!(call(&inner, &o, "get_focus", &json!({})).unwrap()["item"], Value::Null, "an item that's gone is none");
        inner.set_focus(crate::app::Focus { view: Some("settings".into()), section: Some("plugins".into()), ..Default::default() });
        let f = call(&inner, &o, "get_focus", &json!({})).unwrap();
        assert_eq!((f["view"].as_str(), f["section"].as_str()), (Some("settings"), Some("plugins")), "it knows the user is on Settings");
    }

    #[test]
    fn messages_reach_running_sessions_only() {
        use crate::session::tests::FakeHerdr;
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
    }

    #[test]
    fn enabling_a_plugin_says_what_it_gets_and_a_change_turns_it_off() {
        let (_t, inner) = setup();
        let o = Caller::Orchestrator;
        let dir = inner.store.source_plugin_dir("linear");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("plugin.json"), r#"{"apiVersion":1,"id":"linear","name":"Linear","exec":"./missing","intervalSeconds":300,"env":["LINEAR_API_KEY"]}"#).unwrap();
        let on = || inner.store.is_enabled("linear").unwrap();
        let args = |env: Value| json!({ "id": "linear", "summary": "Reads your Linear issues", "env": env });

        let e = call(&inner, &o, "enable_plugin", &args(json!([]))).unwrap_err();
        assert!(e.contains("LINEAR_API_KEY") && !on(), "the dialog must have named it: {e}");
        assert!(call(&inner, &o, "enable_plugin", &json!({ "id": "linear", "env": ["LINEAR_API_KEY"] })).is_err() && !on());
        call(&inner, &o, "enable_plugin", &args(json!(["LINEAR_API_KEY"]))).unwrap();
        assert!(on());
        // The session may edit the plugin, and that turns it off.
        std::fs::write(dir.join("extra.py"), "x").unwrap();
        assert!(!on());
        call(&inner, &o, "enable_plugin", &args(json!(["LINEAR_API_KEY"]))).unwrap();
        call(&inner, &o, "disable_plugin", &json!({ "id": "linear" })).unwrap();
        assert!(!on());
        assert!(call(&inner, &o, "enable_plugin", &json!({ "id": "nope", "summary": "x", "env": [] })).unwrap_err().contains("no plugin `nope`"));
        // Item sessions can't.
        assert!(call(&inner, &Caller::Item("manual-aaaaaaaaaaaa".into()), "enable_plugin", &args(json!(["LINEAR_API_KEY"]))).unwrap_err().contains("no tool"));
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
    fn dockets_are_checked_against_their_plugin() {
        let (_t, inner) = setup();
        let run = |tool: &str, args: Value| call(&inner, &Caller::Orchestrator, tool, &args);
        let code = tempfile::tempdir().unwrap();
        run("create_workspace", json!({ "title": "code", "folder": code.path() })).unwrap();
        let make = json!({ "workspace": "code", "title": "prs", "plugin": "fake", "config": { "repo": "o/n" } });
        assert!(run("create_docket", make.clone()).unwrap_err().contains("not enabled"));
        inner.store.enable("fake").unwrap();
        assert_eq!(run("create_docket", make.clone()).unwrap()["config"]["kind"], "pr", "defaults filled in");
        assert!(run("create_docket", make).unwrap_err().contains("already exists"));
        let all = run("list_dockets", json!({})).unwrap();
        assert_eq!(all.as_array().unwrap().iter().map(|d| d["name"].as_str().unwrap()).collect::<Vec<_>>(), ["ops", "prs", "web"]);
        assert_eq!((&all[1]["pluginReady"], &all[1]["workspace"]), (&json!(true), &json!("code")));

        let saved = || inner.store.read_docket("prs").unwrap().unwrap();
        let bad = json!({ "docket": "prs", "title": "Bugs", "config": { "kind": "nope" } });
        assert!(run("update_docket", bad).unwrap_err().contains("nope"));
        assert_eq!((saved().config["kind"].as_str(), saved().label()), ("pr", "prs"), "a bad change writes nothing");
        let r = run("update_docket", json!({ "docket": "prs", "title": "Bugs", "config": { "kind": "issue" } })).unwrap();
        assert_eq!((&r["name"], &r["title"]), (&json!("prs"), &json!("Bugs")));
        assert_eq!((saved().config["repo"].as_str(), saved().config["kind"].as_str()), ("o/n", "issue"));

        run("set_docket_paused", json!({ "docket": "prs", "paused": true })).unwrap();
        assert!(saved().paused);
        run("delete_docket", json!({ "docket": "prs" })).unwrap();
        assert!(run("list_items", json!({ "docket": "prs" })).unwrap_err().contains("no docket"));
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
        assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 10);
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

    /// Live: the orchestrator's own settings make the real `claude` CLI ask before `enable_plugin`,
    /// though every other Docket tool is allowed. Nobody can answer in `-p` mode, so it's refused.
    /// Same needs as [`live_claude_uses_the_tools`].
    #[test]
    #[ignore]
    fn live_claude_asks_before_enabling_a_plugin() {
        let (_t, inner) = setup();
        serve(inner.clone()).unwrap();
        let exe = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/debug/docket");
        assert!(exe.exists(), "run `cargo build` first");
        let me = Caller::Orchestrator;
        let (cfg, settings) = (inner.store.root.join("mcp.json"), inner.store.root.join("orchestrator.json"));
        std::fs::write(&cfg, serde_json::to_vec(&config(&exe, &socket_path(&inner.store), &me)).unwrap()).unwrap();
        std::fs::write(&settings, serde_json::to_vec(&crate::orchestrator::files(&inner.store, &exe).1).unwrap()).unwrap();
        let ask = "Call the docket set_docket_paused tool with docket `web` and paused true. Then call the docket enable_plugin tool with id fake, \
                   summary `Test plugin`, env []. Don't retry if a call is refused. Then reply DONE.";
        let out = std::process::Command::new("claude")
            .current_dir(&inner.store.root)
            .args(["-p", ask, "--output-format", "json"])
            .args(["--mcp-config", cfg.to_str().unwrap(), "--strict-mcp-config", "--settings", settings.to_str().unwrap()])
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(inner.store.read_docket("web").unwrap().unwrap().paused, "a chore runs without asking: {text}");
        assert!(text.contains("permission_denials") && text.contains("mcp__docket__enable_plugin"), "it tried, and Claude Code stopped it: {text}");
        assert!(!inner.store.is_enabled("fake").unwrap(), "refused: it stays off");
    }

    #[test]
    fn claude_is_told_when_its_tools_are_missing_and_when_they_are_back() {
        let (_t, inner) = setup();
        let (store, me, cfg) = (&inner.store, Caller::Orchestrator, Path::new("/s/orchestrator.mcp.json"));
        let socket = socket_path(store);
        let context = |v: &Value| v["hookSpecificOutput"]["additionalContext"].as_str().unwrap().to_string();

        let v = check(&socket, &me, cfg, Duration::ZERO).unwrap();
        assert!(v.get("decision").is_none() && v.get("continue").is_none(), "the prompt goes through: {v}");
        assert!(v["systemMessage"].as_str().unwrap().contains("aren't connected"));
        assert!(context(&v).contains("/s/orchestrator.mcp.json") && context(&v).contains("The app isn't answering"), "{v}");
        serve(inner.clone()).unwrap();
        let start = std::time::Instant::now();
        let v = check(&socket, &me, cfg, Duration::from_secs(30)).unwrap();
        assert!(context(&v).contains("The app is running"), "{v}");
        assert!(start.elapsed() < Duration::from_secs(5), "known to be missing: no wait");

        let _shim = mark_running(&socket, &me).unwrap();
        assert!(context(&check(&socket, &me, cfg, Duration::ZERO).unwrap()).contains("connected again"));
        assert_eq!(check(&socket, &me, cfg, Duration::ZERO), None, "said once");
        assert!(!take_missing(store, &me));
    }

    #[test]
    fn a_prompt_sent_while_the_tools_start_waits_for_them() {
        let (_t, inner) = setup();
        let (socket, me) = (socket_path(&inner.store), Caller::Orchestrator);
        let (s2, me2) = (socket.clone(), me.clone());
        let late = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(200));
            mark_running(&s2, &me2).unwrap()
        });
        assert_eq!(check(&socket, &me, Path::new("/c"), Duration::from_secs(5)), None);
        drop(late.join().unwrap());
    }

    #[test]
    fn a_check_that_cannot_run_tells_claude_and_lets_the_prompt_through() {
        let cmd = check_hook(Path::new("/no such/docket"), Path::new("/r/mcp.sock"), &Caller::Orchestrator, Path::new("/c"));
        let out = std::process::Command::new("sh").args(["-c", &cmd]).output().unwrap();
        assert!(out.status.success(), "{cmd}");
        assert!(String::from_utf8_lossy(&out.stdout).contains("/no such/docket didn't run"), "{out:?}");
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
    fn the_session_writes_the_plan_doc_and_the_user_comments_on_it() {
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
    fn each_doc_has_its_own_history_to_restore_from() {
        use crate::itemdoc::{file_at, read_file, versions, write_brief, write_file, BRIEF, PLAN};
        let (_t, inner) = setup();
        let slug = "manual-aaaaaaaaaaaa";
        let tools = inner.tools();
        write_brief(&tools, &inner.store, slug, "# One\n").unwrap();
        write_brief(&tools, &inner.store, slug, "# Two\n").unwrap();
        let h = versions(&tools, &inner.store, slug, BRIEF).unwrap();
        assert_eq!(file_at(&tools, &inner.store, slug, BRIEF, &h[1].id).unwrap(), "# One\n");
        crate::app::restore_version(&tools, &inner.store, slug, BRIEF, &h[1].id).unwrap();
        assert_eq!(crate::itemdoc::read_brief(&inner.store, slug).unwrap(), "# One\n");
        write_file(&tools, &inner.store, slug, PLAN, "# Plan one\n", crate::flow::Author::Claude, "").unwrap();
        write_file(&tools, &inner.store, slug, PLAN, "# Plan two\n", crate::flow::Author::Claude, "").unwrap();
        let p = versions(&tools, &inner.store, slug, PLAN).unwrap();
        crate::app::restore_version(&tools, &inner.store, slug, PLAN, &p[1].id).unwrap();
        assert_eq!(read_file(&inner.store, slug, PLAN).unwrap(), "# Plan one\n");
        assert_eq!(versions(&tools, &inner.store, slug, PLAN).unwrap()[0].author, crate::flow::Author::You);
        assert_eq!(crate::flow::read(&inner.store, slug).docs[PLAN].seen, "# Plan one\n", "what you restored you've seen");
        assert!(crate::itemdoc::read(&inner.store, slug).is_none(), "the item doc is untouched");
    }


}
