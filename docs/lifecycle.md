# The lifecycle interface

What Docket does in code, and what you can change about it without touching Docket. Four things are
configured, each as a folder of files in `~/.docket`:

| | What it says | Where | Contract |
| --- | --- | --- | --- |
| **Workspace** | the folder items are worked on in, the rules there, and the agent that works on them | `workspaces/<name>/` | [`workspace.rs`](../src-tauri/src/workspace.rs) |
| **Docket** | which work comes in: its workspace, one plugin and its settings | `dockets/<name>/docket.json` | [`docket.rs`](../src-tauri/src/docket.rs) |
| **Agent** | what a session is for and what it may do | `agents/<name>/` | [`agent.rs`](../src-tauri/src/agent.rs) |
| **Plugin** | how to read a service | `source-plugins/<id>/` | [`source-plugins/README.md`](../source-plugins/README.md) |

A workspace has any number of dockets, and a docket is in one workspace. The names of their folders are ids
Docket makes from what you call them: "Web app" is `web-app`. The record keeps your name as `title`, which you
can change; the id stays.

Docket's own code does what must always happen: versions of the docs, comments, permission modes, the
sandbox, and what a button changes in Docket. What the session does next is yours, through events.

## Stages

An item goes Brief → Plan → Review. One agent in one session does it all: it plans in plan mode, builds
once you approve the plan, and answers your review. The workspace says which agent, as `agents.build`
in `workspace.json`; it's Docket's `build` unless you pick another.

## Where an item is worked on

A workspace is a folder you already have. When an item starts, Docket uses your `git`:

| The folder | The item is worked on in |
| --- | --- |
| is a git repo | its own worktree in `workspaces/<name>/worktrees/<item>`, from the remote's default branch (your `HEAD` without a remote). For a pull request of the repo, its branch; when you have that branch checked out somewhere, its latest commit |
| is inside a git repo | the same, of the whole repo; the session is told which folder |
| has nothing in git | the folder itself, which every item then shares |

Your checkout's files and branch don't change. Ending the session removes the worktree; commits stay in
your repo. Docket never deletes anything outside its own `worktrees/`.

## Events

Each button that tells an item's session something sends an event, and so do new review comments on
its pull requests. Its skill is the prompt the session gets.

| Event | Skill | Sent when you | `data` |
| --- | --- | --- | --- |
| `brief.submitted` | `on-brief-submitted` | submit the brief, the first time or again | `brief`: its path; `diff`: what changed since the last submit, `null` the first time |
| `plan.changes_requested` | `on-plan-changes-requested` | choose "No, keep planning" | `plan`: its path. Your comments follow |
| `plan.approved` | `on-plan-approved` | approve the plan | `plan`, `doc`: paths; `mode`: `acceptEdits` or `default`; `edits`: the same in words; `sameSession`: whether the session that planned builds it |
| `work.changes_requested` | `on-work-changes-requested` | choose "No, keep building" | `doc`: its path; `diff`: your edits to it, or `null`. Your comments follow |
| `work.accepted` | `on-work-accepted` | accept the work | `doc`, `plan`: paths; `prs`: the pull requests the session reported (`url`, `title`); `closes`: `Closes owner/name#12` for a GitHub issue, else empty |
| `pr.comments` | `on-pr-comments` | (no button) someone comments on one of the item's open pull requests, you included | `comments`: each new one, oldest first, with its `pr` (`repo`, `number`, `url`, `title`), `id`, `kind` (`inline`, `review` or `conversation`), `author`, `body`, a review's `state`, an inline one's `path`, `line`, `diffHunk` and `inReplyTo`, its `url` and `createdAt`. Claude's own replies aren't sent |

The skill's `$ARGUMENTS` becomes the event as JSON; without it, the event is added at the end:

```json
{
  "type": "work.accepted",
  "item": { "id": "…", "title": "…", "source": "…", "url": "…", "tags": {}, "dirs": ["/…/worktrees/<item>"] },
  "data": {}
}
```

**Where Docket looks for the skill**, first match wins:

1. `workspaces/<name>/skills/on-<event>/SKILL.md`, for the item's workspace.
2. `~/.docket/.claude/skills/on-<event>/SKILL.md`, Docket's default. Edit it to change every
   workspace without its own; delete it to get Docket's back.

A skill can hand over to the repo. For example, this `on-work-accepted` publishes the repo's way:

```markdown
---
name: on-work-accepted
description: Publish accepted work the way this repo does.
---
The user accepted the work. Publish it as the repo's CONTRIBUTING.md says.

$ARGUMENTS
```

`on-plan-approved` must keep the step that has the session call `ExitPlanMode` again when
`sameSession` is true: that's how it leaves plan mode.

## What a session loads

An item's session starts in the item's data folder, never in the repo. Docket puts copies of the
guidance there, and writes nothing in the repo or its worktrees.

| From | Agent | Workspace |
| --- | --- | --- |
| `AGENTS.md` | the session's system prompt | instructions for every session there |
| `rules/` | loaded | loaded |
| `skills/` | can be used | can be used; the workspace's wins on the same name. `on-<event>` ones handle events instead |
| `settings.json` | first | layered on the agent's, then Docket's baseline over both |

- The repo's own `CLAUDE.md`, `AGENTS.md` and skills don't load by themselves. Docket tells the
  session to read the first two; the workspace's `AGENTS.md` can say more, such as which one wins.
- A rule's `paths` can't match, since the repo isn't the session's folder. The session is told in
  words which files such a rule is for.
