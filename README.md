# Docket

A Mac app that turns what needs you (open PRs, and anything a source script can list) into a queue. Each item
opens as a read-only document with its own Claude Code session, running in Herdr so it outlives the app and
can be continued from the Claude phone app.

**Live demo:** <https://nikordaris.github.io/docket/>, a Storybook of the real UI running on a fake backend with
scripted Claude sessions (see [src/mocks/README.md](src/mocks/README.md)). Each PR gets its own preview and
before/after screenshots in a comment.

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
npm run storybook        # the UI on a fake backend, at http://localhost:6006
npm run build-storybook && node scripts/storybook-shots.mjs --out shots   # screenshot every story
(cd src-tauri && cargo test --lib)
(cd src-tauri && cargo test --lib -- --ignored)   # live: starts a throwaway Herdr server, syncs your real PRs read-only
npm run tauri build      # src-tauri/target/release/bundle/macos/Docket.app
```

`npm run dev` keeps dev data in `.docket-dev/` in the repo (gitignored) and runs Claude sessions in a separate
Herdr session (`docket-dev-<8 hex>`, one per checkout, from a hash of its `.docket-dev` path; `herdr session list`
shows it), so it never touches the installed app's `~/.docket` or agents, or another checkout's. Delete
`.docket-dev/` to start fresh. It also puts Homebrew's rustup on PATH for you.

Under the hood: `DOCKET_HOME=/some/dir` picks the store (default `~/.docket`) and `DOCKET_HERDR_SESSION=name` picks
the Herdr session (default: Herdr's default session; with `DOCKET_HOME` set too, `name-<hash of DOCKET_HOME>`). `npm run tauri dev` runs without either, i.e. against your real data.

## Layout

- `src-tauri/src/` — `store` (files under `~/.docket`), `plugin` (manifests and settings shared by both plugin
  kinds), `source` + `sync` (source plugin API v1), `workspace` (workspace plugin API v1), `hooks` (Claude settings and hook scripts), `session` (Herdr), `pty`, `shellenv` (login-shell PATH),
  `toolconfig` (tool paths from `settings.json` and the setup check),
  `app` (Tauri commands).
- `src-tauri/src/settings_session.rs` — the Settings Claude session (see below).
- `src-tauri/src/mcp.rs` — Docket's MCP server, how Claude sessions change the docket (see below).
- `src/` — `Queue` (every docket as a foldable group of its items), `Viewer`, `Term` (xterm.js, used for chat
  and shell), `Sources` / `Workspaces` / `Dockets` / `Home` (their pages in the main area), `Settings`, `Setup` (Settings → Tools
  and the setup banner), `Plugins` + `PluginReview`
  (shared plugin list, review and settings form).
- `source-plugins/` — the bundled GitHub plugin and the source plugin contract (`README.md`); copied to
  `~/.docket/source-plugins/` on start.
- `workspace-plugins/` — the bundled git plugin and the workspace plugin contract (`README.md`); copied to
  `~/.docket/workspace-plugins/` on start.

The top of `~/.docket` holds what's yours: `dockets/`, `items/`, the two plugin folders and `settings.json`.
Docket's own files go in `~/.docket/.internal/`: the hook scripts item sessions run (`bin/`, rewritten when a
session opens), the Settings and Docket sessions' folders and Claude settings (`sessions/`), and the plugin enable
records (`enabled-*.json`, changed only by enabling a plugin in Settings). Older versions kept these at the top;
Docket moves them on start, leaving the old `bin/` until every item that uses it has been reopened (a running
session's hooks still point there).

Both use reviewed, then enabled **plugins** and named **instances** of them with settings.
A **docket** is a queue of work items and the place they're worked on: `~/.docket/dockets/<name>/`. It's filled by
the **sources** that belong to it. A source says what needs you: the GitHub plugin plus `repo=owner/name` and
"issues assigned to me" is a source, and its items go in its docket. Sources are kept in the docket's
`sources.json` (apart from `docket.json`, which Docket rewrites as plugins set up), and their names only need to be
unique within the docket. You also add **workspace plugins** to a docket: the work area an item is pulled into to
be worked on. A git repo is one kind (git: a clone in `<instance>/repo`, a worktree per item in
`<instance>/worktrees/<slug>`); each instance gets its own folder in the docket.

When a source syncs, each new item is in its docket from the start and gets a data folder there,
`items/<slug>/`: a copy of the item kept up to date, plus its notes. Sync never runs workspace plugins or starts
sessions. When you open an item, the docket's workspace plugins prepare what it needs (e.g. a worktree), and Claude
starts in the data folder with those directories as additional directories in its settings. Ending the session
releases them; the item stays in its docket. See `workspace-plugins/README.md`.

Every item has Docket's own **status**, kept apart from the source's:

| Status | Set by |
| --- | --- |
| `triage` | sync, when the item first arrives |
| `todo` | you or Claude, accepting it |
| `in_progress` | starting its Claude session (ending the session leaves it in progress) |
| `done` | you or Claude |
| `declined` | you or Claude: an archive you can look through and revive from |

When the source closes an item, Docket marks it **closed at source** and leaves the status alone, so you decide
whether it's done or declined. Each docket also has `items.json`, an index of its items (slug, title, status,
source state, folder, tags), which Docket rewrites on every change.

Each docket has its own **Claude session**, for managing that docket (its items, sources and workspace plugins); it
runs in the docket's folder and can't reach other dockets. It triages new items and settles ones the source closed
with the MCP tools (see below): `list_items` (filter by status or source state), `set_item_status` and `tag_item`.
Each item has its own session too, which can set its own item's status and tags. There is no app-wide session.

The queue lists every docket as a group with its items under it; fold a group with its chevron. Click a docket's
header to see its page (with its sources and workspaces), its Claude session and a shell in its folder. The queue
shows active items (triage, todo, in progress) by default; filter by status to see done or declined ones. The
filters apply to every group. Two dockets may have sources
that list the same issue or PR (one fixes it, another tracks it): each keeps its own copy, with its own session.
Deleting a docket deletes its items, sources, folder and session; Docket refuses while any of its items has a
session.

Before dockets, the same folders were **workspaces** (`~/.docket/workspaces/<name>/workspace.json`), sources were
global (`~/.docket/sources/<name>/source.json`) and an item only got a workspace when opened. On start, Docket moves
`workspaces/` to `dockets/` (leaving `workspaces` as a link, so git's worktree links and running sessions still
resolve), then moves each source into the docket most of its items are bound to (or a new `default` docket if none
are) and puts its unbound items there. A docket holding other items of that source gets its own copy of the source.
The old source folders go to `~/.docket/legacy/sources/`.

The **Files** button in the viewer shows the same folders Claude can see as a tree (react-arborist). Files open in
tabs in a CodeMirror editor (Cmd+S saves; selecting lines sends them to Claude as a highlight). File access goes
through Tauri's fs plugin, which only reaches folders of items you've opened.

## Settings

Settings holds global things: the tools Docket runs (below), the source and workspace plugins (review and enable them here) and a Claude
session that writes and edits plugins. The session starts when you open Settings and stays attached; it runs in
`~/.docket/.internal/sessions/settings/` with the two plugin folders as its working directories, and its Claude
settings (`.internal/sessions/settings.json`, outside its folder) keep it away from items, dockets (and the sources in
them) and the enabled records. A plugin it writes or changes doesn't run until you review and enable it. When an update changes the
session's instructions or settings, Docket restarts it the next time you open Settings.

### Tools

Settings → Tools checks each program Docket needs (`herdr`, `claude`, `git`, `python3`, and `gh` for the GitHub
plugin): where it was found, its version, and whether `gh` is logged in. A banner across the app says when a
required one is missing. Finding them is instant; running them isn't (`gh auth status` asks GitHub), so results are
reused while they're good: a version until the program file changes, the GitHub login for 15 minutes. Check again
runs everything. Docket looks for them on your login shell's PATH. Like an IDE's "path to git", you can
point a tool at a specific program, and add folders to search first, in `~/.docket/settings.json` (Settings
edits it; so can you, and Docket picks up the change):

```json
{
  "tools": { "gh": "~/bin/gh-work", "python3": "/opt/homebrew/bin/python3.13" },
  "extraPath": ["~/.local/bin"]
}
```

A tool's path is linked into `~/.docket/.internal/tools/`, which goes first on the PATH Docket and its plugins run
with. Running sessions keep what they started with. `claude` can't be set there: Herdr starts it by typing `claude`
in the pane's shell, whose startup files set PATH, so your shell config decides which one runs. The same goes for
the `gh` and `git` Claude itself runs in a session.

## Claude sessions change the docket through MCP

Claude sessions don't edit `item.json`, `sources.json` or `docket.json` themselves. They call Docket's MCP tools
(`mcp__docket__*`), which run through the same code and locks as the UI. So each change is checked (only user tags
and Docket's status on items; source settings checked against the plugin), two sessions or a session and sync can't
overwrite each other, and the UI updates right away. Their settings keep those files read-only to them. Prose
(`doc.md`, notes) is still edited as files.

How it's wired: the app listens on a Unix socket, `~/.docket/run/mcp.sock` (only you can reach it). Docket starts
each session with `--mcp-config` pointing at a config it writes (`sessions/dockets/<name>.mcp.json`,
`items/<slug>/mcp.json`). That config runs `docket mcp --socket … --as <caller>`, the app's own binary as a small
stdio MCP server that passes each tool call to the socket. Nothing goes in your global Claude config.
The caller picks the tools: a docket's session (`--as docket:<name>`) gets that docket's items, sources and workspace plugins, and nothing of other dockets; an item session gets
`get_item`, `tag_item`, `set_item_status` and `refresh_item` (fetch it from its source now) for its own item only,
plus `get_threads`, `reply_comment` and `add_comment` for the comment threads on its docs (it can't resolve them; you
do). `delete_source` asks first; through Remote
Control the prompt reaches your phone. If the app isn't running, calls fail with a message saying so and work
again once it's back; the session keeps going. Roles keep sessions on their own work; they aren't a security boundary
against other programs running as you.

`cargo test --lib -- --ignored live_claude` (after `cargo build`) has the real `claude` CLI tag an item through
the shim.

## An item's flow: Item → Build → Review → Done

An item is an entry in **your** task list. Docket shows where its issue and pull requests stand, but it never moves the
item along by itself: you mark it done.

Working an item has three steps: **Item**, **Build** (Plan | Artifact) and **Review**. **Item** is the issue or PR
(`doc.md`); opening it starts no item session.
**Build plan** starts the item's **planning session**, which researches (WebSearch runs, WebFetch asks you first)
and writes `plan.md`, but changes no code: the worktrees are read-only to it. You edit and comment on the plan, then
press **Implement**: the plan locks (read-only to everyone) and the item's **build session** starts beside the planning
one. It builds with no web access and keeps `artifact.md`, the Artifact: an account of what was built and why.
The sessions are separate Herdr agents (`dk-<hash>-plan`, `dk-<hash>-build`, and `dk-<hash>-review` for Review), each with its own conversation,
settings (`items/<slug>/settings.<mode>.json`) and MCP identity (`item:<slug>:<mode>`), and they last for the item's
life; End session closes them all. They share no context, so the plan names the files and includes the snippets and
links it depends on.

The plan starts with **Existing work**: open pull requests already working on the item, found by the planning session
(for a GitHub issue, the PRs linked to close it or that mention it; for a PR item, the PR itself), with each one's
branch, state and what it already does, and where the build picks up: continue on a PR's branch, build on top of it, or
start fresh. You decide by editing that section or commenting on it. The build session checks out the branch it's
told to continue (`gh pr checkout`) in the item's worktree before changing code.

Build's **Changes** shows what the build changed in the item's worktrees against the branch they came from (`origin/HEAD`,
else main or master), committed or not, new files included. Docket diffs them again when you open it and when the build
session starts or stops working, and writes the result to `build.diff` in the item's folder. Comment on its lines as
on the Artifact: comments queue until Submit and go to the build session.

When the build is ready, press **Publish**. The build session publishes it as the docket's `on-publish-requested` skill
says; edit the skill for your workspaces' rules. By default it pushes, checks for a pull request already open for the
branch (and updates that one instead of opening another), or opens one with a line that files it under the item
(`Closes <repo>#<issue>` for a GitHub issue), then has Docket fetch the item, which takes it to Review.

