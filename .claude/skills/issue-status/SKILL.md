---
name: issue-status
description: Set a Docket GitHub issue's status (one of the statuses in AGENTS.md "Issues and board"), optionally with a comment for the user. It touches issues only: no code, no git, no PRs.
argument-hint: <issue-number> <status> [comment]
disable-model-invocation: true
---

# Issue status: $ARGUMENTS

This skill has **GitHub issue permissions only**. Don't touch code, git or PRs.

Arguments: the issue number `N`, then the status, then an optional comment. The statuses, and who
may set each one, are in the table under "Issues and board" in `AGENTS.md`. Read it first. Match
the status against its names case-insensitively, and stop if it matches none.

1. Check the table says this status is yours to set now. If it's the user's call and the user
   didn't ask for it, stop and say so.
2. Set the status:
   `gh api -X PATCH repos/nikordaris/docket/issues/N -f status="<Status>"`, using the exact
   name from the table.
3. If there's a comment, post it: `gh issue comment N --body "<comment>"`. When the status
   means the user has something to do, the comment tells them what: review the PR (with its
   link), or answer a question.
4. Read the status back (`gh api repos/nikordaris/docket/issues/N --jq .status.name`) and
   report it.
