# AGENTS.md

Docket is a macOS desktop app (Tauri: Rust in `src-tauri/`, React in `src/`). It's a personal list
of work items where AI does the work behind each item and the human spends attention on decisions
and verification. Agents run in [Herdr](https://herdr.dev). [`docs/design.md`](docs/design.md) is
where the product is heading; the code is partway there.
[`docs/lifecycle.md`](docs/lifecycle.md) is what users can customize. [`README.md`](README.md) has the dev
setup and the code layout.

## Commands

| What | Command |
| --- | --- |
| Run the app | `npm run dev`: isolated data in `.docket-dev/`, a Herdr session per checkout. `npm run dev:stop` ends the Claude sessions it leaves running. Never `npm run tauri dev`, which uses the real `~/.docket`. |
| Typecheck | `npx tsc --noEmit` |
| JS and plugin tests | `npm test` |
| Rust tests | `(cd src-tauri && cargo test --lib)` |
| Storybook | `npm run build-storybook`. Screenshots: the `pr-screenshots` skill. |

Rust needs Homebrew's rustup on `PATH`: `export PATH="/opt/homebrew/opt/rustup/bin:$PATH"`.
`npm run dev` sets it itself. Start the app in the background and don't wait in a loop for its
window. Check the log once, or ask the user.

## Rules

- **Scope:** the **MVP** milestone is a working product on macOS. Linux, release builds and
  distribution are **v1**. Don't build ahead of the issue you're on.
- **Design terms:** use the design's words: item, docket, orchestrator (the app-wide chat),
  item session (one Claude Code session per item: it plans in plan mode, then builds), agent, criterion, evidence. Read the matching
  section of `docs/design.md` before changing how they work. If code and the design disagree, ask; don't quietly pick one.
- **Items are the user's tasks.** An item's status is the user's call. Never change it from
  source events such as a PR merging or an issue closing. One item can have many PRs, often a
  stack.
- **Tests:** new logic gets tests next to it: Vitest for `src/`, `#[cfg(test)]` modules for
  `src-tauri/src/`. UI changes get a story on the fake backend (`src/mocks/`). A new `api`
  command needs a handler in `src/mocks/backend.ts`, or `tsc` fails.
- **Dependencies:** after adding or upgrading one, run `npm run notices` and commit
  `THIRD_PARTY_NOTICES.md`.

## Docs live next to the code

Code is documented where it lives, so the docs change when the code does. **Read the nearest doc
before changing code, and update it in the same commit when you change what it describes.**

- **Where:**
  - A folder that is one unit (a plugin contract, `src/mocks/`) has a `README.md`.
  - A Rust file is documented in its `//!` module comment. A TypeScript module is documented in
    a comment at the top of the file.
  - One doc serves people and agents, so there are no per-folder `AGENTS.md` files.
- **What a doc holds:** what the code can't tell you at a glance.
  - **Purpose:** what this owns, and what it deliberately doesn't.
  - **Contracts:** anything outside it relies on, such as file formats, the plugin API, MCP
    tools, the `~/.docket` layout and events.
  - **How it connects:** who calls it, what it calls, and the data flow, in a few lines.
  - **Rules that must hold, and gotchas:** "don't do X, because Y".
  - **Decisions:** approaches tried and dropped, each with a one-line reason.
  - **How to test it**, when that isn't obvious.
- **What a doc doesn't hold:**
  - a restatement of the code;
  - change history or issue numbers (that's git and GitHub);
  - plans, status or TODOs (that's issues);
  - where the product is heading (that's `docs/design.md`).

  Colocated docs describe what's true now, in the present tense.
- **Required for contracts.** Anything another component or the user depends on must be
  documented. Internal helpers don't need a doc.
- **Short.** Link to other docs and code instead of copying them. A doc that keeps growing
  usually means the code wants splitting.
- The root `README.md` covers setup, commands and a map that links to these docs. It doesn't
  describe modules itself.

## Issues and board

An issue's workflow stage is its **issue status**: the `status` on the issue itself. The
[Docket project board](https://github.com/users/nikordaris/projects/5) has a **Status** field
with the same option names, and its "Sync with issue status" workflow keeps the two in step both
ways. Set and read the issue status; never edit the board directly. The board order is the work
order, and the milestones (**MVP**, **v1**) are the scope. There are no tracking or epic issues.

| Status | Set by |
| --- | --- |
| **Backlog** | The default for new issues (the board auto-adds them), or the user |
| **Todo** | The user, when an issue is ready to hand to an agent |
| **In progress** | An agent, when it starts or resumes work: picking up the issue, review feedback, or an answer. GitHub also sets it when a draft PR is linked. |
| **In review** | An agent, when the user has something to do: its PR is done, its fixes are pushed, or it's waiting on an answer. The issue's latest comment says which. GitHub also sets it when a linked PR is ready for review. |
| **Done** | Automatically, when merging the PR closes the issue |

Issues can also be `Not planned` or `Duplicate`. Both close the issue. These two aren't board
columns.

The status lives at the `repos/<owner>/<repo>/…` path, so it works in cloud sessions too. Cloud
sessions can't reach the board itself.

```bash
# Read
gh api repos/nikordaris/docket/issues/<N> --jq .status.name
# Set (use the exact name: "Backlog", "Todo", "In progress", "In review", "Done")
gh api -X PATCH repos/nikordaris/docket/issues/<N> -f status="In progress"
```

Dependencies between issues go in each issue as a `Blocked by #N` line. Open questions go in the
issue they belong to.

## Branches, commits, PRs

- Branch from `origin/main` as `issue-<N>-<slug>`.
- **Commits:** sign off each commit with `git commit -s` (see [`CONTRIBUTING.md`](CONTRIBUTING.md)).
  The summary is imperative, and the body explains why.
- **PRs go through `gh stack`**, even a single branch (`init`, `add`, `rebase`, `sync`,
  `submit`). Don't rebase onto another branch and edit the base by hand. A stack can span
  issues: work on an issue that's `Blocked by` an unmerged one stacks on top of it.
- **PR body:** each branch is one commit when first submitted, and that commit's message is the
  PR's title and body. Run `gh stack sync` before the first `submit`, or a stale local `main`
  makes submit drop the commit message. Say what changed for the user and how you checked it. The PR that
  finishes an issue says `Closes #N`; earlier PRs in a stack say `Part of #N`.
- **Drafts:** `gh stack submit --auto` opens PRs as drafts. They're marked ready after review.
- **Tell the user in GitHub:** anything they need to act on goes in an issue or PR comment, never
  only in chat.

## Skills

Skills in [`.claude/skills/`](.claude/skills/) say how each step is done in this repo. Each one
keeps to one kind of permission:

| Skill | Permissions | Does |
| --- | --- | --- |
| `/new-issue <idea>` | GitHub issues | Files a feature as a product brief: intent, outcome, acceptance criteria. |
| `/new-bug <what went wrong>` | GitHub issues | Files a bug with reproduction steps and a **Fixed when** list. |
| `/issue-status <N> <status> [comment]` | GitHub issues | Sets an issue's status, and comments for the user. |
| `/work-issue <N> [brief]` | git, `gh stack` | Builds the brief (without one, the issue description, if GitHub is readable), verifies, and submits it as a stack of draft PRs whose descriptions are the commit messages. |
| `/verify` | local | Runs the CI checks. |
| `pr-screenshots` | git, GitHub PRs | Shows what a PR looks like. |

Working an issue:
1. `/issue-status N "In progress"`
2. `/work-issue N [brief]`
3. `/issue-status N "In review" "<what to do>"`
