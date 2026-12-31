#!/usr/bin/env python3
"""Docket source plugin: GitHub pull requests and issues in one repo.

Source plugin API v1: `plugin.py list|render|check`. Settings come in `DOCKET_CONFIG`: `repo`
(owner/name) and `query` (any GitHub search query; plugin.json offers presets that fill it in).

The query runs as written through the search API in advanced mode (so `OR`, `AND` and parentheses
work across qualifiers), wrapped in parentheses after `repo:<repo>` and `is:open` (unless it has a
state qualifier of its own); without the parentheses, `OR` would bind looser than those and escape
them. Hits from any other repo (a stray `)` can still close the parentheses early) are dropped.
`is:issue` or `is:pr` in it picks the kind; without one it lists both. Not `gh search <query>`: that rebuilds the query from split arguments, so phrases and
`-label:x` would need re-quoting. A query GitHub rejects (HTTP 422) fails `list` with GitHub's
message, which Docket shows as the sync error.

Dockets made before `query` existed have `events` instead (comma-separated presets, see `EVENTS`);
while `query` is empty, those still run as they did.

`DOCKET_PREVIEW=<n>` (Docket's Test button) fetches at most n results per search.

Read-only: it only runs `gh search`, `gh api search/issues`, `gh pr view|diff` and `gh issue view`,
through your logged-in `gh`.
"""
import json
import os
import re
import subprocess
import sys

# Docket rejects output over 5 MB; leave room for the header and comments.
MAX_DOC_BYTES = 4_500_000
SEARCH_FIELDS = "number,title,updatedAt,url,repository,author"
DEFAULT_EVENTS = "pr-review,pr-mine"
# A query with one of these keeps its own idea of state; otherwise only open items are listed.
STATE_QUALIFIER = re.compile(r"(?:^|\s)-?(?:is:(?:open|closed|merged|unmerged)|state:)", re.I)

# Older dockets' `events`: event → (gh search kind, filter flags)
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
    query = (c.get("query") or "").strip()
    if query:
        return repo, [], query
    events = [e.strip() for e in (c.get("events") or DEFAULT_EVENTS).split(",") if e.strip()]
    unknown = [e for e in events if e not in EVENTS]
    if unknown:
        sys.exit(f"unknown events: {', '.join(unknown)}")
    return repo, events, None


def limit():
    """At most this many results per search: fewer for a preview."""
    try:
        n = int(os.environ.get("DOCKET_PREVIEW") or 0)
    except ValueError:
        n = 0
    return n if 0 < n < 100 else 100


def search(kind, repo, flags):
    out = gh("search", kind, f"--repo={repo}", "--state=open", *flags, f"--limit={limit()}", f"--json={SEARCH_FIELDS}")
    return json.loads(out or "[]")


def full_query(repo, query):
    scope = f"repo:{repo}" if STATE_QUALIFIER.search(query) else f"repo:{repo} is:open"
    return f"{scope} ({query})"


def search_query(repo, query):
    """Run the query through the search API: (kind, hit) pairs, hits in `gh search`'s JSON shape."""
    p = subprocess.run(["gh", "api", "-X", "GET", "search/issues", "-f", f"q={full_query(repo, query)}",
                        "-f", "advanced_search=true", "-f", f"per_page={limit()}"], capture_output=True, text=True)
    if p.returncode != 0:
        try:
            body = json.loads(p.stdout)
            why = "; ".join(e.get("message", "") for e in body.get("errors") or []) or body.get("message", "")
        except ValueError:
            why = ""
        sys.stderr.write(f"query: {why or p.stderr.strip() or 'gh failed'}\n")
        sys.exit(p.returncode or 1)
    mine = f"/repos/{repo}".lower()
    return [("prs" if h.get("pull_request") else "issues",
             {"number": h["number"], "title": h["title"], "updatedAt": h["updated_at"], "url": h["html_url"],
              "repository": {"nameWithOwner": repo}, "author": {"login": (h.get("user") or {}).get("login", "")}})
            for h in json.loads(p.stdout or "{}").get("items") or []
            if (h.get("repository_url") or "").lower().endswith(mine)]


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
    repo, events, query = config()
    found = search_query(repo, query) if query else [
        (kind, hit) for kind, flags in (EVENTS[ev] for ev in events) for hit in search(kind, repo, flags)]
    items = {}
    for kind, hit in found:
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
