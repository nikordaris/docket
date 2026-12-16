# AGENTS.md

Docket is a macOS desktop app (Tauri: Rust in `src-tauri/`, React in `src/`). It's a personal list
of work items where AI does the work behind each item and the human spends attention on decisions
and verification. Agents run in [Herdr](https://herdr.dev). [`docs/design.md`](docs/design.md) is
where the product is heading; the code is partway there. [`README.md`](README.md) has the dev
setup and the code layout.

## Commands

| What | Command |
| --- | --- |
| Run the app | `npm run dev`: isolated data in `.docket-dev/`, Herdr session `docket-dev`. Never `npm run tauri dev`, which uses the real `~/.docket`. |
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
- **Design terms:** use the design's words: item, docket, docket orchestrator, item coordinator,
  worker, worker task, criterion, evidence. Read the matching section of `docs/design.md`
  before changing how they work. If code and the design disagree, ask; don't quietly pick one.
- **Items are the user's tasks.** An item's status is the user's call. Never change it from
  source events such as a PR merging or an issue closing. One item can have many PRs, often a
  stack.
- **Tests:** new logic gets tests next to it: Vitest for `src/`, `#[cfg(test)]` modules for
  `src-tauri/src/`. UI changes get a story on the fake backend (`src/mocks/`). A new `api`
  command needs a handler in `src/mocks/backend.ts`, or `tsc` fails.
- **Dependencies:** after adding or upgrading one, run `npm run notices` and commit
  `THIRD_PARTY_NOTICES.md`.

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
- **PR body:** say what changed for the user and how you checked it. The PR that finishes an
  issue says `Closes #N`; earlier PRs in a stack say `Part of #N`.
- **Stacked PRs:** use `gh stack` (`init`, `add`, `submit`, `sync`). Don't rebase onto another
  branch and edit the base by hand.
- **Tell the user in GitHub:** anything they need to act on goes in an issue or PR comment, never
  only in chat.

## Skills

Skills in [`.claude/skills/`](.claude/skills/). Each one keeps to one kind of permission, so the
Docket app can run each step as its own worker:

| Skill | Permissions | Does |
| --- | --- | --- |
| `/new-issue <idea>` | GitHub issues | Files a feature as a product brief: intent, outcome, acceptance criteria. |
| `/new-bug <what went wrong>` | GitHub issues | Files a bug with reproduction steps and a **Fixed when** list. |
| `/issue-status <N> <status> [comment]` | GitHub issues | Sets an issue's status, and comments for the user. |
| `/work-issue <N> <brief>` | git only | Builds the brief on a branch, verifies, pushes, and writes a local handoff. |
| `/open-pr <N>` | GitHub PRs | Opens or updates the PR from the handoff. |
| `/verify` | local | Runs the CI checks. |
| `pr-screenshots` | git, GitHub PRs | Shows what a PR looks like. |

Working an issue by hand:
1. `/issue-status N "In progress"`
2. `/work-issue N <brief>`
3. `/open-pr N`
4. `/issue-status N "In review" "<what to do>"`
