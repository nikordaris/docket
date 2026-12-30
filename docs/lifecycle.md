# The lifecycle interface

What Docket does in code, and what you can change about it without touching Docket. Four things are
configured, each as a folder of files in `~/.docket`:

| | What it says | Where | Contract |
| --- | --- | --- | --- |
| **Source** | which work comes in, and the workspace it's done in | `dockets/<docket>/sources.json` | [`source-plugins/README.md`](../source-plugins/README.md) |
| **Workspace** | the folder items are worked on in, the rules there, and the agent that works on them | `workspaces/<name>/` | [`workspace.rs`](../src-tauri/src/workspace.rs) |
| **Agent** | what a session is for and what it may do | `agents/<name>/` | [`agent.rs`](../src-tauri/src/agent.rs) |
| **Plugin** | how to read a service | `source-plugins/<id>/` | [`source-plugins/README.md`](../source-plugins/README.md) |

A docket's and a workspace's folder, and a source's `name`, are ids Docket makes from what you call them: "Web app" is
`web-app`. The record keeps your name as `title`, which you can change; the id stays.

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

Each button that tells an item's session something sends an event. Its skill is the prompt the
session gets.

| Event | Skill | Sent when you | `data` |
| --- | --- | --- | --- |
| `brief.submitted` | `on-brief-submitted` | submit the brief, the first time or again | `brief`: its path; `diff`: what changed since the last submit, `null` the first time |
| `plan.changes_requested` | `on-plan-changes-requested` | choose "No, keep planning" | `plan`: its path. Your comments follow |
| `plan.approved` | `on-plan-approved` | approve the plan | `plan`, `doc`: paths; `mode`: `acceptEdits` or `default`; `edits`: the same in words; `sameSession`: whether the session that planned builds it |
| `work.changes_requested` | `on-work-changes-requested` | choose "No, keep building" | `doc`: its path; `diff`: your edits to it, or `null`. Your comments follow |
| `work.accepted` | `on-work-accepted` | accept the work | `doc`, `plan`: paths; `prs`: the item's pull requests; `closes`: `Closes owner/name#12` for a GitHub issue, else empty |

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
checks as the app. **Bold** ones ask you every time.

| Caller | Tools |
| --- | --- |
| An item's session, about its own item | `get_item`, `tag_item`, `set_item_status`, `read_doc`, `edit_doc`, `write_doc`, `reply_comment`, `add_comment` |
| The orchestrator: items | `get_focus`, `list_items`, `get_item`, `tag_item`, `set_item_status`, `message_item` |
| The orchestrator: dockets and sources | `list_dockets`, `create_docket`, `rename_docket`, `list_sources`, `create_source`, `update_source`, `set_source_paused`, **`delete_source`** |
| The orchestrator: workspaces | `list_workspaces`, **`create_workspace`**, **`update_workspace`**, **`remove_workspace`** |
| The orchestrator: agents | `list_agents`, `create_agent`, **`remove_agent`** |
| The orchestrator: files of an agent or workspace | **`write_config_file`** (`AGENTS.md`, `settings.json`, `rules/`, `skills/`) |
| The orchestrator: plugins | `list_plugins`, **`enable_plugin`**, `disable_plugin`. It writes the plugins themselves as files |
| The orchestrator: the app | `get_app_settings`, **`set_app_settings`** |

## What a plugin provides

A source plugin lists items (`list`), renders one for reading (`render`), and says whether one that's
no longer listed is closed (`check`).

Plugins don't get events and don't provide agents, rules or skills: those are the workspace's. A new
or changed plugin runs only after you enable it.
