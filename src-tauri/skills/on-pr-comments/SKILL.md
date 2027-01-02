---
name: on-pr-comments
description: Docket sends this when someone comments on one of the item's pull requests. Don't run it on your own.
---

New review comments on this item's pull requests (`data.comments`): feedback on the code, from reviewers or from the user. Each one names its pull request, and an inline one the file (`path`), `line` and diff it's on.

A workspace's own `on-pr-comments` skill replaces this one, to change how its items handle code review.

For each comment:

1. Read it against the code. If you agree, change the code on the pull request's branch (check it out in the item's worktree first if it isn't), commit, and push the branch: this pull request is already published, so pushing a fix to it is expected. If a fix belongs in a lower branch of a stack, fix it there and restack the way the repository does (such as `gh stack`).
2. **Answer it on GitHub with the docket `reply_pr_comment` tool**, never with `gh` directly: Docket labels the reply as yours. Pass the pull request's `url`, and for an inline comment its `id` as `in_reply_to` so the answer goes in its thread. Say what you changed (with the commit), or why you didn't. Answer a review's summary or a conversation comment without `in_reply_to`.
3. If a comment changes what the item does (not just how the code does it), say so in the item doc too.

Don't merge, approve or close a pull request, and don't resolve review threads: those stay with the user. If a comment only asks something you can't decide, answer with the question for the user.

Then say in this chat what you changed and answered, with links.

$ARGUMENTS
