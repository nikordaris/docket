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
npm run tauri dev        # app with hot reload
npm test                 # vitest + GitHub source tests
(cd src-tauri && cargo test --lib)
(cd src-tauri && cargo test --lib -- --ignored)   # live: starts a throwaway Herdr server, syncs your real PRs read-only
npm run tauri build      # src-tauri/target/release/bundle/macos/Docket.app
```

Set `DOCKET_HOME=/some/dir` to use a store other than `~/.docket`.

## Layout

- `src-tauri/src/` — `store` (files under `~/.docket`), `source` + `sync` (source API v1), `worktree`,
  `hooks` (Claude settings and hook scripts), `session` (Herdr), `pty`, `shellenv` (login-shell PATH), `app` (Tauri commands).
- `src/` — `Queue`, `Viewer`, `Term` (xterm.js, used for chat and shell), `Sources`, `Settings`.
- `sources/` — the bundled GitHub PR source and the source contract (`README.md`); copied to `~/.docket/sources/` on start.

## First run

1. Sources → Review & enable GitHub PRs. Your open PRs appear within a minute.
2. Settings → map `owner/name` to your local clone, so PR items get a worktree.
3. Pick an item → Start Claude session. The first time, Claude asks whether to trust the folder; answer it in the chat panel.
