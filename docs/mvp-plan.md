# Docket MVP: build plan

Source of truth: https://claude.ai/artifact/J7KbaCT3H9wYEN2JWqWKWa (copied here 2026-12-10).

> **Superseded (2026-12-10): workspaces.** The global `repos` map in `config.json` and the automatic worktree for
> items with a `repo` tag are gone. Where an item is worked on is now a separate plugin kind: workspace plugins
> (`workspace-plugins/README.md`) make named workspaces under `~/.docket/workspaces/<name>/`, and each item is bound to
> the workspace picked when it is first opened. Sections below that mention `config.json`, `worktrees/<slug>` or
> Settings → Repos describe the original MVP.

## Goal and scope

Build a Mac app that shows a work queue, renders each item as a read-only document, and gives each item its own
Claude Code session. New sources are small scripts that Claude can write from inside the app.

In the MVP:
- A queue fed by source scripts, synced on a timer
- A Markdown viewer with highlight-to-chat
- A Claude chat panel and a plain terminal per item
- A git worktree per item that has a repo
- A GitHub PR source, plus a way to add more

Not in the MVP: editing in the app, a diff review component, custom panels or viewers, draft cards, an overview
session across items, Windows or Linux.

Constraints:
- macOS, Tauri 2, Rust core, React and TypeScript UI, xterm.js for terminals
- Herdr, Claude Code, `git`, `gh` and `python3` are installed
- All state is files under `~/.docket/`; the UI holds no data of its own
- The app never writes to a source; only Claude does, after a permission prompt
- The app opens no network port

## Review focus: failures most likely to bite

1. An app opened from Finder gets a short `PATH`. Read it from the login shell, or `gh`, `herdr` and `claude` will not be found.
2. A source times out or prints bad output. Existing items must stay unchanged.
3. A highlight stays attached to a later question. It must be used once.
4. The repo is not mapped, or the PR branch is already checked out. Show the error and leave the item usable.
5. The Herdr server or the item's pane is gone. Opening the item recreates it.

## Architecture

Sources, the app and Claude never call each other's internals. They meet in one folder per item.

```text
~/.docket/
  config.json           {"repos": {"owner/name": "/path/to/clone"}}
  enabled.json          {"<source id>": "<sha256 of its folder>"}
  sources/<id>/         source.json and its script
  items/<slug>/
    item.json           queue record
    doc.md              rendered by the source
    notes/*.md          written by Claude, shown as viewer tabs
    selection.json      current highlight, used once
    settings.json       Claude Code hooks and permissions
  worktrees/<slug>/     git worktree, if the item has a repo tag
```

Highlight-to-chat: a Claude Code `UserPromptSubmit` hook adds the saved selection to the next message.

## App behavior

Window: queue on the left, viewer in the middle, chat on the right, terminal below.

Queue. Items sort by `updatedAt`, newest first, and filter by source and tag. You can add or edit tags on an item.
Sync never overwrites your tags. Done items are hidden behind a toggle.

Viewer. Read-only Markdown with raw HTML off and remote images blocked. Links open in the browser. Reloads when a file changes.

Highlight. Selecting text saves `{doc, heading, text}` to `selection.json`, capped at 8,000 characters. A chip above
the chat shows it, with a button to clear it. A new selection replaces the old one.

Opening an item:
1. If it has a `repo` tag: `git -C <clone> worktree add --detach ~/.docket/worktrees/<slug>`, then `gh pr checkout <pr>` inside it when there is a `pr` tag.
2. Write `settings.json` (below).
3. `herdr workspace create --cwd <worktree or item folder> --label <slug> --env DOCKET_ITEM=<item folder> --no-focus` and take `.result.root_pane.pane_id`.
4. `herdr agent start dk-<hash> --kind claude --pane <pane> -- --settings <item>/settings.json --add-dir <item folder> --remote-control "<title>"`.
5. The chat panel runs `herdr agent attach dk-<hash>` in a pseudo-terminal. If the agent already exists, skip steps 1 to 4.

The terminal panel is an ordinary shell in the same folder. It does not survive closing the app.

Hooks and permissions in `settings.json`:
- `SessionStart`: gives Claude the title, tags and path of `doc.md`, and says to put write-ups in `notes/`
- `UserPromptSubmit`: prints the selection to stdout, then deletes `selection.json`
- `permissions.defaultMode`: `acceptEdits`
- `permissions.ask`: `Bash(git push:*)`, `Bash(gh pr comment:*)`, `Bash(gh pr review:*)`, `Bash(gh pr merge:*)`, `Bash(gh api:*)`

## Source extension API (version 1)

A source is a folder with a manifest and one program in any language: list, render, check.

Manifest `sources/<id>/source.json`:

