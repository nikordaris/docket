#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell Claude which Docket item this session is for.

Usage: session_start.py <Docket's item folder>

Reads item.json there, and context.json (written by Docket when it opens the session): the item's
data folder and what each workspace plugin prepared for it.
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
    rec = load(os.path.join(item, "item.json"))
    ctx = load(os.path.join(item, "context.json"))
    data = ctx.get("dataDir") or item
    tags = dict(rec.get("tags") or {})
    tags.update(rec.get("userTags") or {})
    lines = [
        f"This session is for the Docket item \"{rec.get('title', '?')}\" (source: {rec.get('source', '?')}, id: {rec.get('id', '?')}).",
        "Tags: " + (", ".join(f"{k}={v}" for k, v in sorted(tags.items())) or "none"),
    ]
    if ctx.get("docket"):
        lines.append(
            f"You are in the item's folder in docket {ctx['docket']}: {data}. "
            "Docket keeps item.json and doc.md there up to date from the source; don't edit them."
        )
    lines += [
        f"The item's document is {os.path.join(data, 'doc.md')}; read it for context.",
        f"Put any write-ups, reviews or notes as Markdown files in {os.path.join(data, 'notes')}/ so they show up in Docket's viewer.",
    ]
    plugins = [p for p in ctx.get("plugins") or [] if p.get("dirs") or p.get("context")]
    if plugins:
        lines.append(
            "The docket's workspace plugins prepared these directories for this item. They are outside your working directory, so "
            "their CLAUDE.md, AGENTS.md and .claude settings are not loaded automatically: read those files yourself "
            "before working in a directory."
        )
        for p in plugins:
            dirs = ", ".join(p.get("dirs") or []) or "no directory"
            line = f"- {p.get('plugin', '?')}: {dirs}"
            if p.get("context"):
                line += f". {p['context']}"
            lines.append(line)
    status = rec.get("status", "?")
    lines.append(
        f"Docket status: {status} (triage → todo → in_progress → done; declined archives it). "
        "Keep it current as you work with the docket `set_item_status` tool (e.g. `done` when the work is "
        "finished and the user agrees), and set your own tags with `tag_item`. These statuses never change "
        "anything at the source."
    )
    if rec.get("sourceState") == "closed":
        lines.append("This item is closed at the source. Tell the user; they decide whether it is done or declined.")
    lines.append("Docket's sources are read-only: do not post, comment, push or merge unless the user asks.")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
