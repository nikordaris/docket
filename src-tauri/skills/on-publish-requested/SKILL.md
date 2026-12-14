---
name: on-publish-requested
description: Docket runs this when the user presses Publish on an item's Build step. Don't run it on your own.
---

The user pressed Publish: the build is ready for review. Read the event's JSON file ($ARGUMENTS):

- `data.item`: the item (id, title, url, tags).
- `data.closes`: the line that files a pull request under this item (for example `Closes acme/api#12`); empty when the source has none.
- `data.worktrees`: the item's worktrees. `data.artifact`: the Artifact.
- `data.prs`: the pull requests Docket already knows for this item (may be out of date).

Edit this skill to publish the way this docket's workspaces want (branch names, draft or not, reviewers, labels, a different host).

1. Finish what's in progress, and make sure the Artifact is true to what was built.
2. Commit the work on the item's branch in its worktree if anything is uncommitted, and push the branch: `cd` to the worktree in one Bash command, then run `git push -u origin <branch>` as a command of its own, with nothing chained to it and no options before `push`. Only that runs outside the sandbox, with the user's git credentials, after they approve it. If it fails, don't try another way (HTTPS, `-c credential.helper`, tokens): explain and give the user the command.
3. **Check for a pull request that's already open** for this branch (`gh pr list --head <branch> --state open`), and in `data.prs`.
   - One is open: don't open another. Update its body if it no longer describes the work, and make sure it contains `data.closes`.
   - None: open one with `gh pr create`, into the base the plan's Existing work section names (else the repository's default branch). Title: what it does. Body: a short summary for a reviewer (what changed and why, from the Artifact), then `data.closes` on a line of its own.
4. Call the docket `refresh_item` tool, so the item's Review step opens with the pull request. Say in the chat what you published, with its link.

If you can't push or publish (no access, a failing check you can't fix), say why in the chat, and give the user the exact commands to run.

The event's details are in the JSON file $ARGUMENTS.
