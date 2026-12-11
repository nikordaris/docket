# Settings Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `Queue | Settings` app where Settings holds the plugin tables and a self-starting, plugin-scoped Claude session, and sources and workspaces are managed from the queue screen's sidebar.

**Architecture:** New Rust module `settings_session` writes the session's folder, settings and hash, and starts, reuses or restarts the Herdr agent `dk-settings`. It replaces `open_add_source`. On the frontend, the plugin tables move into a new `Settings` screen. `Sources` and `Workspaces` become pages shown in the queue screen's main area, picked from a new sidebar under the queue list.

**Tech Stack:** Rust (Tauri 2, serde_json, sha2 (already a dependency)), React + TypeScript, vitest + @testing-library/react.

**Spec:** `docs/superpowers/specs/2026-12-10-settings-tab-design.md`

## Global Constraints

- Herdr agent name `dk-settings`; Herdr workspace label `settings`; remote-control title `Docket: settings`.
- Session working folder `DOCKET_HOME/sessions/settings/` (contains only `CLAUDE.md`); settings file `DOCKET_HOME/sessions/settings.json` (outside the working folder, passed with `--settings`); hash file `DOCKET_HOME/sessions/settings.hash`.
- Settings JSON: `permissions.defaultMode = "acceptEdits"`, `permissions.ask = hooks::ASK`, `permissions.additionalDirectories = [<source-plugins>, <workspace-plugins>]`, deny `Read`/`Edit`/`Write` on `items/`, `sources/`, `workspaces/`, `bin/`, `enabled-plugins.json`, `enabled-source-plugins.json`, `sessions/settings.json`, `sessions/settings.hash`; deny `Edit`/`Write` on `sessions/settings/.claude/`. Paths absolute, in Claude Code's `//abs/path/**` form.
- No opening prompt. No Start/End buttons in the Settings panel.
- A live `dk-add-source` agent is left alone (never closed by this code).
- Header nav: exactly `Queue`, `Settings`.
- Plugins stay gated by the existing hash-based enable check; nothing here writes `enabled-*.json`.

## Review Focus

1. Opening Settings twice in quick succession (StrictMode double-mount, fast tab flipping) → exactly one agent start; the second call reuses it. Pinned in Task 1 (`concurrent_opens_start_once`) and Task 2 (`starts_session_once_per_mount`).
2. Herdr missing or its server failing to start → the Settings panel shows the error and a "Try again" button instead of a blank terminal. Pinned in Task 2 (`shows_error_and_retries`).
3. You `/exit` the session → panel shows "The session ended." and the next time Settings is shown it starts a new one. Pinned in Task 2 (`restarts_after_exit_on_next_show`).
4. App upgrade changes CLAUDE.md or settings while the old session is alive → restarted, not reattached; unchanged → reattached without closing. Pinned in Task 1 (`changed_settings_restart_the_session`, `unchanged_settings_reattach`).
5. The source or workspace whose page is open gets deleted → page falls back to the "not found" state with a way back, no crash. Pinned in Task 3 (`deleted_source_page_shows_gone`).

---

### Task 1: Settings session backend

