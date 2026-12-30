# Docket workspace plugins (API version 1)

A **workspace plugin** sets up a place where items are worked on. A git repo is one kind: the bundled `git/` plugin
clones a repo and gives each item a worktree.

You make a **workspace** from a plugin in Docket's Settings, with a name and the plugin's settings: for example, a
`web` and an `api` workspace, both from `git`, one per repo. Sources, in any docket, say which workspace their items
are worked in, so two dockets can share one clone. The plugin sets the workspace up once (`add`). A new item runs
nothing: `prepare` runs only when the item is opened.

```
workspaces/<workspace>/
  workspace.json        Docket's: {"name", "title", "plugin", "config", "status", "error", "agents"}
  checkout/             the plugin's own folder (git: repo/, worktrees/<item slug>/)
  AGENTS.md, settings.json, rules/, skills/
                        the user's: how Claude works here (see docs/lifecycle.md)
```

## How the Claude session is set up

- Claude starts in the item's data folder.
- Each directory a plugin prepares (`dirs` below) goes in `permissions.additionalDirectories` in the settings file
  Docket passes with `--settings`. That gives file access only: no CLAUDE.md, skills or agents load from them.
  Docket does not use `--add-dir`, which would load skills and agents too.
- Item context comes from a SessionStart hook: the item, its document, where notes go, and the plugin's
  directories and `context` text. The workspace's guidance is copied into the item's data folder, never into the repo
  or a worktree.
- Because the repo is not Claude's working directory, its CLAUDE.md, AGENTS.md and `.claude/` settings do not load
  automatically. The hook tells Claude to read them; a plugin's `context` and the workspace's own `AGENTS.md` can say
  more.

## A plugin: `workspace-plugins/<id>/`

A folder with a manifest and one program, in any language. `git/` is bundled, with tests.

```json
{
  "apiVersion": 1,
  "id": "git",
  "name": "Git repository",
  "exec": "./plugin.py",
  "env": [],
  "config": [{ "key": "repo", "label": "Repository", "placeholder": "owner/name or a clone URL" }]
}
```

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name. A workspace's folder name
  follows the same rule; Docket makes it from whatever the user calls the workspace (`title`).
- `exec` is a path inside the folder. Make it executable (`chmod +x`) with a `#!` line.
- `config` lists the settings Docket asks for when you make a workspace. Each field has `key` and
  `label`, and optionally `type` (`text` or `choices` with `options`), `multiple`, `default`, `placeholder` and
  `required` (default true).
- `env` names environment variables the program may read.

## Commands

Every command runs in the workspace's `checkout/`, with `PATH`, `HOME`, `DOCKET_DIR` (that folder),
`DOCKET_WORKSPACE` (the workspace's folder) and only the variables listed in `env`. Plugins write only inside
`checkout/`.

| Command | Stdin | Stdout | Limit |
| --- | --- | --- | --- |
| `<exec> add` | `{"workspace", "name", "config"}` | anything | 15 minutes |
| `<exec> prepare` | `{"workspace", "name", "docket", "config", "itemDir", "item": Item}` | `{"dirs": [...], "context": "..."}` | 5 minutes |
| `<exec> release` | same as `prepare` | anything | 5 minutes |

- `workspace` and `name` are both the workspace's name. `docket` is the item's docket.
- `add` runs once, when the workspace is made (and again on Retry, or in an empty folder when its settings change):
  clone, download, set up.
- `prepare` runs each time a session is opened for an item in this workspace. Make it idempotent: reuse what it made
  last time.
  - `dirs` (optional) are absolute directories for this item, inside `checkout/`. Claude gets access to them.
  - `context` (optional) is a sentence or two for Claude about them, e.g. which branch is checked out.
  - Printing nothing is fine for a plugin with nothing per item.
- `release` runs when the user ends the item's session (after Claude has stopped). Remove what `prepare` made
  for the item so nothing lingers; the git plugin removes the worktree, which keeps commits on their branch and
  frees the branch. Docket warns the user first. Make it idempotent: it may run for an item that was never
  prepared. The item stays in its docket either way. If it fails (exit non-zero), Claude still stops,
  but Docket keeps the item's directories on record so ending again retries `release`; the user can also end
  anyway and leave the folders.
- `Item` is `{"slug", "source", "id", "title", "tags", "payload"}`. `tags` includes the tags the user edited.
  `itemDir` is the item's data folder; read it, but leave writing there to Docket and Claude.
- Exit 0 means success. Any other exit shows stderr in Docket.

## Enabling

A new or changed plugin stays off until the user enables it, in Docket's Settings or by approving the
orchestrator's request (its `enable_plugin` tool always asks), after reviewing its
files. Editing any file in the folder turns it off again.
