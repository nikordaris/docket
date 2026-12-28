#!/usr/bin/env python3
"""PreToolUse hook on Bash: allow a command whose commands can be seen; a `gh api` write asks.

Allow: Claude asks before any shell command with a variable or a loop it can't check, even in
the sandbox with `autoAllowBashIfSandboxed`, so an agent stops at its first `R=o/r; gh api
repos/$R`. A hook's `allow` skips that dialog, while the session's deny and ask rules still apply
over it. So this allows a command when every command name, and the subcommands of `gh` and `git`,
are plain text: a variable there (`gh pr $X`), or a command that runs others (`eval`, `sh -c`,
`xargs`), could hide what a rule is meant to catch, and gets no decision, which leaves Claude's
own check.

Ask: an agent may allow `Bash(gh api:*)` so reading issues, PRs and checks needs no dialog.
`gh api` can write too, so this asks for any call that would: a method other than GET (`-X`,
`--method`), fields or `--input` without `-X GET` (gh then sends POST), or a GraphQL mutation.
A command it can't parse, or whose commands it can't all see, that may call `gh api` asks too.
Here-document bodies are data (`cat > notes.md <<'EOF'`), so they're left out of the parse.

Docket installs it in every item and worker task session (see `hooks.rs`); the agent can't turn
it off.
"""
import json
import re
import shlex
import sys

FIELDS = ("-f", "-F", "--field", "--raw-field", "--input")
PUNCTUATION = "();<>|&\n"
KEYWORDS = {"if", "then", "elif", "else", "fi", "while", "until", "do", "done", "!", "{", "}", "time"}
# Commands that run other commands, so what they run can't be seen.
RUNNERS = {"eval", "exec", "sh", "bash", "zsh", "xargs", "source", ".", "env", "command", "nohup", "sudo"}
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def decide(decision, reason):
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": decision,
            "permissionDecisionReason": reason,
        }
    }))


HEREDOC = re.compile(r"<<(-?)[ \t]*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\2")
GH_API = re.compile(r"\bgh\b[\s\S]*\bapi\b")


def heredocs(cmd):
    """`cmd` without its here-document bodies, which are data and may hold any quote, and whether
    a body could run a command itself (`$(...)` or backticks with an unquoted delimiter)."""
    lines = cmd.split("\n")
    out = []
    expands = False
    i = 0
    while i < len(lines):
        line = lines[i]
        out.append(line)
        i += 1
        for dash, quote, word in HEREDOC.findall(line):
            body = []
            while i < len(lines) and (lines[i].lstrip("\t") if dash else lines[i]) != word:
                body.append(lines[i])
                i += 1
            i += 1
            text = "\n".join(body)
            expands = expands or (not quote and ("$(" in text or "`" in text))
    return "\n".join(out), expands


def tokenize(cmd):
    """Words and operators; a newline is an operator."""
    lex = shlex.shlex(cmd.replace("\\\n", " "), posix=True, punctuation_chars=PUNCTUATION)
    lex.whitespace = " \t\r"
    lex.whitespace_split = True
    return list(lex)


def is_operator(t):
    return t != "" and set(t) <= set(PUNCTUATION)


def is_redirect(t):
    return is_operator(t) and set(t) <= set("<>&") and ("<" in t or ">" in t)


def commands(tokens):
    """Each simple command's words: split at operators, without redirect targets."""
    words = []
    skip = False
    for t in tokens:
        if is_redirect(t):
            skip = True
        elif is_operator(t):
            if words:
                yield words
            words = []
            skip = False
        elif skip:
            skip = False
        else:
            words.append(t)
    if words:
        yield words


def name(words):
    """The command name and the words after it, past assignments and keywords."""
    i = 0
    while i < len(words) and (ASSIGNMENT.match(words[i]) or words[i] in KEYWORDS):
        i += 1
    return words[i:]


def hidden(word):
    return "$" in word or "`" in word


def seen(words):
    """Whether a rule can see what this simple command runs."""
    rest = name(words)
    if not rest:
        return True
    cmd = rest[0]
    base = cmd.rsplit("/", 1)[-1]
    if hidden(cmd) or base in RUNNERS:
        return False
    if base == "git":
        return not any(hidden(w) for w in rest[1:2])
    if base == "gh":
        # `gh pr merge`: both words name the action. `gh api` is checked by `writes`.
        if rest[1:2] == ["api"]:
            return True
        return not any(hidden(w) for w in rest[1:3])
    return True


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


def gh_api_calls(tokens):
    """The arguments of each `gh api` in `tokens`, wherever it appears (also inside `$(...)`)."""
    for i, t in enumerate(tokens):
        if (t == "gh" or t.endswith("/gh") or t.endswith("(gh")) and i + 1 < len(tokens) and tokens[i + 1] == "api":
            args = []
            for a in tokens[i + 2:]:
                if is_operator(a):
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
    mentions_api = GH_API.search(cmd) is not None
    try:
        text, expands = heredocs(cmd)
        tokens = tokenize(text)
    except ValueError:
        if mentions_api:
            decide("ask", "Docket couldn't read this command, which may call `gh api`.")
        return
    for args in gh_api_calls(tokens):
        if writes(args):
            decide("ask", "This `gh api` call writes to GitHub.")
            return
    if not expands and all(seen(c) for c in commands(tokens)):
        decide("allow", "Docket can see every command this runs; the session's rules still apply.")
    elif mentions_api:
        # Inside `sh -c '...'` or a here-document, a `gh api` write can't be told from a read.
        decide("ask", "Docket can't see every command this runs, and it may call `gh api`.")


if __name__ == "__main__":
    main()
