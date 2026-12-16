# Docket

## Issues and board

An issue's workflow stage is its **issue status**: the `status` on the issue itself. The
[Docket project board](https://github.com/users/nikordaris/projects/5) has a **Status** field
with the same option names, and its "Sync with issue status" workflow keeps the two in step both
ways. Set and read the issue status; never edit the board directly. Review and QA happen on the
PR before merge, so merging means done.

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

Anything the user needs to act on goes in an issue or PR comment, never only in chat.
