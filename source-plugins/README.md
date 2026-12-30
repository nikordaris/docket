# Docket source plugins (API version 1)

A **source plugin** knows how to read a service: GitHub, Jira, a calendar. A **source** is one use of it with
settings, for example the GitHub plugin with `repo=owner/docket` and "issues assigned to me". A source belongs to
a docket: you add it on the docket's page (or with + next to the docket in Docket's sidebar), and its
items land in that docket.

A plugin is a folder in `~/.docket/source-plugins/<id>/` with a manifest and one program, in any language. The
program answers three questions: what needs me (`list`), what does this item say (`render`), and is it still
open (`check`).

`github/` is a complete example, with tests that use a fake `gh` on `PATH`.

Where an item is worked on is decided by the workspace the source names, not by the plugin. Every item a
source lists goes in its docket. The plugin API is the same either way; a plugin never needs to know
which workspace it serves.

## Manifest: `<id>/plugin.json`

```json
{
  "apiVersion": 1,
  "id": "github",
  "name": "GitHub",
  "exec": "./plugin.py",
  "intervalSeconds": 300,
  "env": [],
  "config": [
    { "key": "repo", "label": "Repository", "placeholder": "owner/name" },
    { "key": "events", "label": "What becomes a work item", "type": "choices", "multiple": true,
      "default": "pr-review", "options": [{ "value": "pr-review", "label": "Pull requests waiting for my review" }] }
  ]
}
```

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name. A source's `name` follows the same rule;
  Docket makes it from whatever the user calls the source (`title`).
- `exec` is a path inside the folder. Make it executable (`chmod +x`) with a `#!` line.
- `intervalSeconds` is at least 60; every source made from the plugin syncs this often.
- `config` lists the settings Docket asks for when you make a source. Each field has `key` and `label`, and
  optionally `type` (`text`, the default, or `choices` with `options`), `multiple` (choices: the value is the
  picked values joined by commas), `default`, `placeholder` and `required` (default `true`).
- The program gets `PATH`, `HOME`, `DOCKET_SOURCE` (the source's name), `DOCKET_CONFIG` (its settings, a JSON
  object of strings) and only the environment variables named in `env` (for example an API token the user
  exports in their shell). It runs with the plugin folder as its working directory.

## Commands

| Command | Stdin | Stdout |
| --- | --- | --- |
| `<exec> list` | nothing | `{"items": [Item, ...]}` |
| `<exec> render` | one Item (JSON) | Markdown, saved as the item's `item.md` |
| `<exec> check` | one Item (JSON) | `{"state": "open"}` or `{"state": "closed"}` |

## Item

```json
{
  "id": "owner/name#42",
  "title": "Fix retry loop",
  "updatedAt": "2026-12-10T18:00:00Z",
  "tags": {"repo": "owner/name", "pr": "42", "url": "https://..."},
  "payload": {}
}
```

- `id` is stable and unique within the source. Docket's item slug is `<source name>-<hash>`, hashed over the
  docket, the source name and `id`, so two dockets listing the same item each get their own.
- `updatedAt` is any string that changes when the item changes; Docket re-renders when it differs.
- `tags` values are strings. They are context for Claude, and two of them decide what an item starts from:
  when `repo` (`owner/name`) is one of the remotes of the workspace's folder, Docket checks out pull request `pr` (its
  number) in the item's worktree.
- `payload` is any JSON. Docket stores it and hands it back on `render` and `check`.

## Rules

- Exit 0 means success. Any other exit shows stderr in Docket and changes nothing.
- Each call has a 60-second limit and a 5 MB output limit. Cut long documents yourself, with a note.
- `render` runs when an item is new or its `updatedAt` changes.
- `check` runs for items that are missing from `list`, are still open at the source, and that the user hasn't
  marked done or declined. Being missing never closes an item by itself. `closed` marks the item closed at the
  source; it doesn't change the item's Docket status, which is the user's call.
- Sources only read. They never post, edit or delete anything.

## Enabling

A new or changed plugin stays off until the user enables it, in Docket's Settings or by approving the
orchestrator's request (its `enable_plugin` tool always asks), after reviewing its
files and requested variables. Editing any file in the folder turns it off again, and its sources stop syncing
until it is enabled again. Sources of enabled plugins run on the plugin's interval with no rebuild of the app.

## Writing a new source plugin

1. Create `<id>/plugin.json` and the program.
2. Test each command by hand from the folder, with settings in `DOCKET_CONFIG`, for example
   `DOCKET_CONFIG='{"repo":"o/n","events":"pr-review"}' ./plugin.py list | python3 -m json.tool` and
   `... ./plugin.py list | python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["items"][0]))' | DOCKET_CONFIG=... ./plugin.py render`.
3. Add tests next to it if the logic is more than a few lines.
4. Ask the user to review and enable it in Docket, then make a source from it.
