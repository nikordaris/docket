---
name: on-pr-requested
description: Docket runs this when the user presses Open PR on an item's Build step. Don't run it on your own.
---

The user pressed Open PR: the build is ready for review. Read the event's JSON file ($ARGUMENTS): `data.item` is the item (title, url, tags), `data.closes` is the line that links a pull request to it (for example `Closes acme/api#12`; empty when the source has none), and `data.artifact` is the Artifact.

1. Finish what's in progress, and make sure the Artifact is true to what was built.
2. Commit the work on the item's branch, in its worktree, if anything is uncommitted, and push the branch.
3. Open the pull request with `gh pr create`, into the base the plan's Existing work section names (else the repository's default branch). Title: what it does. Body: a short summary for a reviewer (what changed and why, from the Artifact), then `data.closes` on a line of its own, so Docket files the pull request under this item. If a pull request for this branch is already open, update its body instead.
4. Call the docket `refresh_item` tool, so the item's Review step opens with the new pull request. Say in the chat what you opened, with its link.

If you can't push or open it (no access, a failing check you can't fix), say why in the chat, and give the user the exact commands to run.

The event's details are in the JSON file $ARGUMENTS.
