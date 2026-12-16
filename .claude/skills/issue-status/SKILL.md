---
name: issue-status
description: Set a Docket GitHub issue's status (Backlog, Todo, In progress, In review, Done), optionally with a comment for the user. It touches issues only: no code, no git, no PRs.
argument-hint: <issue-number> <status> [comment]
disable-model-invocation: true
---

# Issue status: $ARGUMENTS

This skill has **GitHub issue permissions only**. Don't touch code, git or PRs.

Arguments: the issue number `N`, then the status, which is one of `Backlog`, `Todo`,
`In progress`, `In review` or `Done`. Matching is case-insensitive. Anything after the status is
an optional comment.

1. Set the status:
   `gh api -X PATCH repos/nikordaris/docket/issues/N -f status="<Status>"`, using the exact
   name.
2. If there's a comment, post it: `gh issue comment N --body "<comment>"`. For **In review**,
   the comment should tell the user what to do: review the PR (with its link), or answer a
   question.
3. Read the status back (`gh api repos/nikordaris/docket/issues/N --jq .status.name`) and
   report it.

Moving an issue to **Todo** is the user's call. Do it only when the user asked.
