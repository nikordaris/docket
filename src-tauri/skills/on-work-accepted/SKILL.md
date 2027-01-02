---
name: on-work-accepted
description: Docket sends this when the user accepts the work on an item's review. Don't run it on your own.
---

The user accepted the work as the item doc (`data.doc`) describes it: publish it for review. The user asked for this, so pushing and opening a pull request are expected here.

A workspace's own `on-work-accepted` skill replaces this one, to publish the way its repo wants (branch names, draft or not, reviewers, labels, a stack, a different host).

For each git worktree you changed (`item.dirs`):

1. **Follow the repository's own way of publishing first.** If its instructions (AGENTS.md, CLAUDE.md, CONTRIBUTING.md) say how to open pull requests, such as `gh stack`, do it that way, and skip the steps below that it covers.
2. Commit what's uncommitted on the item's branch, with a message that says what changed and why.
3. Push the branch: `git push -u origin <branch>`. GitHub remotes go over HTTPS with `gh`'s login in this session, SSH ones included. If it fails, don't work around it (the GitHub API, tokens, other remotes): say why, and give the user the command.
4. **Check for a pull request that's already open** for the branch (`gh pr list --head <branch> --state open`, and `data.prs`).
   - One is open: don't open another. Update its title and body if they no longer describe the work (`gh pr edit`), and make sure the body has `data.closes`.
   - None: open one with `gh pr create`, into the base the plan's Existing work section names (else the repository's default branch). Title: what it does.
5. **The body says which of the item's acceptance criteria this pull request satisfies**, from the plan and the item doc: each criterion it meets, with a line on how that was checked (the evidence). In a stack, each pull request lists only its own. Then a short summary for a reviewer (what changed and why), then `data.closes` on a line of its own when it isn't empty. An open pull request whose body doesn't say this yet gets it with `gh pr edit`.

Then **report every pull request the item has with the docket `report_prs` tool** (each one's URL and title, the whole stack), so Docket links them on the item and gets their review comments to you. Say in this chat what you published, with each pull request's link. Leave the item doc as it is: the user accepted it as it stands.

Publishing never merges: leave merging to the user.

If there's nothing to publish (no git worktree, or nothing changed), say so in the chat and stop.

$ARGUMENTS
