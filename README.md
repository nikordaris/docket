# Docket

A Mac app that turns what needs you (open PRs, and anything a source script can list) into a queue. Each item
opens as a read-only document with its own Claude Code session, running in Herdr so it outlives the app and
can be continued from the Claude phone app.

**Live demo:** <https://nikordaris.github.io/docket/>, a Storybook of the real UI running on a fake backend with
scripted Claude sessions (see [src/mocks/README.md](src/mocks/README.md)). Each PR gets its own preview and
before/after screenshots in a comment.

Where Docket is heading: [docs/design.md](docs/design.md).

## Dev setup (macOS)

```bash
brew install rustup
curl -fsSL https://releases.herdr.dev/core/install.sh | sh   # herdr-core (`hc`), into ~/.local/bin
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"   # add to ~/.zshrc; rustup is keg-only
rustup default stable
npm install
```

Also needed: Xcode command line tools, Node 20+, `python3`, `git`, `gh` (logged in) and Claude Code.

## Run, test, build

```bash
npm run dev              # app with hot reload, isolated from your installed Docket (see below)
npm test                 # vitest + GitHub source tests
npm run storybook        # the UI on a fake backend, at http://localhost:6006
npm run build-storybook && node scripts/storybook-shots.mjs --out shots   # screenshot every story
(cd src-tauri && cargo test --lib)
(cd src-tauri && cargo test --lib -- --ignored)   # live: starts a throwaway hc core, syncs your real PRs read-only
npm run tauri build      # src-tauri/target/release/bundle/macos/Docket.app
```

`npm run dev` keeps dev data in `.docket-dev/` in the repo (gitignored) and runs Claude sessions in an hc session
of the checkout's own (`docket-dev-<hash>`, printed at the start; list with `HC_SESSION=<name> hc ls`), so it never
touches the installed app's `~/.docket` or its agents, or another checkout's. When it ends, so does its orchestrator;
item sessions keep running until you end them, or `npm run dev:stop` ends them all. Delete
`.docket-dev/` to start fresh. [`dev.sh`](scripts/dev.sh) also puts Homebrew's rustup on PATH for you.
A dev build opens its window without taking focus, so a restart after a Rust change doesn't interrupt typing
elsewhere; click the window to use it. A built app comes to the front as usual.

