#!/usr/bin/env python3
"""Claude Code hook: hand this session the comments the user submitted in Docket, once.

Usage: comments_hook.py <Docket's item folder> <plan|build>, with the hook's JSON input on stdin.

Docket writes each submitted batch (comments, replies, an opening prompt, or an app event that names its skill) to
outbox/<session>/<id>.json in the item folder. This claims every waiting batch by renaming it into
delivered/ before reading it, so a batch reaches Claude exactly once even when this hook and Docket
(which types batches into an idle session) race. Docket then marks the messages delivered.

- PostToolUse: the batches come back as additionalContext, so Claude sees them after its current step.
- Stop: Claude is sent back to work to answer them.
- UserPromptSubmit: they go along with the prompt.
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


def claim(item, mode):
    """Every batch waiting for this session, oldest first; each moved to delivered/ as it's taken."""
    outbox = os.path.join(item, "outbox", mode)
    done = os.path.join(item, "delivered")
    try:
        names = sorted(n for n in os.listdir(outbox) if n.endswith(".json"))
    except FileNotFoundError:
        return []
    os.makedirs(done, exist_ok=True)
    batches = []
    for n in names:
        to = os.path.join(done, n)
        try:
            os.rename(os.path.join(outbox, n), to)
        except OSError:
            continue  # someone else took it
        b = load(to)
        if b:
            batches.append(b)
    return batches


def render(b, data):
    """A batch as text for Claude. Matches `flow::render_batch` in Docket."""
    out = ""
    ev = b.get("event")
    if ev:
        out += (
            f"Docket event `{ev.get('type')}`: invoke the `{ev.get('skill')}` skill now (Skill tool) "
            f"with args `{ev.get('path')}`."
        )
        if ev.get("skillFile"):
            out += f" If you don't have that skill, read {ev.get('skillFile')} and follow it, with that path as its arguments."
        out += "\n"
    if b.get("prompt"):
        out += b["prompt"] + "\n"
    threads = b.get("threads") or []
    new = set(b.get("messageIds") or [])
    if threads:
        out += (
            "The user submitted comments on Docket's docs. Reply to each thread with the docket `reply_comment` "
            "tool (thread id below). Change the doc or the code only if you agree, or the user asks.\n"
        )
    for t in threads:
        out += f"\nThread {t.get('id')} on {os.path.join(data, t.get('doc', ''))}"
        if t.get("heading"):
            out += f", under \"{t['heading']}\""
        out += ":\n"
        for line in str(t.get("quote", "")).splitlines():
            out += f"> {line}\n"
        if t.get("pick"):
            out += f"(Your question; you would pick: {t['pick']})\n"
        for m in t.get("messages") or []:
            who = "User" if m.get("author") == "you" else "You"
            mark = " [new]" if m.get("id") in new else ""
            out += f"{who}{mark}: {m.get('body', '')}\n"
    return out


def main():
    item, mode = sys.argv[1], sys.argv[2]
    try:
        event = json.load(sys.stdin)
    except ValueError:
        event = {}
    batches = claim(item, mode)
    if not batches:
        return
    data = load(os.path.join(item, "context.json")).get("dataDir") or item
    text = "\n".join(render(b, data) for b in batches)
    name = event.get("hook_event_name")
    if name == "PostToolUse":
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": text}}))
    elif name == "Stop":
        print(json.dumps({"decision": "block", "reason": text}))
    else:
        print(text)


if __name__ == "__main__":
    main()