**Sync**, in the item's header, fetches the item from its source now (its doc, pull requests and their changes), on any
step; Docket also does it on its own every few minutes.

**Review** shows the item's pull requests, one at a time (pick one in the side panel or the header's branch switcher;
stacks show as an indented chain). Press **Review PR** and Claude reviews it: it comments on lines in
**Changes** (the diff), and writes **Summary** (`prs/<n>/review.md`): what changed and why, for a person, and its
verdict. Reply to its comments, or resolve the ones you disagree with. Comment yourself in either tab: select text in
the summary, or press **+** beside a diff line; threads show inline, under the passage or line. The Review step's chat
is the **review session**, on your pull requests too: it reviews and answers your comments, and can read and run `gh`,
but not change code. **Submit review…** opens a dialog:

- On someone else's pull request: **Comment**, **Approve**, **Request changes** (posted as one GitHub review), or
  **Ask Claude** (the review session answers, nothing posted).
- On yours: **Send to Claude** (the **build session** answers each thread and fixes what it agrees with), or
  **Comment on the PR**.

**Discard all** (in the dialog, and beside Submit on the plan and the Artifact) throws away every unsent comment there.

A pull request built elsewhere arrives already at Review: its Build step is the PR's description, and nothing is
planned after the fact. The GitHub source folds every PR that closes an issue into that issue's item.

