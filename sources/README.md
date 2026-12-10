# Docket sources (API version 1)

A source tells Docket what needs your attention. It is a folder in `~/.docket/sources/<id>/` with a manifest
and one program, in any language. The program answers three questions: what needs me (`list`), what does this
item say (`render`), and is it still open (`check`).

`github-prs/` is a complete example, with tests that use a fake `gh` on `PATH`.

## Manifest: `<id>/source.json`

```json
{
  "apiVersion": 1,
  "id": "github-prs",
  "name": "GitHub PRs",
  "exec": "./source.py",
  "intervalSeconds": 300,
  "env": []
}
```

- `id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name.
- `exec` is a path inside the folder. Make it executable (`chmod +x`) with a `#!` line.
- `intervalSeconds` is at least 60.
- The program gets `PATH`, `HOME` and only the environment variables named in `env` (for example an API token
  the user exports in their shell). It runs with the source folder as its working directory.

## Commands

| Command | Stdin | Stdout |
| --- | --- | --- |
| `<exec> list` | nothing | `{"items": [Item, ...]}` |
| `<exec> render` | one Item (JSON) | Markdown, saved as the item's `doc.md` |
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

- `id` is stable and unique within the source.
- `updatedAt` is any string that changes when the item changes; Docket re-renders when it differs.
- `tags` values are strings. `repo` (`owner/name`) and `pr` (a number) make Docket create a git worktree for
  the item's Claude session. Other tags, such as `jira` or `doc`, are context for Claude.
- `payload` is any JSON. Docket stores it and hands it back on `render` and `check`.

## Rules

- Exit 0 means success. Any other exit shows stderr in Docket and changes nothing.
- Each call has a 60-second limit and a 5 MB output limit. Cut long documents yourself, with a note.
- `render` runs when an item is new or its `updatedAt` changes.
- `check` runs for open items that are missing from `list`. Being missing never closes an item by itself.
- Sources only read. They never post, edit or delete anything.

## Enabling

A new or changed source stays off until the user clicks Enable in Docket's Sources screen, after reviewing its
files and requested variables. Editing any file in the folder turns it off again. Enabled sources run on their
interval with no rebuild of the app.

## Writing a new source

1. Create `<id>/source.json` and the program.
2. Test each command by hand from the folder, for example
   `./source.py list | python3 -m json.tool` and
   `./source.py list | python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["items"][0]))' | ./source.py render`.
3. Add tests next to it if the logic is more than a few lines.
4. Ask the user to review and enable it in Docket.
