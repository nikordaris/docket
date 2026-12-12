# Docket

A Mac app that turns what needs you (open PRs, and anything a source script can list) into a queue. Each item
opens as a read-only document with its own Claude Code session, running in Herdr so it outlives the app and
can be continued from the Claude phone app.

Spec and plan: [docs/mvp-plan.md](docs/mvp-plan.md). Task 1 spike results: [spike/RESULTS.md](spike/RESULTS.md).

## Dev setup (macOS)

```bash
brew install rustup herdr
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"   # add to ~/.zshrc; rustup is keg-only
rustup default stable
npm install
```

Also needed: Xcode command line tools, Node 20+, `python3`, `git`, `gh` (logged in) and Claude Code.

## Run, test, build

```bash
npm run dev              # app with hot reload, isolated from your installed Docket (see below)
npm test                 # vitest + GitHub source tests
(cd src-tauri && cargo test --lib)
(cd src-tauri && cargo test --lib -- --ignored)   # live: starts a throwaway Herdr server, syncs your real PRs read-only
npm run tauri build      # src-tauri/target/release/bundle/macos/Docket.app
```

`npm run dev` keeps dev data in `.docket-dev/` in the repo (gitignored) and runs Claude sessions in a separate
Herdr session (`docket-dev`; attach with `herdr --session docket-dev`), so it never touches the installed app's
`~/.docket` or its agents. Delete `.docket-dev/` to start fresh. It also puts Homebrew's rustup on PATH for you.

