#!/usr/bin/env python3
"""Claude Code PreToolUse hook: keep the locked plan locked.

Usage: doc_guard.py <Docket's item folder> <plan|build>, with the hook's JSON input on stdin.

Once the user presses Implement, flow.json's stage is "build" and plan.md is read-only to every
session. The settings can't say that for a planning session that was started before the lock, so this
reads the stage on every edit. (The build session is denied plan.md in its settings, and the planning
session artifact.md.)
"""
import json
import os
import sys


def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def main():
    item = sys.argv[1]
    try:
        event = json.load(sys.stdin)
    except ValueError:
        return
    path = (event.get("tool_input") or {}).get("file_path") or (event.get("tool_input") or {}).get("notebook_path")
    if not path:
        return
    data = load(os.path.join(item, "context.json")).get("dataDir") or item
    plan = os.path.realpath(os.path.join(data, "plan.md"))
    if os.path.realpath(os.path.join(event.get("cwd") or data, path)) != plan:
        return
    if load(os.path.join(item, "flow.json")).get("stage") == "build":
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": "The plan is locked: the user pressed Implement. Suggest changes in chat instead.",
            }
        }))


if __name__ == "__main__":
    main()
