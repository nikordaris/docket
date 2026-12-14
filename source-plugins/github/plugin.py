#!/usr/bin/env python3
"""Docket source plugin: GitHub issues and pull requests in one repo.

Source plugin API v1: `plugin.py list|render|check`. Settings come in `DOCKET_CONFIG`:
`repo` (owner/name) and `events` (comma-separated, see plugin.json). Read-only: it only runs
`gh search`, `gh api user|graphql`, `gh pr view|diff` and `gh issue view`, through your logged-in `gh`.

One item per piece of work: a pull request that closes an issue is part of that issue's item, and so
are the PRs stacked on it (a PR whose base branch is another open PR's head). An item lists every PR
it has in `payload.prs`, in stack order, with each one's state, review, checks and whether it's yours
(`role`). The `pr` and `role` tags name a starting PR, for the workspace plugins to check out.
"""
import json
import os
import re
import subprocess
import sys

# Docket rejects output over 5 MB; leave room for the JSON around the docs.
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

PRS_QUERY = """query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title url state isDraft headRefName baseRefName updatedAt body
        author { login }
        reviewDecision
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
        closingIssuesReferences(first: 10) { nodes { number } }
      }
    }
  }
}"""

# "Closes #12", "fixes: o/a#12", "Resolved #12": GitHub only links these for PRs into the default
# branch, so stacked PRs are read from their text too.
CLOSING = re.compile(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+/[\w.-]+))?#(\d+)", re.I)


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


