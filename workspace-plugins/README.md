# Docket workspace plugins (API version 1)

A **workspace** is a project folder, `~/.docket/workspaces/<workspace>/`. You create it by name, then add
plugins to it. Each plugin you add is a named **instance** with its own settings and its own folder. For example,
a `shop` workspace might have two `git` instances, `web` and `api`, one per repo.

Each workspace has a **docket**, filled by the sources that belong to it: sources say *what* needs you, and the
workspace that owns them is *where* you work on it. When a source syncs, a new item is in its workspace at once and
gets its data folder, but no plugin runs. `prepare` runs only when the item is opened.

```
workspaces/<workspace>/
  workspace.json        Docket's: {"name", "plugins": [{"name", "plugin", "config", "status", "error"}]}
  sources.json          Docket's: {"sources": [{"name", "plugin", "config", "paused"}]}
  <instance>/           owned by that plugin instance (git: repo/, worktrees/<item slug>/)
  items/<item slug>/    the item's data folder, made on sync; Claude's session starts here
    item.json, doc.md   a copy of the item, kept up to date by Docket on every sync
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
- `config` lists the settings Docket asks for when you add the plugin to a workspace. Each field has `key` and
  `label`, and optionally `type` (`text` or `choices` with `options`), `multiple`, `default`, `placeholder` and
  `required` (default true).
- `env` names environment variables the program may read.

## Commands

Every command runs in the instance folder, `workspaces/<workspace>/<instance>/`, with `PATH`, `HOME`,
`DOCKET_DIR` (that folder), `DOCKET_WORKSPACE` (the workspace folder) and only the variables listed in `env`.
Plugins write only inside their own folder.

| Command | Stdin | Stdout | Limit |
| --- | --- | --- | --- |
| `<exec> add` | `{"workspace", "name", "config"}` | anything | 15 minutes |
| `<exec> prepare` | `{"workspace", "name", "config", "itemDir", "item": Item}` | `{"dirs": [...], "context": "..."}` | 5 minutes |
| `<exec> release` | same as `prepare` | anything | 5 minutes |

- `add` runs once, when the plugin is added to the workspace (and again on Retry): clone, download, set up.
- `prepare` runs each time a session is opened for an item in this workspace. Make it idempotent: reuse what it made
  last time.
  - `dirs` (optional) are absolute directories for this item, inside the instance folder. Claude gets access to them.
  - `context` (optional) is a sentence or two for Claude about them, e.g. which branch is checked out.
  - Printing nothing is fine for a plugin with nothing per item.
- `release` runs when the user ends the item's session (after Claude has stopped). Remove what `prepare` made
  for the item so nothing lingers; the git plugin removes the worktree, which keeps commits on their branch and
  frees the branch. Docket warns the user first. Make it idempotent: it may run for an item that was never
  prepared. The item stays in the workspace's docket either way. If it fails (exit non-zero), Claude still stops,
  but Docket keeps the item's directories on record so ending again retries `release`; the user can also end
  anyway and leave the folders.
- `Item` is `{"slug", "source", "id", "title", "tags", "payload"}`. `tags` includes the tags the user edited.
  `itemDir` is the item's data folder; read it, but leave writing there to Docket and Claude.
- Exit 0 means success. Any other exit shows stderr in Docket.

## Enabling

A new or changed plugin stays off until the user clicks Enable in Docket's Settings, after reviewing its
files. Editing any file in the folder turns it off again.
