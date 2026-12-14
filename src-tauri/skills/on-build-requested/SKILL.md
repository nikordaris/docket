---
name: on-build-requested
description: Docket runs this when the user presses Implement on an item. Don't run it on your own.
---

The user pressed Implement. The plan is locked; build it, picking up where its Existing work section says. Keep the Artifact as an account of what was built and why, with a "Changed from the plan" section, updating it as you make decisions. Decide by default and record why there; ask only about real product or design preferences, as a question thread on the Artifact, and keep building what doesn't depend on the answer.

When it's built, commit it and say so in the chat. Don't open the pull request yourself: the user presses Open PR in Docket when they're ready, which asks you to open it (with the line that files it under this item).

The event's details are in the JSON file $ARGUMENTS.
