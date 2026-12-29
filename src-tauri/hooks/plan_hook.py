#!/usr/bin/env python3
"""Claude Code hook on ExitPlanMode (PreToolUse and PermissionRequest): you approve the plan in Docket.

Usage: plan_hook.py <Docket's item folder>

Until you approve (flow.json in the item folder has no `mode`):
- PreToolUse writes the call's `tool_input.plan` to .presented-plan.md in the item's data folder
  (context.json's dataDir), from where Docket records it as plan.md, a version by Claude, and shows
  it as the Plan doc. Then it declines the call, so Claude's own approval dialog doesn't wait in the
  terminal: you comment on the plan and approve it in Docket.

Once you approve, Docket sets `mode` and tells the session to call ExitPlanMode again:
- PreToolUse lets the call through to Claude's approval step.
- PermissionRequest answers that step for you: it allows the call and switches this same session
  to the mode you chose (`setMode`). Claude Code needs `updatedInput` to approve ExitPlanMode, so
  it's the call's own input.
"""
import json
import os
import sys


def approved_mode(item):
    try:
        with open(os.path.join(item, "flow.json")) as f:
            return json.load(f).get("mode")
    except (OSError, ValueError):
        return None


def data_dir(item):
    try:
        with open(os.path.join(item, "context.json")) as f:
            return json.load(f).get("dataDir") or item
    except (OSError, ValueError):
        return item


def present(item, plan):
    """Hand the plan to Docket and decline the call: the reason Claude reads."""
    if not plan:
        return "ExitPlanMode needs the whole plan in `plan`. Present it again with the plan in Markdown."
    data = data_dir(item)
    presented = os.path.join(data, ".presented-plan.md")
    tmp = presented + ".tmp"
    with open(tmp, "w") as f:
        f.write(plan + "\n")
    os.replace(tmp, presented)
    return (
        "Docket has your plan: it's the item's Plan doc (" + os.path.join(data, "plan.md") + "), where the user reads "
        "it, comments on it and approves it. Don't call ExitPlanMode again and don't start building: stop here and "
        "wait. Their comments, or their approval with the permission mode they chose, come to you as a message."
    )


def main():
    item = sys.argv[1]
    try:
        event = json.load(sys.stdin)
    except ValueError:
        event = {}
    tool_input = event.get("tool_input") or {}
    mode = approved_mode(item)
    if event.get("hook_event_name") == "PermissionRequest":
        if mode:
            print(json.dumps({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {
                "behavior": "allow",
                "updatedInput": tool_input,
                "updatedPermissions": [{"type": "setMode", "mode": mode, "destination": "session"}],
            }}}))
        return
    if mode:
        return  # Approved: on to Claude's approval step, which PermissionRequest answers.
    reason = present(item, (tool_input.get("plan") or "").strip())
    print(json.dumps({
        "hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}
    }))


if __name__ == "__main__":
    main()
