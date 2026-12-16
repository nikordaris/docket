---
name: open-pr
description: Open or update the GitHub PR for a pushed Docket issue branch, using its local handoff from /work-issue. It touches PRs only: no code changes, no commits, no issue status changes.
argument-hint: <issue-number>
disable-model-invocation: true
---

# Open PR for #$ARGUMENTS

This skill has **GitHub PR permissions only**. Don't edit code, commit, or change the issue's
status. `/work-issue` did the work, and `/issue-status` moves the issue.

1. **Find the work.**
   - Find the branch or branches: `git branch -a --list '*issue-N-*'`.
   - Read the handoff at `$(git rev-parse --git-common-dir)/docket-handoff/<branch>.md`.
   - If the handoff has an open **Question**, stop. The issue needs an answer before a PR.
   - Check that every branch is pushed and matches `origin`. If one isn't, stop and say so.
2. **Write the body** from the handoff:
   - what changed for the user;
   - each acceptance criterion with its status and evidence;
   - decisions and rejected alternatives;
   - what's left.

   For screenshots, use the `pr-screenshots` skill's preview comment once CI has run.

   End with `Closes #N`. In a stack, only the top PR says `Closes #N`; the ones below say
   `Part of #N`.
3. **Open or update.**
   - One branch: if a PR exists (`gh pr list --head <branch>`), run `gh pr edit` with the new
     body. Otherwise run `gh pr create --base main --title "<imperative summary>" --body-file <file>`.
   - A stack: run `gh stack init <bottom> … <top>` if it isn't one yet, then
     `gh stack submit --auto`, then set each PR's body with `gh pr edit`.

Report the PR URL or URLs. Leave moving the issue to **In review** to `/issue-status`.
