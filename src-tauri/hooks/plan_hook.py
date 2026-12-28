#!/usr/bin/env python3
"""Claude Code PreToolUse hook on ExitPlanMode: the plan becomes the item's Plan doc.

Usage: plan_hook.py <Docket's item folder>

Reads the hook event on stdin and writes its `tool_input.plan` to .presented-plan.md in the item's
data folder (context.json's dataDir), from where Docket records it as plan.md, a version by Claude,
and shows it as the Plan doc. Then it declines the call, so Claude's own approval dialog doesn't wait in the terminal:
the user comments on the plan and approves it in Docket, with Claude's own choices, and the session
hears back as a message (see `flow.rs`).
"""
import json
import os
import sys


def main():
    item = sys.argv[1]
    try:
        event = json.load(sys.stdin)
    except ValueError:
        event = {}
    plan = ((event.get("tool_input") or {}).get("plan") or "").strip()
    try:
        with open(os.path.join(item, "context.json")) as f:
            data = json.load(f).get("dataDir") or item
    except (OSError, ValueError):
        data = item
    if plan:
        path = os.path.join(data, "plan.md")
        presented = os.path.join(data, ".presented-plan.md")
        tmp = presented + ".tmp"
        with open(tmp, "w") as f:
            f.write(plan + "\n")
        os.replace(tmp, presented)
        reason = (
            "Docket has your plan: it's the item's Plan doc (" + path + "), where the user reads it, comments on it "
            "and approves it. Don't call ExitPlanMode again and don't start building: stop here and wait. Their "
            "comments, or their approval with the permission mode they chose, come to you as a message."
        )
    else:
        reason = "ExitPlanMode needs the whole plan in `plan`. Present it again with the plan in Markdown."
    print(json.dumps({
        "hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}
    }))


if __name__ == "__main__":
    main()
