# Settings tab, and sources and workspaces in the main app

## Intent

Docket is moving toward Claude sessions you never manage yourself. Each part of the app gets its own session,
set up and torn down as part of the UX flow, and each session only sees what that part needs. Eventually a root
**dispatcher** session in the queue manages the queue and its sources (writing their queries), and gives
instructions to the per-item sessions and sets them up. You'd spend most of your time with the dispatcher and
occasionally open an item's own session.

That splits the app in two:

- **Settings** holds global things: plugins (reviewing, enabling, writing new ones with Claude), and later auth
  and UI preferences.
- **Sources, their queries, and workspaces** are part of the main app experience, not settings. Adding a workspace
  is like adding a project in Zed.

This PR is the first step: the Settings tab with its plugin-writing Claude session, and moving sources and
workspaces into the main screen.

## Roadmap (context only; not this PR)

1. **This PR.** Settings tab (plugins plus a plugin-writing Claude session). Sources and workspaces move into the
   main screen, still with today's forms.
2. **Structured source settings, VS Code style.** One set of settings edited three ways: a form built from a JSON
   Schema the plugin declares, a JSON view, and Claude. Every edit is checked against the schema. Workspace
   plugin status moves out of the file people edit.
3. **The dispatcher session in the queue.**

## Goals

- The header becomes `Queue | Settings`. The Sources and Workspaces tabs go away.
- **Settings** shows the source plugin and workspace plugin tables, with review and enable working as today, next
  to a Claude panel.
- **The Settings Claude session writes and edits plugins.**
  - Its only working folders are `source-plugins/` and `workspace-plugins/`.
  - It starts by itself the first time you open Settings, and after that you're reattached to the live session.
  - There are no Start or End buttons.
  - It replaces the "Add source plugin" session (`dk-add-source`).
- **The queue screen's left column gets Sources and Workspaces sections** under the queue list, each with a `+`.
  - Clicking `+`, a source or a workspace opens its page in the main area, where the item viewer normally is.
  - That page uses today's forms and actions: create, pause, sync now, delete for sources; create, add plugin,
    retry, remove for workspaces.
  - Picking a queue item goes back to the viewer.

## Non-goals

- Structured or JSON settings, schemas, or a JSON view (step 2).
- The dispatcher, or any Claude session for sources or workspaces (step 3).
- Auth and UI-preference sections. They get added when they have something in them, not as empty placeholders.
- Changing how per-item sessions start and end.

## Anti-goals

- **A plugin Claude writes or edits must never run without your review.** The enabled record stores each
  plugin's hash, and a changed plugin already counts as not enabled. That stays. The session can't edit
  `enabled-*.json`; a deny rule enforces it, and the file is outside its folders anyway.
- **The Settings session must not see or touch items, sources' records, workspaces, clones or worktrees.**
- Settings must not become a place where queue work happens.

## Approaches

One sensible way, given the roadmap:

- **Picked: Settings gets a session scoped to the plugin folders, and sources and workspaces move into the queue
  screen with their existing forms.** This builds toward the session-per-surface model, and the forms already work.
- **Not picked: a Settings session rooted at `~/.docket` that edits sources and workspaces too** (the earlier
  draft). It puts queue configuration in Settings and gives that session far more access than it needs. Both go
  against the roadmap.
- **Not picked: building structured settings in this PR.** It belongs with sources and queries (step 2). Doing it
  now would build it in the wrong place.

## Design

### Screens

```
Queue screen                                      Settings screen
┌───────────────┬──────────────────────────┐      ┌──────────────────────────┬────────────────────┐
│ filters       │                          │      │ Source plugins           │ Claude · plugins   │
│ queue items   │ viewer / chat / shell    │      │  table, review/enable    │                    │
│ …             │   — or —                 │      │ Workspace plugins        │  terminal          │
│───────────────│ source / workspace page  │      │  table, review/enable    │                    │
│ Sources    +  │                          │      │                          │                    │
│  docket-gh ●  │                          │      │                          │                    │
│ Workspaces +  │                          │      │                          │                    │
│  docket    ●  │                          │      │                          │                    │
└───────────────┴──────────────────────────┘      └──────────────────────────┴────────────────────┘
```

- The dots are status: synced or error for sources; ready, creating or error for workspaces.
- On a source page, "New source" stays disabled when no source plugin is enabled, with a hint pointing to
  Settings. Same for workspaces' "Add plugin".
- The queue's state (selected item, chat) is kept when you switch screens, as it is today.
- *(Builder's call.)* A source or workspace page replaces the whole main area: viewer, chat and shell. The
  item's terminals detach and reattach when you go back, the way they do when you switch items. Clicking the
  already-selected queue item also goes back.

### Settings session

- Working folder: `DOCKET_HOME/sessions/settings/`. It holds only `CLAUDE.md`, which says:
  - what the session is for
  - where the plugin contracts are (`source-plugins/README.md`, `workspace-plugins/README.md`)
  - how to test a plugin by hand
  - that a new or changed plugin needs your review in Settings before it runs
- The Claude settings file lives outside the working folder, at `DOCKET_HOME/sessions/settings.json`, and is
  passed with `--settings`. That way the session can't rewrite its own rules. *(Builder's call.)* It holds:
  - `permissions.additionalDirectories`: the two plugin folders
  - `defaultMode: acceptEdits`
  - the existing `hooks::ASK` rules
  - **deny** `Read`, `Edit` and `Write` on `items/`, `sources/`, `workspaces/`, `bin/`, `enabled-*.json`, and
    `sessions/` except its own `CLAUDE.md`
  - **deny** `Edit` and `Write` on `sessions/settings/.claude/`
- *(Builder's call.)* How strong is the isolation? The deny rules are a backstop. The real guarantee that a
  plugin can't run unreviewed is still the hash check. Bash is not sandboxed, because the session has to run
  plugins to test them. Sandboxing sessions is part of the later session-isolation work, not this PR.
- Docket rewrites `CLAUDE.md` and the settings file each time it starts the session. It records a hash of what it
  wrote. *(Builder's call.)* When you open Settings and the live session's hash differs from what this build
  would write (after an upgrade, say), Docket quietly ends it and starts a new one. Otherwise it reattaches.
- Herdr agent `dk-settings`, in a Herdr workspace labelled `settings`. Remote control title: `Docket: settings`.
- It starts when the Settings tab is first shown. If one is already alive (in Herdr, from an earlier run), Docket
  attaches to it. If the session exits, the panel shows a one-line note and starts a new one the next time you
  open Settings.
- There's no opening prompt. It waits for you.

### Removed

- `open_add_source`, `ADD_SOURCE_AGENT`, `add-source-settings.json`, and the Sources screen's add-session
  panel. A live `dk-add-source` agent is left alone.

### Docs

- README "First run" and "Layout": Settings for plugins, then sources and workspaces from the queue screen's
  sidebar.

## Left to the builder

- Styling of the sidebar sections and the source and workspace pages.
- How the existing `Sources` and `Workspaces` components are split up: the plugin tables go to Settings, the rest
  becomes the pages.
- Exact CLAUDE.md wording.
