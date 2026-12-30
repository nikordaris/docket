#!/usr/bin/env python3
"""A Docket workspace plugin. The contract, with every field, is ../README.md.

It runs in the workspace's checkout/ folder and writes only there."""
import json
import os
import sys

command = sys.argv[1] if len(sys.argv) > 1 else ""
request = json.load(sys.stdin)
if command == "add":
    pass  # Once per workspace: clone, download, set up.
elif command == "prepare":
    # Each time an item is opened: directories for it, and a note about them for Claude.
    folder = os.path.join(os.getcwd(), "items", request["item"]["slug"])
    os.makedirs(folder, exist_ok=True)
    print(json.dumps({"dirs": [folder], "context": "An empty folder for this item."}))
elif command == "release":
    pass  # When the item's session ends: remove what prepare made.
else:
    sys.exit(f"unknown command: {command}")
