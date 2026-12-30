---
name: on-plan-approved
description: Docket sends this when the user approves an item's plan. Don't run it on your own.
---

The user approved the plan (`data.plan`) in Docket. `data.edits` says how edits go from now on: `auto-accepted` or `manually approved`.

- **`data.sameSession` is true**: you're still in plan mode. Read the plan again: it may include the user's edits. Then call ExitPlanMode with it; this time it goes through without asking and leaves plan mode. Keep this step when you edit this skill: it's how the session leaves plan mode.
- **Otherwise**: this is a new session, already out of plan mode. The plan is all you start from: read it first.

Then build it, and keep the item doc (`data.doc`) as the record of what was built and why, including what changed from the plan. When the build is done, stop: the user reviews the item doc.

A workspace's own `on-plan-approved` skill replaces this one, to change how its items are built (tests first, commit style, what to check before stopping).

$ARGUMENTS
