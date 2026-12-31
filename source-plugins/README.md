# Docket source plugins (API version 1)

A **source plugin** knows how to read a service: GitHub, Jira, a calendar. A **docket** uses one with settings,
for example the GitHub plugin with `repo=owner/docket` and "issues assigned to me", and its items land in that
docket. You pick the plugin when you add a docket to a workspace.

A plugin is a folder in `~/.docket/source-plugins/<id>/` with a manifest and one program, in any language. The
program answers three questions: what needs me (`list`), what does this item say (`render`), and is it still
open (`check`).

**Plugins that come with Docket** (now only `github`) are part of the app, not files of yours: Docket writes
them to `~/.docket/.internal/plugins/<id>/` on every start, so they update with Docket and edits there don't
last. They're on unless you turn them off, and their ids are taken. To change one, copy its folder into
`source-plugins/` under a new id (and change `id` in its `plugin.json` to match).

`~/.docket/.internal/plugins/github/` is a complete example, with tests that use a fake `gh` on `PATH`.

Where an item is worked on is decided by the docket's workspace, not by the plugin: a plugin never needs to know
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
    { "key": "query", "label": "Query", "default": "is:issue assignee:@me", "help": "Any GitHub search query.",
      "presets": [{ "value": "is:issue assignee:@me", "label": "My issues (assigned to me)" }],
      "customDefault": "(is:issue assignee:@me) OR (is:pr review-requested:@me)" }
  ]
}
```

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name.
- `exec` is a path inside the folder. Make it executable (`chmod +x`) with a `#!` line.
- `intervalSeconds` is at least 60; every docket that uses the plugin syncs this often.
- `config` lists the settings Docket asks for when you make a docket. Each field has `key` and `label`, and
  optionally `type` (`text`, the default: free text such as a search query, or `choices` with `options`),
  `multiple` (choices: the value is the picked values joined by commas), `default`, `placeholder`, `help` (a
  line under the field that says how to fill it in), `presets` (text fields: `{value, label}` pairs shown
  as a select with "Custom"; only Custom shows the field itself), `customDefault` (with `presets`: what the
  field holds when the user switches from a preset to Custom) and `required` (default `true`).
- `default` fills a setting only when it isn't given at all, such as a field added after a docket was made.
  A setting given empty stays empty, so the user can clear one that has a default; the form starts from
  the defaults.
- The program gets `PATH`, `HOME`, `DOCKET_NAME` (the docket's id), `DOCKET_CONFIG` (its settings, a JSON
  object of strings) and only the environment variables named in `env` (for example an API token the user
  exports in their shell). It runs with the plugin folder as its working directory.
- The settings forms have a **Test** button: it runs `list` with the settings as typed, before any docket
  has them, and shows the first 5 items or the error. It writes nothing. During a test `DOCKET_NAME` is
  empty and `DOCKET_PREVIEW` is the number of items shown (`5`); a plugin may stop after that many.
  Without a test, `DOCKET_PREVIEW` is unset.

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

- `id` is stable and unique within the docket. Docket's item slug is `<docket>-<hash>`, hashed over the
  docket's id and `id`, so two dockets listing the same item each get their own.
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

A new or changed plugin of yours stays off until the user enables it, in Docket's Settings or by approving the
orchestrator's request (its `enable_plugin` tool always asks), after reviewing its
files and requested variables. Editing any file in the folder turns it off again, and its sources stop syncing
until it is enabled again. Sources of enabled plugins run on the plugin's interval with no rebuild of the app.
Plugins that come with Docket need no review: they're on until turned off.

## Writing a new source plugin

1. Create `<id>/plugin.json` and the program.
2. Test each command by hand from the folder, with settings in `DOCKET_CONFIG`, for example
   `DOCKET_CONFIG='{"repo":"o/n","query":"is:pr review-requested:@me"}' ./plugin.py list | python3 -m json.tool` and
   `... ./plugin.py list | python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["items"][0]))' | DOCKET_CONFIG=... ./plugin.py render`.
3. Add tests next to it if the logic is more than a few lines.
4. Ask the user to review and enable it in Docket, then make a source from it.
