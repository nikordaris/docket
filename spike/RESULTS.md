# Task 1 spike results (2026-12-10)

Tools: herdr 0.9.5, Claude Code 2.1.332, rustc 1.100.1, portable-pty 0.9.

| Check | Result |
| --- | --- |
| PTY runs `herdr agent attach`, typing and resize | PASS. Arrow keys sent through the PTY moved Claude's dialog selection (seen via `herdr agent read`); a PTY resize changed the pane's `viewport_rows` from 30 to 45. |
| Close and reopen finds the same session | PASS. Killing the attach process leaves the agent alive; a second attach shows the same screen. |
| Session shows in the Claude phone app | NEEDS USER. Requires accepting the folder trust dialog and checking the phone. |
| `UserPromptSubmit` hook via `--settings` reaches Claude, desktop and phone | NEEDS USER. Same trust dialog blocks the first prompt. |
| Starting the Herdr server | PASS. `herdr [--session <name>] server` runs a headless server; it forks into the background and `herdr status server` reports `running`. |

## Findings that shape the app

- The PTY must have a non-zero size before spawning `herdr agent attach`, or it exits with
  "terminal reported a zero-sized grid". `pty.rs` opens at the size xterm.js reports.
- A fresh folder shows Claude's "trust this folder" dialog, so `herdr agent start` returns
  `agent_not_ready` ("blocked during startup"). The agent still exists under its name. `open_item`
  treats `agent_not_ready` as success and the chat panel shows the dialog for the user to answer.
  Trusting `~/.docket` once should cover items and worktrees beneath it.
- `herdr agent attach` input works without `--takeover`.
- Agent names must match `[a-z][a-z0-9_-]{0,31}`; `dk-<12 hex>` fits.
- The app uses Herdr's default session so items also show in the Herdr TUI.
