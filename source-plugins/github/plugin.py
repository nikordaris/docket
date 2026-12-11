#!/usr/bin/env python3
"""Docket source plugin: GitHub pull requests and issues in one repo.

Source plugin API v1: `plugin.py list|render|check`. Settings come in `DOCKET_CONFIG`:
`repo` (owner/name) and `events` (comma-separated, see plugin.json). Read-only: it only runs
`gh search`, `gh pr view|diff` and `gh issue view`, through your logged-in `gh`.
"""
import json
import os
import re
import subprocess
import sys

# Docket rejects output over 5 MB; leave room for the header and comments.
MAX_DOC_BYTES = 4_500_000
SEARCH_FIELDS = "number,title,updatedAt,url,repository,author"

# event → (gh search kind, filter flags)
EVENTS = {
    "pr-review": ("prs", ["--review-requested=@me"]),
    "pr-mine": ("prs", ["--author=@me"]),
    "pr-all": ("prs", []),
    "issue-assigned": ("issues", ["--assignee=@me"]),
    "issue-all": ("issues", []),
}


def gh(*args):
    p = subprocess.run(["gh", *args], capture_output=True, text=True)
    if p.returncode != 0:
        sys.stderr.write(p.stderr)
        sys.exit(p.returncode or 1)
    return p.stdout


def config():
    c = json.loads(os.environ.get("DOCKET_CONFIG") or "{}")
    repo = (c.get("repo") or "").strip()
    if not re.match(r"^[\w.-]+/[\w.-]+$", repo):
        sys.exit(f"setting `repo` must be owner/name (got {repo!r})")
    events = [e for e in (c.get("events") or "pr-review,pr-mine").split(",") if e]
    unknown = [e for e in events if e not in EVENTS]
    if unknown:
        sys.exit(f"unknown events: {', '.join(unknown)}")
    return repo, events


def search(kind, repo, flags):
    out = gh("search", kind, f"--repo={repo}", "--state=open", *flags, "--limit=100", f"--json={SEARCH_FIELDS}")
    return json.loads(out or "[]")


def to_item(hit, kind):
    repo = hit["repository"]["nameWithOwner"]
    num = str(hit["number"])
    tag = "pr" if kind == "prs" else "issue"
    return {
        # PRs and issues share one number space per repo, so this is unique either way.
        "id": f"{repo}#{num}",
        "title": hit["title"],
        "updatedAt": hit["updatedAt"],
        "tags": {"repo": repo, tag: num, "kind": tag, "url": hit["url"],
                 "author": (hit.get("author") or {}).get("login", "")},
        "payload": {},
    }


def cmd_list():
    repo, events = config()
    items = {}
    for ev in events:
        kind, flags = EVENTS[ev]
        for hit in search(kind, repo, flags):
            it = to_item(hit, kind)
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


def comments_md(comments):
    out = []
    if comments:
        out += ["## Comments", ""]
        for c in comments:
            out += [f"**@{(c.get('author') or {}).get('login', '?')}** · {c.get('createdAt', '')}", "", c.get("body", "").strip(), ""]
    return out


def render_issue(repo, num):
    view = json.loads(gh("issue", "view", num, "-R", repo, "--json", "title,author,body,comments,url,state,labels"))
    labels = ", ".join(l["name"] for l in view.get("labels") or [])
    out = [f"# {view['title']}", "",
           f"{repo}#{num} (issue) by @{(view.get('author') or {}).get('login', '?')} · [open on GitHub]({view['url']})"
           + (f" · labels: {labels}" if labels else ""), "",
           "## Description", "", (view.get("body") or "_No description._").strip(), ""]
    out += comments_md(view.get("comments") or [])
    text = "\n".join(out)
    if len(text.encode()) > MAX_DOC_BYTES:
        text = text.encode()[:MAX_DOC_BYTES].decode(errors="ignore") + f"\n\n> Cut; see the rest on GitHub: {view['url']}\n"
    return text


def cmd_render(item):
    if "issue" in item["tags"]:
        return render_issue(item["tags"]["repo"], item["tags"]["issue"])
    repo, num = item["tags"]["repo"], item["tags"]["pr"]
    view = json.loads(gh("pr", "view", num, "-R", repo, "--json", "title,author,body,comments,url,state"))
    out = [f"# {view['title']}", "",
           f"{repo}#{num} by @{view['author']['login']} · [open on GitHub]({view['url']})", "",
           "## Description", "", (view.get("body") or "_No description._").strip(), ""]
    out += comments_md(view.get("comments") or [])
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
    tags = item["tags"]
    kind, num = ("issue", tags["issue"]) if "issue" in tags else ("pr", tags["pr"])
    state = json.loads(gh(kind, "view", num, "-R", tags["repo"], "--json", "state"))["state"]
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
        sys.exit(f"usage: plugin.py list|render|check (got {cmd!r})")


if __name__ == "__main__":
    main()