Under the hood: `DOCKET_HOME=/some/dir` picks the store (default `~/.docket`) and `DOCKET_HERDR_SESSION=name` picks
the hc session (default: hc's `default` session). `npm run tauri dev` runs without either, i.e. against your real data.

## Install, and update from `main`

```bash
npm run install-app      # builds the latest main and puts it at /Applications/Docket.app
```

The installed app uses your real `~/.docket`. It checks `main` every minute, and when something lands a popup in
the bottom right offers the update: **Update** builds it in the background and restarts Docket. If the build
fails, the app you have stays. It all happens in a checkout of its own, so your branches and edits don't matter;
[`update.rs`](src-tauri/src/update.rs) says where that is and how it works. An app from `npm run dev` or
`npm run tauri build` doesn't update itself.

## Concepts

- A **docket** is a queue of work items. **Sources** fill it: a source plugin plus settings, such as the GitHub plugin
  with `repo=owner/name` and "issues assigned to me".
- A **workspace** is where a source's items are worked on, such as a git repo with a worktree per item, and how
  Claude works there: instructions, rules, skills, permissions. Sources in several dockets can share one.
- An **agent** says what a session is for and what it may do, in Claude Code's own formats. A workspace picks the
  agent for each stage of the work.
- Plugins are reviewed and enabled in **Settings**, which also checks the tools Docket needs, or by approving it when
  the orchestrator asks.
- Each **item** has Docket's own status (triage, todo, in progress, done, declined), kept apart from the source's.
  Opening an item starts its Claude sessions in Herdr, which run in Claude Code's sandbox.
- The **orchestrator** is the app-wide chat in the Claude panel. It sees every docket, knows what's shown, changes
  Docket for you, writes plugins, and hands item work to the item's session
  ([`orchestrator.rs`](src-tauri/src/orchestrator.rs)). You can also reach it from claude.ai or the Claude app, while
  Docket is running. Selecting an item switches the panel to the item's
  **session**, a chat about that item; the panel's breadcrumb goes back to Docket, and Sessions in the panel header
  lists the item's sessions as a tree ([`lib/panel.ts`](src/lib/panel.ts)). Sessions change Docket through its MCP tools,
  not by editing its files.

## Code map

Each part is documented where it lives (see "Docs live next to the code" in [AGENTS.md](AGENTS.md)).

| Where | What | Doc |
| --- | --- | --- |
| `src-tauri/src/` | The Rust side: store, dockets, sources, sessions, MCP, Tauri commands | [`lib.rs`](src-tauri/src/lib.rs) has the module map; each file's `//!` comment |
| `src/` | The React UI | each component's header comment; the API in [`src/lib/api.ts`](src/lib/api.ts) |
| `src/mocks/` | The fake backend for Storybook | [`src/mocks/README.md`](src/mocks/README.md) |
| `source-plugins/` | The bundled GitHub plugin, and the source plugin contract | [`source-plugins/README.md`](source-plugins/README.md) |
| `workspace-plugins/` | The bundled git plugin, and the workspace plugin contract | [`workspace-plugins/README.md`](workspace-plugins/README.md) |
| `src-tauri/defaults/` | The default agents | [`agent.rs`](src-tauri/src/agent.rs) |
| `docs/lifecycle.md` | What you can customize: events and their skills, workspaces, agents, MCP tools, plugins | |
| `docs/design.md` | Where the product is heading | |

Some topics:
- The `~/.docket` layout and item statuses: [`store.rs`](src-tauri/src/store.rs).
- The item doc, the plan, the brief and their history: [`itemdoc.rs`](src-tauri/src/itemdoc.rs). The item's session and
  comments: [`flow.rs`](src-tauri/src/flow.rs) and [`delivery.rs`](src-tauri/src/delivery.rs). What the buttons tell
  the session, through skills: [`events.rs`](src-tauri/src/events.rs).
- The MCP tools: [`mcp.rs`](src-tauri/src/mcp.rs).
- Workspaces and how their rules layer: [`workspace.rs`](src-tauri/src/workspace.rs).
- Agents and what they may do: [`agent.rs`](src-tauri/src/agent.rs). The sandbox: [`hooks.rs`](src-tauri/src/hooks.rs).
- Tool paths in `settings.json`: [`toolconfig.rs`](src-tauri/src/toolconfig.rs).

## First run

1. Settings → Tools: install anything marked missing (or give its path), and run `gh auth login`. Then Review &
   enable the GitHub plugin and Git repository under Settings → Plugins.
2. Settings → Workspaces → Add workspace: Git repository, with any name, e.g. "Docket code", repository
   `owner/docket`. Docket clones it into `~/.docket/workspaces/docket-code/checkout/repo`.
3. `+` at the top of the queue → any name (e.g. "Docket"). On its page, Add source: any name, `owner/name`, what becomes
   a work item (PRs waiting for your review, your PRs, all PRs, issues assigned to you, all issues), and the workspace.
   Items appear in the docket within a minute. Without a workspace, each item still gets its own folder of local files,
   which is fine for work that isn't code. The orchestrator, in the Claude panel, can do steps 2 and 3 for you.
4. Pick an item. It opens on its brief, which starts as the item's description: edit it to say what you want,
   then Submit brief to start the item's Claude session in plan mode. Its plan shows in the Plan view; approve it
   with one of Claude's own choices ("Yes, auto-accept edits" by default), and the session builds it. PR items get a worktree on the PR branch, and
   Claude is told where it is. The first time, Claude asks whether to trust the folder; answer it in the Claude
   panel, which shows the item's session.

## License

Docket is source-available under the [PolyForm Shield License 1.0.0](LICENSE). In short, and not as legal
advice:

- **You can** use Docket for anything, personal or professional (including at your job, for your company's
  work), read and change the code, and share it with the license attached.
- **You can't** use it to provide a product that competes with Docket: selling it, rebranding it, or offering
  it (or something built on it) as a substitute. That holds even if the product is free.

If you want terms that aren't covered, open an issue. The open-source software Docket is built with and runs
(including herdr-core, Apache-2.0) is listed with its licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md).

## Support Docket

Docket is maintained in spare time. If it's useful to you, you can [sponsor it on GitHub](https://github.com/sponsors/nikordaris).
