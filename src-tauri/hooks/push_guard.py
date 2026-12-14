#!/usr/bin/env python3
"""Claude Code PreToolUse hook (Bash): push only with a plain `git push`.

Usage: push_guard.py <Docket's item folder> <plan|build|review>, with the hook's JSON input on stdin.

The build session's sandbox lets `git push` out (`excludedCommands`), so it can use the user's SSH
keys and credential helpers, and asks the user first. Claude Code matches that against the whole
command: a push chained after `cd … &&`, piped, or with options before `push` (`git -c … push`) stays
in the sandbox and fails, and Claude then tries other ways. This turns those back with what to do.
"""
import json
import re
import sys

PUSH = re.compile(r"\bgit\b[^;&|\n]*\bpush\b")
PLAIN = re.compile(r"^git\s+push(\s|$)")
SHELL = re.compile(r"&&|\|\||[;|\n`]|\$\(")


def main():
    try:
        event = json.load(sys.stdin)
    except ValueError:
        return
    cmd = ((event.get("tool_input") or {}).get("command") or "").strip()
    if not PUSH.search(cmd) or (PLAIN.match(cmd) and not SHELL.search(cmd)):
        return
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": (
                "Run `git push …` as a Bash command of its own: nothing chained before or after it, no options "
                "between `git` and `push`, and `cd` to the worktree in an earlier command. Only a plain `git push` "
                "runs with the user's git credentials, after they approve it. Don't push another way."
            ),
        }
    }))


if __name__ == "__main__":
    main()
