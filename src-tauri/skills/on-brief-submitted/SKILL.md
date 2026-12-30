---
name: on-brief-submitted
description: Docket sends this when the user submits an item's brief. Don't run it on your own.
---

The user submitted the brief for this item (`data.brief`): their intent and context.

- **No `data.diff`**: this starts the work. Read the brief and the item, research what you need, and plan the work. When the plan is ready, present it with ExitPlanMode: Docket shows it to the user as the item's Plan doc, where they comment on it and approve it.
- **With `data.diff`**: the user changed the brief and submitted it again; the diff is the change. Take it into the plan and the work, and say in this chat what it changes.

A workspace's own `on-brief-submitted` skill replaces this one, to change how its items start (what to research first, what the plan must cover).

$ARGUMENTS
