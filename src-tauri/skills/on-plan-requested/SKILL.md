---
name: on-plan-requested
description: Docket runs this when the user presses Build plan on an item. Don't run it on your own.
---

The user pressed Build plan. Read the item's document (the issue or PR as the source has it), study the code it touches, research what you need, and write the plan: what to build and the decisions behind it, as conclusions. Start it with the Existing work section, looking where your session context says. Name the relevant files and include the doc snippets and links the build depends on; the build session won't have your context. Change no code.

The event's details are in the JSON file $ARGUMENTS.