When every pull request is merged or closed, or the source closes the item, a banner says so. The item stays as it is
until you press **Mark done** (or set its status).

### Events and docket skills

What Docket asks Claude to do is up to you. Docket does the deterministic work in code (polling sources, mapping pull
requests to items, rendering diffs, anchoring comments, delivery) and sends **events** to the item's sessions. Each
event runs a **skill** in the docket's `.claude/skills/`, which is shown in the docket's file tree:

| Event | When | Default skill |
|---|---|---|
| `plan.requested` | Build plan | `on-plan-requested`: research and write `plan.md` |
| `build.requested` | Implement | `on-build-requested`: build the plan, keep `artifact.md` |
| `publish.requested` | Publish | `on-publish-requested`: push, open the PR that closes the item (or update the open one), then `refresh_item` |
| `review.requested` | Review PR | `on-review-requested`: comment on the changes, write the PR's `review.md` |
| `comments.submitted` | Submit review | `on-comments-submitted`: post the review (then `mark_posted`), or answer the threads |
| `item.done` | You set the item done | none |
| `pr.opened`, `pr.updated`, `pr.review_changed`, `pr.checks_changed`, `pr.merged`, `pr.closed` | Sync sees a PR change | none |
| `item.closed_at_source` | Sync sees the source close the item | none |

