#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell Claude which Docket item this session is for.

Usage: session_start.py <item folder>
"""
import json
import os
import sys


def main():
    item = sys.argv[1]
    try:
        with open(os.path.join(item, "item.json")) as f:
            rec = json.load(f)
    except (OSError, ValueError):
        rec = {}
    tags = dict(rec.get("tags") or {})
    tags.update(rec.get("userTags") or {})
    lines = [
        f"This session is for the Docket item \"{rec.get('title', '?')}\" (source: {rec.get('source', '?')}, id: {rec.get('id', '?')}).",
        "Tags: " + (", ".join(f"{k}={v}" for k, v in sorted(tags.items())) or "none"),
        f"The item's document is {os.path.join(item, 'doc.md')}; read it for context.",
        f"Put any write-ups, reviews or notes as Markdown files in {os.path.join(item, 'notes')}/ so they show up in Docket's viewer.",
        "Docket's sources are read-only: do not post, comment, push or merge unless the user asks.",
    ]
    print("\n".join(lines))


if __name__ == "__main__":
    main()