Under the hood: `DOCKET_HOME=/some/dir` picks the store (default `~/.docket`) and `DOCKET_HERDR_SESSION=name` picks
the Herdr session (default: Herdr's default session). `npm run tauri dev` runs without either, i.e. against your real data.

## Layout

- `src-tauri/src/` — `store` (files under `~/.docket`), `plugin` (manifests and settings shared by both plugin
  kinds), `source` + `sync` (source plugin API v1), `workspace` (workspace plugin API v1), `hooks` (Claude settings and hook scripts), `session` (Herdr), `pty`, `shellenv` (login-shell PATH),
  `app` (Tauri commands).
- `src-tauri/src/settings_session.rs` — the Settings Claude session (see below).
- `src-tauri/src/mcp.rs` — Docket's MCP server, how Claude sessions change the docket (see below).
- `src/` — `Queue` (all dockets or one) + `Sidebar` (workspaces, with their sources, under the queue), `Viewer`, `Term` (xterm.js, used for chat
  and shell), `Sources` / `Workspaces` (their pages in the main area), `Settings`, `Plugins` + `PluginReview`
  (shared plugin list, review and settings form).
- `source-plugins/` — the bundled GitHub plugin and the source plugin contract (`README.md`); copied to
  `~/.docket/source-plugins/` on start.
- `workspace-plugins/` — the bundled git plugin and the workspace plugin contract (`README.md`); copied to
  `~/.docket/workspace-plugins/` on start.

Both use reviewed, then enabled **plugins** and named **instances** of them with settings.
A **workspace** is a project folder, `~/.docket/workspaces/<name>/`, with its own **docket**: a queue filled by
the **sources** that belong to it. A source says what needs you: the GitHub plugin plus `repo=owner/name` and
"issues assigned to me" is a source, and its items go in its workspace's docket. Sources are kept in the
workspace's `sources.json` (apart from `workspace.json`, which Docket rewrites as plugins set up), and their names
only need to be unique within the workspace. You add plugin
instances to a workspace too, each in its own folder (git: a clone in `<instance>/repo`, a worktree per item in
`<instance>/worktrees/<slug>`).

When a source syncs, each new item is in its workspace from the start and gets a data folder there,
`items/<slug>/`: a copy of the item kept up to date, plus its notes. Sync never runs workspace plugins or starts
sessions. When you open an item, the workspace's plugins prepare what it needs (e.g. a worktree), and Claude starts
in the data folder with those directories as additional directories in its settings. Ending the session releases
them; the item stays in its docket. See `workspace-plugins/README.md`.

The queue shows **all dockets** merged, or one workspace's; the source and tag filters work inside either. Two
workspaces may have sources that list the same issue or PR (one fixes it, another tracks it): each docket keeps its
own copy, with its own session. Deleting a workspace deletes its docket, sources and folder; Docket refuses while
any of its items has a session.

Before workspaces owned sources, a source was `~/.docket/sources/<name>/source.json` and an item only got a
workspace when opened. On start, Docket moves each such source into the workspace most of its items are bound to
(or a new `default` workspace if none are), and puts its unbound items in that docket. A workspace holding other
items of that source gets its own copy of the source. The old folders go to `~/.docket/legacy/sources/`.

The **Files** button in the viewer shows the same folders Claude can see as a tree (react-arborist). Files open in
tabs in a CodeMirror editor (Cmd+S saves; selecting lines sends them to Claude as a highlight). File access goes
through Tauri's fs plugin, which only reaches folders of items you've opened.

## Settings

Settings holds global things: the source and workspace plugins (review and enable them here) and a Claude
session that writes and edits plugins. The session starts when you open Settings and stays attached; it runs in
`~/.docket/sessions/settings/` with the two plugin folders as its working directories, and its Claude settings
(`sessions/settings.json`, outside its folder) keep it away from items, workspaces (and the sources in them) and the enabled
records. A plugin it writes or changes doesn't run until you review and enable it. When an update changes the
session's instructions or settings, Docket restarts it the next time you open Settings.

## Claude sessions change the docket through MCP

Claude sessions don't edit `item.json`, `sources.json` or `workspace.json` themselves. They call Docket's MCP tools
(`mcp__docket__*`), which run through the same code and locks as the UI. So each change is checked (only user tags
and open/done on items; source settings checked against the plugin), two sessions or a session and sync can't
overwrite each other, and the UI updates right away. Their settings keep those files read-only to them. Prose
(`doc.md`, notes) is still edited as files.

How it's wired: the app listens on a Unix socket, `~/.docket/run/mcp.sock` (only you can reach it). Docket starts
each session with `--mcp-config` pointing at a config it writes (`sessions/docket.mcp.json`,
`items/<slug>/mcp.json`). That config runs `docket mcp --socket … --as <caller>`, the app's own binary as a small
stdio MCP server that passes each tool call to the socket. Nothing goes in your global Claude config.
The caller picks the tools: the Docket session gets items, sources (named by workspace and name) and workspaces; an item session gets
`get_item`, `tag_item` and `set_item_state` for its own item only. `delete_source` asks first; through Remote
Control the prompt reaches your phone. If the app isn't running, calls fail with a message saying so and work
again once it's back; the session keeps going. Roles keep sessions on their own work; they aren't a security boundary
against other programs running as you.

`cargo test --lib -- --ignored live_claude` (after `cargo build`) has the real `claude` CLI tag an item through
the shim.

## First run

1. Settings → Review & enable the GitHub plugin and Git repository.
2. Queue → `+` under Workspaces → a name (e.g. `docket`) → Add plugin: Git repository, named
   e.g. `code`, repository `owner/docket`. Docket clones it into `~/.docket/workspaces/docket/code/repo`. A workspace
   with no plugins is fine for items that aren't code: each item still gets its own folder of local files.
3. On the workspace, Add source (or `+` next to it in the sidebar): a name, `owner/name`, and what becomes a work
   item (PRs waiting for your review, your PRs, all PRs, issues assigned to you, all issues). Items appear in the
   workspace's docket within a minute.
4. Pick an item → Start Claude session. It opens in its workspace; PR items get a worktree on the PR branch, and
   Claude is told where it is. The first time, Claude asks whether to trust the folder; answer it in the chat panel.