The event's details are written to `items/<slug>/events/<id>.json` in the item's data folder, and the skill gets that
path as its argument. An idle session gets `/on-<type> <path>` typed in; a working one is told by its hooks to run the
skill. **No skill, no event:** Docket sends nothing for an event type without a skill, so events you don't use cost
no tokens. A source event waits in the outbox until the session next runs, and a newer one replaces it.

Docket writes the default skills when they're missing and never overwrites one you've edited (delete it to get the
default back). Old `prompts/plan.md` and `prompts/build.md` edits move into the matching skill once, and `prompts/`
becomes `prompts.old/`. To react to an event that has no default, add a skill. For example,
`.claude/skills/on-pr-merged/SKILL.md`:

```markdown
---
name: on-pr-merged
description: Docket runs this when one of the item's pull requests is merged. Don't run it on your own.
---

A pull request on this item was merged. Read the event's JSON file ($ARGUMENTS): `pr` is its number and `data` its
details. If it was the bottom of a stack, rebase the next branch onto the base (`gh stack sync`) and push. Tell me
in one line what you did.
```

Or `.claude/skills/on-item-done/SKILL.md`, to tidy up once you mark an item done:

```markdown
---
name: on-item-done
description: Docket runs this when the user marks the item done. Don't run it on your own.
---

The user marked this item done ($ARGUMENTS has its title and pull requests). Delete merged local branches in the
worktree, and comment "Done" on the issue if it's still open. Change no code.
```

Both docs live in the item's data folder. Docket's own state for them is in `items/<slug>/`: `flow.json` (the stage,
what you last saw, who wrote each line), `comments.json` (threads; only Docket writes it) and the delivery
`outbox/`. You comment in threads; Claude replies with the `reply_comment` tool and asks with `add_comment`, and only
you resolve a thread.

