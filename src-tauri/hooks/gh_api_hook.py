#!/usr/bin/env python3
"""PreToolUse hook on Bash: a `gh api` call that writes asks first.

An agent may allow `Bash(gh api:*)` so reading issues, PRs and checks needs no dialog. `gh api`
can write too, so this hook asks for any call that would: a method other than GET (`-X`,
`--method`), fields or `--input` without `-X GET` (gh then sends POST), or a GraphQL mutation.
Reads get no decision, so the session's rules apply. A command it can't parse asks.

Docket installs it in every item session (see `hooks.rs`); the agent can't turn it off.
"""
import json
import shlex
import sys

FIELDS = ("-f", "-F", "--field", "--raw-field", "--input")
OPERATORS = {"|", "||", "&", "&&", ";", "(", ")", "\n"}


def ask(reason):
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "ask",
            "permissionDecisionReason": reason,
        }
    }))


def writes(args):
    """Whether `gh api <args>` writes."""
    method = None
    fields = False
    endpoint = None
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("-X", "--method"):
            method = args[i + 1].upper() if i + 1 < len(args) else ""
            i += 1
        elif a.startswith("--method="):
            method = a.split("=", 1)[1].upper()
        elif a.startswith("-X") and len(a) > 2:
            method = a[2:].upper()
        elif a in FIELDS or any(a.startswith(f + "=") for f in FIELDS if f.startswith("--")) or (
            a[:2] in ("-f", "-F") and len(a) > 2
        ):
            fields = True
        elif endpoint is None and not a.startswith("-"):
            endpoint = a
        i += 1
    if endpoint == "graphql":
        return any("mutation" in a for a in args)
    if method is None:
        method = "POST" if fields else "GET"
    return method != "GET"


def calls(tokens):
    """The arguments of each `gh api` in `tokens`."""
    for i, t in enumerate(tokens):
        if (t == "gh" or t.endswith("/gh") or t.endswith("(gh")) and i + 1 < len(tokens) and tokens[i + 1] == "api":
            args = []
            for a in tokens[i + 2:]:
                if a in OPERATORS:
                    break
                args.append(a.rstrip(")"))
            yield args


def main():
    try:
        event = json.load(sys.stdin)
    except ValueError:
        return
    if event.get("tool_name") != "Bash":
        return
    cmd = (event.get("tool_input") or {}).get("command") or ""
    if "gh" not in cmd or "api" not in cmd:
        return
    try:
        lex = shlex.shlex(cmd, posix=True, punctuation_chars=True)
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError:
        ask("Docket couldn't read this command, which may call `gh api`.")
        return
    for args in calls(tokens):
        if writes(args):
            ask("This `gh api` call writes to GitHub.")
            return


if __name__ == "__main__":
    main()