def graphql(query, **variables):
    args = ["api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        args += ["-F", f"{k}={v}"]
    return json.loads(gh(*args) or "{}").get("data") or {}


# --- Pull requests and how they group into items ---------------------------------------------

def pr_state(n):
    s = n.get("state")
    if s == "MERGED":
        return "merged"
    if s == "CLOSED":
        return "closed"
    return "draft" if n.get("isDraft") else "open"


def pr_review(n):
    return {"APPROVED": "approved", "CHANGES_REQUESTED": "changes_requested"}.get(n.get("reviewDecision") or "", "pending")


def pr_checks(n):
    commits = ((n.get("commits") or {}).get("nodes") or [])
    roll = (((commits[0] if commits else {}).get("commit") or {}).get("statusCheckRollup") or {}).get("state")
    return {"SUCCESS": "passing", "FAILURE": "failing", "ERROR": "failing", "PENDING": "pending", "EXPECTED": "pending"}.get(roll or "", "")


def closes(n, repo):
    """The issue numbers PR `n` closes: GitHub's links, then closing words in its body."""
    out = [x["number"] for x in ((n.get("closingIssuesReferences") or {}).get("nodes") or [])]
    for other, num in CLOSING.findall(n.get("body") or ""):
        if not other or other.lower() == repo.lower():
            out.append(int(num))
    return sorted(set(out))


class Prs:
    """The repo's recent pull requests, as Docket items group them."""

    def __init__(self, nodes, repo, me):
        self.repo = repo
        self.me = me
        self.by_num = {n["number"]: n for n in nodes}
        live = [n for n in nodes if pr_state(n) in ("open", "draft")]
        by_head = {}
        for n in sorted(live, key=lambda n: n.get("updatedAt") or ""):
            by_head[n["headRefName"]] = n["number"]  # the most recently updated wins
        # Stacks: an open PR's parent is the open PR whose head its base is.
        self.parent = {}
        for n in live:
            p = by_head.get(n.get("baseRefName"))
            if p is not None and p != n["number"]:
                self.parent[n["number"]] = p
        self.children = {}
        for c, p in self.parent.items():
            self.children.setdefault(p, []).append(c)
        self.key = {num: self._key(num) for num in self.by_num}

    def root(self, num):
        seen = set()
        while num in self.parent and num not in seen:
            seen.add(num)
            num = self.parent[num]
        return num

    def _stack(self, num):
        """Every PR in `num`'s stack, root first, each before what's stacked on it."""
        out, todo = [], [self.root(num)]
        while todo:
            n = todo.pop(0)
            if n in out:
                continue
            out.append(n)
            todo = sorted(self.children.get(n, [])) + todo
        return out

    def _key(self, num):
        """("issue", N) for a PR that closes issue N, or is stacked with one that does (its own, then
        the nearest below it, then above it); else ("pr", the bottom of its stack)."""
        own = closes(self.by_num[num], self.repo)
        if own:
            return ("issue", own[0])
        n = num
        while n in self.parent:
            n = self.parent[n]
            c = closes(self.by_num[n], self.repo)
            if c:
                return ("issue", c[0])
        for s in self._stack(num):
            c = closes(self.by_num[s], self.repo)
            if c:
                return ("issue", c[0])
        return ("pr", self.root(num))

    def members(self, key):
        """The PRs of item `key`, stacks in order, the most recently updated stack first."""
        nums = [n for n, k in self.key.items() if k == key]
        out = []
        for n in sorted(nums, key=lambda n: self.by_num[n].get("updatedAt") or "", reverse=True):
            out += [s for s in self._stack(n) if s in nums and s not in out]
        return out

    def info(self, num):
        n = self.by_num[num]
        author = (n.get("author") or {}).get("login", "")
        return {
            "number": num,
            "title": n.get("title", ""),
            "url": n.get("url", ""),
            "branch": n.get("headRefName", ""),
            "base": n.get("baseRefName", ""),
            "author": author,
            "role": "author" if self.me and author == self.me else "reviewer",
            "state": pr_state(n),
            "review": pr_review(n),
            "checks": pr_checks(n),
            "updatedAt": n.get("updatedAt", ""),
        }


def starting(prs):
    """The PR to start with: the bottom of the first stack with an open PR, else the first."""
    for p in prs:
        if p["state"] in ("open", "draft"):
            return p
    return prs[0] if prs else None


def to_item(repo, key, title, url, updated, author, prs):
    kind, num = key
    tags = {"repo": repo, "kind": kind, kind: str(num), "url": url, "author": author}
    first = starting(prs)
    if first:
        tags["pr"] = str(first["number"])
        tags["role"] = first["role"]
    return {
        # PRs and issues share one number space per repo, so this is unique either way.
        "id": f"{repo}#{num}",
        "title": title,
        "updatedAt": max([updated] + [p["updatedAt"] for p in prs]),
        "tags": tags,
        "payload": {"prs": prs} if prs else {},
    }


def issue_details(repo, nums):
    """Title, URL, update time and author of each issue, in one query."""
    if not nums:
        return {}
    owner, name = repo.split("/")
    fields = "number title url updatedAt author { login }"
    parts = " ".join(f"i{n}: issue(number: {n}) {{ {fields} }}" for n in nums)
    data = graphql(f'query {{ repository(owner: "{owner}", name: "{name}") {{ {parts} }} }}')
    r = data.get("repository") or {}
    return {n: r[f"i{n}"] for n in nums if r.get(f"i{n}")}


def cmd_list():
    repo, events = config()
    owner, name = repo.split("/")
    me = gh("api", "user", "--jq", ".login").strip()
    nodes = (((graphql(PRS_QUERY, owner=owner, name=name).get("repository") or {}).get("pullRequests") or {}).get("nodes")) or []
    prs = Prs(nodes, repo, me)
    keys, issue_hits, pr_hits = [], {}, {}
    for ev in events:
        kind, flags = EVENTS[ev]
        for hit in search(kind, repo, flags):
            num = hit["number"]
            if kind == "issues":
                key = ("issue", num)
                issue_hits[num] = hit
            else:
                key = prs.key.get(num, ("pr", num))
                pr_hits[num] = hit
            if key not in keys:
                keys.append(key)
    # Issues that only came in through a PR that closes them.
    need = sorted(k[1] for k in keys if k[0] == "issue" and k[1] not in issue_hits)
    issues = {**issue_details(repo, need), **issue_hits}
    items = []
    for key in keys:
        members = [prs.info(n) for n in prs.members(key)]
        src = issues.get(key[1]) if key[0] == "issue" else (prs.by_num.get(key[1]) or pr_hits.get(key[1]))
        if src is None:
            # "Closes #N" naming something that isn't an issue we can read: the PRs stand alone.
            src = prs.by_num[members[0]["number"]]
            key = ("pr", members[0]["number"])
        items.append(to_item(repo, key, src["title"], src["url"], src["updatedAt"],
                             (src.get("author") or {}).get("login", ""), members))
    return json.dumps({"items": items})


# --- Rendering ---------------------------------------------------------------------------------

def fence_for(text):
    """A backtick fence longer than any run of backticks inside the text."""
    longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
    return "`" * max(3, longest + 1)


def comments_md(comments):
    out = []
    if comments:
        out += ["## Comments", ""]
        for c in comments:
            out += [f"**@{(c.get('author') or {}).get('login', '?')}** · {c.get('createdAt', '')}", "", c.get("body", "").strip(), ""]
    return out


def cut(text, limit, note):
    b = text.encode()
    if len(b) <= limit:
        return text
    return b[:max(0, limit - len(note.encode()) - 2)].decode(errors="ignore") + "\n\n" + note + "\n"


def render_issue(repo, num):
    view = json.loads(gh("issue", "view", num, "-R", repo, "--json", "title,author,body,comments,url,state,labels"))
    labels = ", ".join(l["name"] for l in view.get("labels") or [])
    out = [f"# {view['title']}", "",
           f"{repo}#{num} (issue) by @{(view.get('author') or {}).get('login', '?')} · [open on GitHub]({view['url']})"
           + (f" · labels: {labels}" if labels else ""), "",
           "## Description", "", (view.get("body") or "_No description._").strip(), ""]
    out += comments_md(view.get("comments") or [])
    return "\n".join(out)


def render_pr(repo, num, comments):
    """A PR's description (and, for the item step, its conversation)."""
    view = json.loads(gh("pr", "view", num, "-R", repo, "--json", "title,author,body,comments,url,state,headRefName,baseRefName"))
    out = [f"# {view['title']}", "",
           f"{repo}#{num} by @{(view.get('author') or {}).get('login', '?')} · `{view.get('headRefName', '?')}` → "
           f"`{view.get('baseRefName', '?')}` · [open on GitHub]({view['url']})", "",
           "## Description", "", (view.get("body") or "_No description._").strip(), ""]
    if comments:
        out += comments_md(view.get("comments") or [])
    return "\n".join(out), view.get("url", "")


def cmd_render(item):
    tags = item["tags"]
    repo = tags["repo"]
    prs = (item.get("payload") or {}).get("prs") or []
    if "issue" in tags:
        doc = render_issue(repo, tags["issue"])
    else:
        doc, _ = render_pr(repo, tags["pr"], comments=True)
    budget = MAX_DOC_BYTES
    doc = cut(doc, budget // 4, "> Cut; see the rest on GitHub.")
    budget -= len(doc.encode())
    out = {"doc": doc, "prs": {}}
    for p in prs:
        num = str(p["number"])
        desc, url = render_pr(repo, num, comments=False)
        desc = cut(desc, max(budget // 4, 1000), f"> Cut; see the rest on GitHub: {url}")
        budget -= len(desc.encode())
        diff = gh("pr", "diff", num, "-R", repo, "--color", "never")
        if len(diff.encode()) > max(budget, 0):
            # A diff is only useful whole per file: keep the files that fit, and say so.
            kept, size = [], 0
            for chunk in re.split(r"(?=^diff --git )", diff, flags=re.M):
                if size + len(chunk.encode()) > max(budget, 0):
                    break
                kept.append(chunk)
                size += len(chunk.encode())
            diff = "".join(kept)
            desc += f"\n\n> Diff cut at {MAX_DOC_BYTES // 1_000_000} MB; see the rest on GitHub: {url}/files\n"
        budget -= len(diff.encode())
        out["prs"][num] = {"description": desc, "diff": diff}
    return json.dumps(out)


def cmd_check(item):
    tags = item["tags"]
    kind, num = ("issue", tags["issue"]) if "issue" in tags else ("pr", tags["pr"])
    state = json.loads(gh(kind, "view", num, "-R", tags["repo"], "--json", "state"))["state"]
    if state == "MERGED":
        return json.dumps({"state": "closed", "reason": "merged"})
    return json.dumps({"state": "closed" if state == "CLOSED" else "open"})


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
