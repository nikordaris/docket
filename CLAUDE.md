# Docket

## Issues and board

Issue workflow stage lives in the **Status** field of the
[Docket project board](https://github.com/users/nikordaris/projects/5) (GitHub Projects v2,
named by `PROJECT_*` in `scripts/repo-config.sh`). Review and QA happen on the PR before merge,
so merging means done.

| Status | Set by |
| --- | --- |
| **Backlog** | Automatically when an issue is created (the board auto-adds issues), or the user |
| **Agent Ready** | The user, when an issue is ready to hand to an agent |
| **In Progress** | An agent, when it starts or resumes work on the issue, or picks up review feedback or an answer |
| **Needs Review** | An agent, when the user has something to do: its PR is done, its fixes are pushed, or it's waiting on an answer. The issue's latest comment says which. |
| **In Review** | The user, while reviewing. Feedback goes in PR comments. |
| **Done** | Automatically, when merging the PR closes the issue |

**Agents move cards with signal labels**, in local and cloud sessions alike. Cloud sessions
can't reach the board: the proxy only allows `repos/<owner>/<repo>/…` paths. Labels are
repository data, so they work everywhere. To move a card, add `status/<name>` to the issue, where
`<name>` is the Status in lowercase with hyphens (`status/in-progress`, `status/needs-review`).
The `Board status` workflow (`.github/workflows/board-status.yml`) sets the Status, then removes
the label a few seconds later. A `status/*` label therefore never shows an issue's current
status; only the board does. Add the label with the built-in GitHub tools, or:

```bash
gh api repos/nikordaris/docket/issues/<N>/labels -f 'labels[]=status/in-progress'
```

From a local session (needs `gh` auth with the `project` scope) you can also set it directly or
read the board:

```bash
bash scripts/board-status.sh <N> needs-review
gh project item-list 5 --owner nikordaris --format json
```

Anything the user needs to act on goes in an issue or PR comment, never only in chat.