```json
{"apiVersion": 1, "id": "github-prs", "name": "GitHub PRs", "exec": "./source.py", "intervalSeconds": 300, "env": []}
```

`id` matches `^[a-z][a-z0-9-]{0,31}$` and equals the folder name. `intervalSeconds` >= 60. The program gets `PATH`,
`HOME` and only the variables named in `env`.

| Command | Stdin | Stdout |
| --- | --- | --- |
| `exec list` | nothing | `{"items": [Item]}` |
| `exec render` | one Item | Markdown, saved as `doc.md` |
| `exec check` | one Item | `{"state": "open"}` or `{"state": "closed"}` |

Item: `{"id","title","updatedAt","tags":{string:string},"payload":any}`. `repo` and `pr` tags drive the worktree.

Rules:
- Exit 0 means success. Anything else shows stderr in the app and changes nothing.
- Each call has a 60-second limit and a 5 MB output limit.
- `render` runs when an item is new or its `updatedAt` changes.
- `check` runs for open items missing from `list`. Being missing never closes an item by itself.
- Closed with a session: mark `closed_at_source` and keep it visible. Closed without one: mark `done`.
- Sources only read.

Item folder name: `<source id>-<hash>`, hash = first 12 hex chars of SHA-256 of the item id.

Enabling: a new or changed source stays off until you click Enable, after seeing its files and requested variables.

Adding a source: the Add source button opens a Claude session in `sources/`, with this contract as
`sources/README.md` and the GitHub source as the example.

## Build tasks

Rust in `src-tauri/src/`, UI in `src/`. Write each listed test first. `cargo test` in `src-tauri` and `npm test` at
the root must pass before each commit.

### Task 1: Prove the risky parts

Throwaway Tauri window in `spike/`; results in `spike/RESULTS.md`.
- xterm.js with `portable-pty` runs `herdr agent attach` and accepts typing and resizing
- Closing and reopening the window finds the same session
- The session shows up in the Claude phone app
- A `UserPromptSubmit` hook passed with `--settings` reaches Claude from desktop and phone
- How to start the Herdr server when it is not running

### Task 2: Store and sync

Files: `store.rs`, `source.rs`, `sync.rs`. Produces `run_source(dir, cmd, stdin) -> Result<String, SourceError>`,
`item_slug(source, id) -> String`, `sync(source) -> Result<SyncReport, SourceError>`.
- Test `failed_list_changes_nothing`: exit 1, bad JSON and timeout each leave every item file identical
- Test `missing_item_is_checked`: absent from `list` with `check` open stays `open`
- Test `closed_with_session` gives `closed_at_source`; `closed_without_session` gives `done`
- Test `user_tags_survive_sync`
- Test `changed_source_is_disabled`: editing any file in the folder stops it running

### Task 3: GitHub PR source

Files: `sources/github-prs/source.json`, `source.py`, `test_source.py`.
- `list` merges `gh search prs --state=open` for `--review-requested=@me` and `--author=@me`, without duplicates
- `render` outputs title, author, description, comments, then each changed file as `## <path>` with a `diff` block
- `check` returns `closed` when `gh pr view` reports merged or closed
- Tests use a fake `gh` on `PATH`, including a PR with a diff over 5 MB, which is cut with a note

### Task 4: Sessions

Files: `session.rs`, `worktree.rs`, `hooks.rs`. Produces `open_item(slug) -> Result<Session, OpenError>`,
`Session { agent: String, cwd: PathBuf }`.
- Implement the opening steps and `settings.json` as in App behavior
- Test `unmapped_repo_is_a_clear_error` and `existing_worktree_is_reused`
- Test `branch_checked_out_elsewhere_is_a_clear_error`
- Test `path_comes_from_login_shell`: tools are found when the app starts with only `/usr/bin:/bin`
- Test `selection_hook_runs_once`: second run prints nothing
- Test `missing_agent_is_recreated`

### Task 5: The window

Files: `Queue.tsx`, `Viewer.tsx`, `Term.tsx`, `App.tsx`, `pty.rs`.
- Four panes, wired to Tasks 2 to 4; one `Term` component serves chat and shell
- Test: raw HTML and remote images in `doc.md` do not render
- Test: selecting under a heading saves that heading and text
- Test: selections over 8,000 characters are cut with a note

### Task 6: Add a source from inside the app

- Add source button, `sources/README.md`, and the Enable screen
- Settings for the repo path map

### Done when

- A PR waiting on you appears without any manual step
- You highlight a diff line, ask a question, and Claude answers about that line
- Asking Claude to comment on the PR stops at a permission prompt
- You continue that session from your phone
- Merging the PR marks the item `closed_at_source`
- Claude adds a second source from inside the app, and it works after Enable with no rebuild
