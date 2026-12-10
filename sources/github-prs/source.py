#!/usr/bin/env python3
"""Docket source: open GitHub PRs that need you (review requested, or authored by you).

Source API v1: `source.py list|render|check`. Read-only: it only runs `gh search`, `gh pr view`
and `gh pr diff`.
"""
import json
import re
import subprocess
import sys

# Docket rejects output over 5 MB; leave room for the header and comments.
MAX_DOC_BYTES = 4_500_000
SEARCH_FIELDS = "number,title,updatedAt,url,repository,author"


def gh(*args):
    p = subprocess.run(["gh", *args], capture_output=True, text=True)
    if p.returncode != 0:
        sys.stderr.write(p.stderr)
        sys.exit(p.returncode or 1)
    return p.stdout


def search(flag):
    out = gh("search", "prs", "--state=open", flag, "--limit=100", f"--json={SEARCH_FIELDS}")
    return json.loads(out or "[]")


def to_item(pr):
    repo = pr["repository"]["nameWithOwner"]
    num = str(pr["number"])
    return {
        "id": f"{repo}#{num}",
        "title": pr["title"],
        "updatedAt": pr["updatedAt"],
        "tags": {"repo": repo, "pr": num, "url": pr["url"], "author": (pr.get("author") or {}).get("login", "")},
        "payload": {},
    }


def cmd_list():
    items = {}
    for flag in ("--review-requested=@me", "--author=@me"):
        for pr in search(flag):
            it = to_item(pr)
            items.setdefault(it["id"], it)
    return json.dumps({"items": list(items.values())})


def fence_for(text):
    """A backtick fence longer than any run of backticks inside the text."""
    longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
    return "`" * max(3, longest + 1)


def split_diff(diff):
    """Yield (path, chunk) per file of a unified git diff."""
    path, lines = None, []
    for line in diff.splitlines(keepends=True):
        m = re.match(r"diff --git a/(.*?) b/(.*)$", line.rstrip("\n"))
        if m:
            if path is not None:
                yield path, "".join(lines)
            path, lines = m.group(2), [line]
        elif path is not None:
            lines.append(line)
    if path is not None:
        yield path, "".join(lines)


def cmd_render(item):
    repo, num = item["tags"]["repo"], item["tags"]["pr"]
    view = json.loads(gh("pr", "view", num, "-R", repo, "--json", "title,author,body,comments,url,state"))
    out = [f"# {view['title']}", "",
           f"{repo}#{num} by @{view['author']['login']} · [open on GitHub]({view['url']})", "",
           "## Description", "", (view.get("body") or "_No description._").strip(), ""]
    comments = view.get("comments") or []
    if comments:
        out += ["## Comments", ""]
        for c in comments:
            out += [f"**@{(c.get('author') or {}).get('login', '?')}** · {c.get('createdAt', '')}", "", c.get("body", "").strip(), ""]
    head = "\n".join(out)
    size = len(head.encode())
    parts = [head]
    diff = gh("pr", "diff", num, "-R", repo, "--color", "never")
    for path, chunk in split_diff(diff):
        f = fence_for(chunk)
        block = f"\n## {path}\n\n{f}diff\n{chunk.rstrip(chr(10))}\n{f}\n"
        if size + len(block.encode()) > MAX_DOC_BYTES:
            parts.append(f"\n> Diff cut at {MAX_DOC_BYTES // 1_000_000} MB; see the rest on GitHub: {view['url']}/files\n")
            break
        parts.append(block)
        size += len(block.encode())
    return "".join(parts)


def cmd_check(item):
    repo, num = item["tags"]["repo"], item["tags"]["pr"]
    state = json.loads(gh("pr", "view", num, "-R", repo, "--json", "state"))["state"]
    return json.dumps({"state": "closed" if state in ("MERGED", "CLOSED") else "open"})


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "list":
        sys.stdout.write(cmd_list())
    elif cmd == "render":
        sys.stdout.write(cmd_render(json.load(sys.stdin)))
    elif cmd == "check":
        sys.stdout.write(cmd_check(json.load(sys.stdin)))
    else:
        sys.exit(f"usage: source.py list|render|check (got {cmd!r})")


if __name__ == "__main__":
    main()
