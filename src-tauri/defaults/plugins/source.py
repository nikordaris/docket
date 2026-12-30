#!/usr/bin/env python3
"""A Docket source plugin. The contract, with every field, is ../README.md."""
import json
import os
import sys

config = json.loads(os.environ.get("DOCKET_CONFIG", "{}"))


def list_items():
    # Each item: {"id": "...", "title": "...", "updatedAt": "...", "tags": {"url": "..."}, "payload": {}}
    return {"items": []}


command = sys.argv[1] if len(sys.argv) > 1 else ""
if command == "list":
    print(json.dumps(list_items()))
elif command == "render":
    item = json.load(sys.stdin)
    print(f"# {item['title']}")
elif command == "check":
    print(json.dumps({"state": "open"}))
else:
    sys.exit(f"unknown command: {command}")