Comments on the plan and the Artifact queue until you press Submit, which writes one batch per session to
`outbox/<plan|build>/` (a pull request's comments go as one `comments.submitted` event instead). A working
session picks its batches up through its own hooks (`comments_hook.py`): after each tool call (`PostToolUse`), or when
it tries to stop (`Stop` sends it back to answer them). For an idle session, Docket types them in with
`herdr agent prompt`; a session blocked on a dialog is left alone until the dialog is answered. Every deliverer claims
a batch by renaming it into `delivered/` first, so each comment arrives once; Docket then marks it delivered. Build plan
and Implement send their opening prompts the same way. A background poll of `herdr agent list` (every 1.5s) drives
this and sends the UI each session's state (`agent-status`). `doc_guard.py` (PreToolUse) keeps the locked plan
read-only for a planning session that was already running when you pressed Implement.

If a session gets stuck (it refuses every prompt, or says a skill is unknown), **Restart** in the chat header starts
its Claude again with fresh settings, hooks and skills, and resumes its conversation (the session-start hook notes
Claude's session id in `items/<slug>/claude-session.<mode>`). A hook whose script is missing fails without blocking
the session, and an event tells the session where its skill's `SKILL.md` is, in case it didn't load the skill.

The Claude panel follows the step you're on: the docket's session on Item, the planning session on Plan, the build
session on Artifact, and on Review the session that works on the selected pull request. On an item it starts collapsed (the docs are where you steer; open it with Chat or the footer
toggle, and it remembers). Each chat stays attached while you switch steps. When a session waits on a permission
dialog, the item header says so with **Open chat**, and another step's waiting session shows ⚠ on its step.

## Item sessions run in Claude's sandbox

Item sessions run with Claude Code's [built-in sandbox](https://code.claude.com/docs/en/sandbox-reference), set in
the item's `settings.json` (`hooks.rs`). Shell commands run without prompting inside it, and there is no way out of it
(`failIfUnavailable`, no unsandboxed retries), except `git push` from the build session: it runs outside the sandbox
(`excludedCommands`) so it can use your SSH keys and credential helpers, and asks you first every time. Only a plain `git push …` on its own leaves the sandbox; a hook (`push_guard.py`) turns back pushes chained to other commands, and tells Claude to run them alone. They can reach only GitHub and the npm, PyPI, crates.io and Go
registries; other hosts are refused without asking. `GITHUB_TOKEN` and `GH_TOKEN` are hidden from them (`gh`'s own
login still works), and `~/.ssh` and `~/.aws` are blocked. They can write to the item's folder and worktrees, and to
the clone's shared `.git` so commits work, but not to its hooks or config, and to the package managers' download
caches in your home folder (`~/.npm`, pip, Cargo, Go, Yarn and pnpm caches) so installs work. The prompts for `git push`, `gh api`, and
creating, editing, commenting on, reviewing and merging PRs stay. `WebSearch` and `WebFetch` follow the permission rules, not the network list.

On macOS the sandbox is built in. On Linux it needs `bubblewrap` and `socat`; without them, starting a session says so.
The session can still use your GitHub login, and GitHub is on the list, so a hijacked session could send data out
through GitHub.

## First run

1. Settings → Tools: install anything marked missing (or give its path), and run `gh auth login`. Then Review &
   enable the GitHub plugin and Git repository.
2. `+` at the top of the queue → a name (e.g. `docket`). On its page, Add workspace: Git repository, named e.g.
   `code`, repository `owner/docket`. Docket clones it into `~/.docket/dockets/docket/code/repo`. A docket with no
   workspaces is fine for items that aren't code: each item still gets its own folder of local files.
3. On the docket's page, Add source: a name, `owner/name`, and what becomes a work
   item (PRs waiting for your review, your PRs, all PRs, issues assigned to you, all issues). Items appear in the
   docket within a minute. The docket's Claude session, in the panel on its page, can do steps 2 and 3 for you.
4. Pick an item → Start Claude session. It opens in its docket; PR items get a worktree on the PR branch, and
   Claude is told where it is. The first time, Claude asks whether to trust the folder; answer it in the chat panel.

## License

Docket is source-available under the [PolyForm Shield License 1.0.0](LICENSE). In short, and not as legal
advice:

- **You can** use Docket for anything, personal or professional (including at your job, for your company's
  work), read and change the code, and share it with the license attached.
- **You can't** use it to provide a product that competes with Docket: selling it, rebranding it, or offering
  it (or something built on it) as a substitute. That holds even if the product is free.

If you want terms that aren't covered, open an issue. The open-source software Docket is built with and runs
(including Herdr, Apache-2.0) is listed with its licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md).

## Support Docket

Docket is maintained in spare time. If it's useful to you, you can [sponsor it on GitHub](https://github.com/sponsors/nikordaris).