**Files:**
- Create: `src-tauri/src/settings_session.rs`
- Modify: `src-tauri/src/lib.rs` (add `mod settings_session;`, swap `app::open_add_source` for `app::open_settings_session` in `generate_handler!`)
- Modify: `src-tauri/src/app.rs` (delete `ADD_SOURCE_AGENT` and `open_add_source`; add `open_settings_session`; `TermKind::Agent` attach cwd → `st.store.root`; update its doc comment)
- Modify: `src-tauri/src/session.rs` (make the test module's `FakeHerdr` reusable: `#[cfg(test)] pub(crate) mod tests` and `pub(crate) struct FakeHerdr` with `pub(crate)` fields)
- Test: inline `#[cfg(test)] mod tests` in `settings_session.rs`

**Interfaces:**
- Consumes: `session::Herdr` (`ensure_server`, `agent_exists`, `close_workspaces_labeled`, `create_workspace`, `start_agent`), `store::Store`, `store::write_atomic`, `hooks::ASK`, `app::install_bundled`.
- Produces:
  - `pub const AGENT: &str = "dk-settings";`
  - `pub fn files(store: &Store) -> (String /*CLAUDE.md*/, serde_json::Value /*settings*/)` — pure.
  - `pub fn open(store: &Store, herdr: &dyn Herdr) -> Result<String, String>` — returns `AGENT`.
  - Tauri command `open_settings_session(state) -> Result<String, String>` (async, `spawn_blocking`, guarded by a `static OPEN: Mutex<()>`).

- [ ] **Step 1: Write the failing tests** in `settings_session.rs`, using `tempfile` stores and `crate::session::tests::FakeHerdr`:

```rust
#[test] fn settings_scope_the_session_to_plugin_folders() {
    // files(): additionalDirectories == [source-plugins, workspace-plugins] (absolute);
    // deny contains "Read(//<root>/items/**)", "Edit(//<root>/enabled-plugins.json)",
    //   "Write(//<root>/sessions/settings.json)", "Edit(//<root>/sessions/settings/.claude/**)";
    // defaultMode == "acceptEdits"; ask == hooks::ASK;
    // CLAUDE.md mentions "source-plugins/README.md", "workspace-plugins/README.md" and "review".
}
#[test] fn first_open_writes_files_and_starts_agent() {
    // open(): sessions/settings/CLAUDE.md, sessions/settings.json, sessions/settings.hash exist;
    // calls contain "close settings", "create settings <root>/sessions/settings", and a start line
    // with "dk-settings", "--settings <root>/sessions/settings.json", "--remote-control Docket: settings";
    // the start args contain no prompt after the title.
}
#[test] fn unchanged_settings_reattach() {
    // open() twice: second returns "dk-settings" with no new close/create/start calls.
}
#[test] fn changed_settings_restart_the_session() {
    // open(); overwrite sessions/settings.hash with "stale"; open() → new "close settings" + start.
}
#[test] fn dead_agent_is_started_again() {
    // open(); clear fake.agents; open() → a new start.
}
#[test] fn concurrent_opens_start_once() {
    // two threads call open_locked(store, herdr) (the Mutex-guarded wrapper the command uses) → one start.
}
#[test] fn add_source_agent_is_left_alone() {
    // fake has "dk-add-source" alive; open() never pushes "close add-source".
}
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `(cd src-tauri && cargo test --lib settings_session)`
Expected: compile error, `settings_session` / `files` / `open` not found.

- [ ] **Step 3: Implement `files`, `open`, `open_locked` and the command**

`open`: `install_bundled(store)`; compute `(md, json)` from `files`; `hash = sha256(md ‖ pretty(json))` (hex). If `herdr.agent_exists(AGENT)` and the stored hash equals `hash` → return. Otherwise write the three files with `write_atomic`, `ensure_server`, `close_workspaces_labeled("settings")`, `create_workspace(<sessions/settings>, "settings", &[])`, `start_agent(AGENT, &pane, ["--settings", <path>, "--remote-control", "Docket: settings"])`. `open_locked` takes `static OPEN: Mutex<()>` around `open`. Note: FakeHerdr's `create_workspace` reads `env[0]`; pass `[("DOCKET_SESSION".into(), "settings".into())]` as env so it doesn't panic and the agent can tell where it runs.

- [ ] **Step 4: Run the tests and the full suite**

Run: `(cd src-tauri && cargo test --lib)`
Expected: all pass, including the existing `session` tests.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src
git commit -m "Settings Claude session scoped to plugin folders; replaces Add source"
```

---

### Task 2: Settings screen

**Files:**
- Create: `src/Settings.tsx`, `src/Settings.test.tsx`
- Modify: `src/lib/api.ts` (replace `openAddSource` with `openSettingsSession: () => invoke<string>("open_settings_session")`)
- Modify: `src/Sources.tsx`, `src/Workspaces.tsx` (remove `PluginsTable`, the "Add source plugin" button and add-session panel — moved here)
- Modify: `src/App.tsx` (screen type `"queue" | "settings"`; nav shows `Queue`, `Settings`; render `<Settings active={screen === "settings"} />` always mounted but `hidden` when inactive, so the terminal isn't torn down on tab switch)
- Modify: `src/App.css` (`.settings` two-column grid: plugins left, Claude right)

**Interfaces:**
- Consumes: `api.openSettingsSession`, `api.listPlugins`, `PluginsTable` from `./Plugins`, `Term` with `{ kind: "agent", agent }`.
- Produces: `export function Settings({ active }: { active: boolean })`.

Behaviour: when `active` becomes true and state is `idle` or `ended`, call `openSettingsSession` once (state `opening` → `live(agent)`, or `error(msg)`). `Term`'s `onExit` → `ended` with "The session ended." It isn't restarted until the next time `active` goes false→true. `error` shows the message and a "Try again" button that calls open again. The left column shows `Source plugins` and `Workspace plugins`, each a `PluginsTable` with the same `enabling` copy used today, refreshed on `sources-changed` and `workspaces-changed`.

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment jsdom`; mock `./lib/api`, `@tauri-apps/api/event` `listen` → noop, and `./Term` → a stub that renders `term:<agent>` and exposes `onExit` through a button labelled `exit`):

```tsx
it("starts_session_once_per_mount", ...)  // render active; StrictMode; openSettingsSession called 1×; shows "term:dk-settings"
it("does_not_start_while_hidden", ...)    // render active=false → not called
it("shows_error_and_retries", ...)        // first call rejects "herdr not found" → text shown; click "Try again" → called 2×, term shown
it("restarts_after_exit_on_next_show", ...) // click exit → "The session ended."; rerender active=false then true → called 2×
it("lists_both_plugin_kinds", ...)        // listPlugins called with "source" and "workspace"; headings "Source plugins", "Workspace plugins"
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/Settings.test.tsx`
Expected: FAIL, cannot resolve `./Settings`.

- [ ] **Step 3: Implement `Settings`, then make the api, Sources, Workspaces, App and CSS edits above**

- [ ] **Step 4: Run the tests, the typecheck and the backend tests**

Run: `npm test && npx tsc --noEmit`
Expected: all pass; no reference to `openAddSource` remains (`rg openAddSource src` empty).

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "Settings tab: plugin tables and the plugin-writing Claude session"
```

---

### Task 3: Sources and workspaces in the queue screen

**Files:**
- Create: `src/Sidebar.tsx`, `src/Sidebar.test.tsx`
- Modify: `src/Sources.tsx` → `export function SourcePage({ name, onGone }: { name: string | null; onGone: () => void })`. `name === null` is the "new source" form; otherwise that source's row actions (pause, sync now, delete) and details. Keep `NewFromPlugin` and `ConfigSummary` use.
- Modify: `src/Workspaces.tsx` → `export function WorkspacePage({ name, onGone }: { name: string | null; onGone: () => void })`. `null` is the "new workspace" form; otherwise that workspace's card (add plugin, retry, remove).
- Modify: `src/App.tsx`: `type Page = { kind: "item" } | { kind: "source" | "workspace"; name: string | null }`, default item. Sidebar `onOpen(page)` sets it. Picking any queue item (including the selected one) sets `{kind:"item"}` and the slug. When `page.kind !== "item"`, the main area renders the page in place of viewer, chat and shell, spanning the grid's `viewer`, `chat` and `shell` areas.
- Modify: `src/Queue.tsx`: render `<Sidebar .../>` below the list (pass through props). Its `onSelect` fires even when the slug is unchanged.
- Modify: `src/App.css` (sidebar sections, status dots, `.page` spanning grid areas)
- Modify: `README.md` ("First run" steps: Settings → review and enable plugins; then `+` under Sources and Workspaces in the queue sidebar; "Layout": `Settings`, `Sidebar`, `SourcePage`, `WorkspacePage`; remove mention of the Add source session and describe the Settings session in one paragraph)

**Interfaces:**
- Consumes: `api.listSources`, `api.listWorkspaces`, `SourceInfo`, `Workspace`.
- Produces: `export function Sidebar({ current, onOpen }: { current: Page; onOpen: (p: Page) => void })`, with `Page` exported from `src/lib/api.ts`. Status dot class: sources `ok` (no `status.lastError` and `pluginReady`), `err` (otherwise), `paused`; workspaces `ok` (all ready), `busy` (any creating), `err` (any error).

- [ ] **Step 1: Write the failing tests**

```tsx
// Sidebar.test.tsx
it("lists_sources_and_workspaces_with_status", ...)  // dots: gh→ok, broken→err, ws "docket" creating→busy
it("plus_opens_new_pages", ...)                       // click "+" under Sources → onOpen({kind:"source",name:null})
it("clicking_entry_opens_its_page", ...)              // click "docket" → onOpen({kind:"workspace",name:"docket"})
// in Sources page test (add to Sidebar.test.tsx or a new SourcePage.test.tsx):
it("deleted_source_page_shows_gone", ...)             // SourcePage name="gone", listSources → [] → text "This source no longer exists." and a "Back to queue" button calling onGone
it("new_source_disabled_without_enabled_plugin", ...) // listPlugins → none enabled → Create disabled, hint mentions "Settings"
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/Sidebar.test.tsx`
Expected: FAIL, cannot resolve `./Sidebar`.

- [ ] **Step 3: Implement `Sidebar`, `SourcePage`, `WorkspacePage`, then the App, Queue, CSS and README edits**

- [ ] **Step 4: Run everything**

Run: `npm test && npx tsc --noEmit && (cd src-tauri && cargo test --lib)`
Expected: all pass.

- [ ] **Step 5: Check it in the real app**

Run `npm run dev` in the background (don't block on the window). Then check by hand: Settings starts Claude in `.docket-dev/sessions/settings`; switching tabs keeps the terminal; `+` under Sources opens the form; picking an item returns to the viewer and the chat reattaches.

- [ ] **Step 6: Commit**

```bash
git add src README.md
git commit -m "Sources and workspaces move into the queue sidebar"
```