- A workspace's permission rule moves the same rule from wherever the agent put it. The baseline
  (sandbox, secrets, asking before a merge or publish) can't be turned off by either. See
  [Layering](../src-tauri/src/workspace.rs) and [`hooks.rs`](../src-tauri/src/hooks.rs).

## MCP tools

Sessions change Docket through its MCP server ([`mcp.rs`](../src-tauri/src/mcp.rs)), with the same
checks as the app: a step the app's button refuses, the tool refuses too.

**An item's session**, about its own item: `get_item`, `tag_item`, `set_item_status`, `read_doc`,
`edit_doc`, `write_doc`, `reply_comment`, `add_comment`, and `report_prs` (the pull requests it
opened, which the item then links and watches). None of them asks. All are marked read-only
(`readOnlyHint`) though some write: the session uses them while it plans, and Claude Code's plan mode
refuses any MCP tool not marked read-only. They change only Docket's records, never the workspace.

One more, `reply_pr_comment`, answers a review comment on one of the item's pull requests: Docket
posts it on GitHub as you, labeled as Claude's. It isn't read-only, so plan mode refuses it, and it
asks first unless the agent's rules allow `mcp__docket__reply_pr_comment`, like the other ways of
commenting. It can't merge.

**The orchestrator** can do everything the app's buttons do, so you can run Docket from its chat,
your phone included. Each tool is a read, a write or destructive, and says so in its MCP annotations
(`readOnlyHint`, `destructiveHint`). Reads are named `list_`, `get_`, `read_` or `check_` and nothing
else is, so a glob rule such as `mcp__docket__list_*` covers only reads. **Bold** ones ask you every
time: every write but your triage (tags, status) and chores (pausing or syncing a docket, a message
to an item's session). Reading never asks.
What it writes on an item's docs and threads is written as you.

| Tool | Kind | For |
| --- | --- | --- |
| `get_focus` | read | what you're looking at: the view (`item`, `docket`, `all` or `settings`), the docket, the item, the Settings section |
| `list_attention` | read | every item that needs you, and why, including its code: CI failed, conflicts, changes requested or new review comments, accepted but not pushed or no pull request, ready to merge, far behind its base, all merged |
| `list_items` | read | a docket's items, each with its step, attention status and sessions waiting on a dialog |
| `get_item` | read | one item, the same way |
| `tag_item` | write | your tags on an item |
| `set_item_status` | write | an item's status |
| `message_item` | write | type a message into an item's session |
| **`submit_brief`** | write | Submit the brief |
| **`start_item`** | write | Start, or open the session again; calling it again retries a workspace that failed to prepare |
| **`approve_plan`** | write | approve the plan, with Claude's choice of mode |
| **`keep_planning`** | write | "No, keep planning" |
| **`accept_work`** | write | Accept |
| **`keep_building`** | write | "No, keep building" |
| **`end_session`** | destructive | End session; again with `force` to end it anyway |
| **`start_over`** | destructive | Start over |
| `read_doc` | read | the brief, the plan or the item doc, with its threads |
| **`edit_doc`** | write | change a passage of one, as you |
| **`write_doc`** | write | replace one, as you |
| `list_versions` | read | a doc's History |
| `read_version` | read | a doc at one version |
| **`restore_version`** | destructive | restore a version |
| **`add_comment`** | write | comment, queued until sent |
| **`reply_comment`** | write | reply in a thread |
| **`resolve_thread`** | write | resolve a thread |
| **`discard_comment`** | write | throw away a comment not sent yet |
| **`submit_comments`** | write | send your queued comments |
| `list_dockets` | read | every docket and how its syncing goes |
| **`create_docket`** | write | make a docket |
| **`update_docket`** | write | rename it, change its settings |
| `set_docket_paused` | write | pause or resume it |
| `sync_docket` | write | Sync now |
| **`delete_docket`** | destructive | delete it with its items; refused while one has a session |
| `list_workspaces` | read | every workspace |
| **`create_workspace`** | write | make one for a folder you have |
| **`update_workspace`** | write | rename it, change its folder or agent |
| **`remove_workspace`** | destructive | delete it; refused while it has dockets |
| `list_agents` | read | every agent |
| **`create_agent`** | write | copy an agent |
| **`remove_agent`** | destructive | delete one |
| **`write_config_file`** | destructive | an agent's or workspace's `AGENTS.md`, `settings.json`, `rules/`, `skills/` |
| `list_plugins` | read | installed plugins |
| **`enable_plugin`** | write | turn one on, as its files are now. It writes the plugins themselves as files |
| **`disable_plugin`** | write | turn one off |
| `get_app_settings` | read | tool paths and extra `PATH` folders |
| **`set_app_settings`** | write | change them |
| `check_tools` | read | check the programs Docket needs |
| `get_update` | read | whether an update is available |
| **`install_update`** | write | install it; the app restarts |

`approve_plan`, `accept_work` and `start_over` take the item's title as `item`, and are refused unless
it matches, so the dialog that asks you names the item. Refusing in that dialog changes nothing.

What stays in the app, and why:

- What you've seen of a doc (`mark_seen`): it's what you read in the app's viewer.
- Selections, terminals and views of sessions: they're the app's own screen.
- The file viewer's and editor's access to folders: the orchestrator reads the files directly.
- Opening the orchestrator: it's the session that would ask.

## What a plugin provides

A source plugin lists items (`list`), renders one for reading (`render`), and says whether one that's
no longer listed is closed (`check`).

Plugins don't get events and don't provide agents, rules or skills: those are the workspace's. A new
or changed plugin runs only after you enable it.
