# Docket source plugins (API version 1)

A **source plugin** knows how to read a service: GitHub, Jira, a calendar. A **source** is one use of it with
settings, for example the GitHub plugin with `repo=owner/docket` and "issues assigned to me". A source belongs to
a docket: you add it on the docket's page (or with + next to the docket in Docket's sidebar), and its
items land in that docket.

A plugin is a folder in `~/.docket/source-plugins/<id>/` with a manifest and one program, in any language. The
program answers three questions: what needs me (`list`), what does this item say (`render`), and is it still
open (`check`).

`github/` is a complete example, with tests that use a fake `gh` on `PATH`.

Where an item is worked on is decided by the docket that owns the source, not by the plugin: every item a
source lists goes in its docket. The plugin API is the same either way; a plugin never needs to know
which workspace it serves (see `../workspace-plugins/README.md`).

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

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name. Source names follow the same rule.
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
| `<exec> render` | one Item (JSON) | Markdown, saved as the item's `doc.md`; or JSON, see below |
| `<exec> check` | one Item (JSON) | `{"state": "open"}` or `{"state": "closed"}`, optionally with `"reason": "merged"` |

### `render` with pull requests

An item can have pull requests (an issue and the PRs that close it, or a stack of PRs). Then `render` prints
JSON instead of Markdown:

```json
{
  "doc": "# The issue\n...",
  "prs": {
    "41": { "description": "# The PR\n...", "diff": "diff --git a/x b/x\n..." }
  }
}
```

- `doc` is the item's `doc.md`. Output that doesn't start with `{` is Markdown and means `doc` alone.
- Each `prs` key (the PR's number, or any id made of letters, digits, `-` and `_`) gets a folder,
  `prs/<key>/`, with `pr.md` (the description) and `changes.diff` (a unified diff). Docket shows them in the
  item's Build and Review steps. Keep whole files when cutting a diff, and say so in the description.
- The 5 MB limit is for the whole output.

List the item's PRs in `payload.prs`, in the order to show them (stacks bottom first), each with
`number`, `title`, `url`, `branch`, `base`, `author`, `role` (`author` if it's the user's, else `reviewer`),
`state` (`open`, `draft`, `merged` or `closed`), `review` (`approved`, `changes_requested` or `pending`),
`checks` (`passing`, `failing`, `pending` or empty) and `updatedAt`. Set the `pr` and `role` tags to a PR to
start with, so workspace plugins can check it out.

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
- `tags` values are strings. They are context for Claude and for the item's docket and its workspace plugins: for example, the git
  workspace plugin checks out `pr` when the item's `repo` (`owner/name`) matches its repo.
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

A new or changed plugin stays off until the user clicks Enable in Docket's Settings, after reviewing its
files and requested variables. Editing any file in the folder turns it off again, and its sources stop syncing
until it is enabled again. Sources of enabled plugins run on the plugin's interval with no rebuild of the app.

## Writing a new source plugin

1. Create `<id>/plugin.json` and the program.
2. Test each command by hand from the folder, with settings in `DOCKET_CONFIG`, for example
   `DOCKET_CONFIG='{"repo":"o/n","events":"pr-review"}' ./plugin.py list | python3 -m json.tool` and
   `... ./plugin.py list | python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["items"][0]))' | DOCKET_CONFIG=... ./plugin.py render`.
3. Add tests next to it if the logic is more than a few lines.
4. Ask the user to review and enable it in Docket, then make a source from it.
