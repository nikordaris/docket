# Docket workspace plugins (API version 1)

A **workspace plugin** sets up the work area a docket's items are pulled into to be worked on. A git repo is one
kind: the bundled `git/` plugin clones a repo and gives each item a worktree.

A **docket** is a queue of work items, filled by its sources, and the folder they're worked in,
`~/.docket/dockets/<docket>/`. You add workspace plugins to a docket. Each one you add is a named **instance** with
its own settings and its own folder. For example, a `shop` docket might have two `git` instances, `web` and `api`,
one per repo. When a source syncs, a new item is in its docket at once and gets its data folder, but no plugin
runs. `prepare` runs only when the item is opened.

The plugin API calls the docket "the workspace" (`"workspace"` on stdin, `DOCKET_WORKSPACE`), because to a plugin
it is the work area. Its value is the docket's name, or its folder.

```
dockets/<docket>/
  docket.json           Docket's: {"name", "plugins": [{"name", "plugin", "config", "status", "error"}]}
  sources.json          Docket's: {"sources": [{"name", "plugin", "config", "paused"}]}
  items.json            Docket's index of the docket's items: slug, title, status, folder, ... (read-only)
  <instance>/           owned by that workspace plugin instance (git: repo/, worktrees/<item slug>/)
  items/<item slug>/    the item's data folder, made on sync; Claude's session starts here
    item.json, item.md  a copy of the item, kept up to date by Docket on every sync
    notes/              write-ups by Claude and you; Docket never overwrites them
```

## How the Claude session is set up

- Claude starts in the item's data folder.
- Each directory a plugin prepares (`dirs` below) goes in `permissions.additionalDirectories` in the settings file
  Docket passes with `--settings`. That gives file access only: no CLAUDE.md, skills or agents load from them.
  Docket does not use `--add-dir`, which would load skills and agents too.
- Item context comes from a SessionStart hook: the item, its document, where notes go, and each plugin's
  directories and `context` text. Docket writes no CLAUDE.md, so nothing in a parent folder changes how Claude reads
  a repo.
- Because the repo is not Claude's working directory, its CLAUDE.md, AGENTS.md and `.claude/` settings do not load
  automatically. The hook tells Claude to read them; a plugin's `context` can say more.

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

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name. Workspace and instance names follow the same
  rule, and `items` is reserved.
- `exec` is a path inside the folder. Make it executable (`chmod +x`) with a `#!` line.
- `config` lists the settings Docket asks for when you add the plugin to a docket. Each field has `key` and
  `label`, and optionally `type` (`text` or `choices` with `options`), `multiple`, `default`, `placeholder` and
  `required` (default true).
- `env` names environment variables the program may read.

## Commands

Every command runs in the instance folder, `dockets/<docket>/<instance>/`, with `PATH`, `HOME`,
`DOCKET_DIR` (that folder), `DOCKET_WORKSPACE` (the docket's folder) and only the variables listed in `env`.
Plugins write only inside their own folder.

| Command | Stdin | Stdout | Limit |
| --- | --- | --- | --- |
| `<exec> add` | `{"workspace", "name", "config"}` | anything | 15 minutes |
| `<exec> prepare` | `{"workspace", "name", "config", "itemDir", "item": Item}` | `{"dirs": [...], "context": "..."}` | 5 minutes |
| `<exec> release` | same as `prepare` | anything | 5 minutes |

- `add` runs once, when the plugin is added to the docket (and again on Retry): clone, download, set up.
- `prepare` runs each time a session is opened for an item in this docket. Make it idempotent: reuse what it made
  last time.
  - `dirs` (optional) are absolute directories for this item, inside the instance folder. Claude gets access to them.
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
