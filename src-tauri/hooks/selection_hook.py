#!/usr/bin/env python3
"""Claude Code UserPromptSubmit hook: add the user's saved highlight to this prompt, once.

Usage: selection_hook.py <item folder>. Moves selection.json aside before reading it, so two
prompts can never both receive the same highlight.
"""
import json
import os
import sys


def main():
    item = sys.argv[1]
    src = os.path.join(item, "selection.json")
    taken = os.path.join(item, f".selection.{os.getpid()}.json")
    try:
        os.rename(src, taken)
    except FileNotFoundError:
        return
    try:
        with open(taken) as f:
            sel = json.load(f)
    except (OSError, ValueError):
        return
    finally:
        try:
            os.unlink(taken)
        except OSError:
            pass
    where = sel.get("doc", "item.md")
    if sel.get("heading"):
        where += f", under the heading \"{sel['heading']}\""
    quoted = "\n".join("> " + line for line in str(sel.get("text", "")).splitlines())
    print(f"The user highlighted this passage in {where} and is asking about it:\n\n{quoted}\n")


if __name__ == "__main__":
    main()
