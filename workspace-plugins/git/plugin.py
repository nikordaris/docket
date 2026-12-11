#!/usr/bin/env python3
"""Docket workspace plugin: a git clone, with one worktree per item.

Workspace plugin API v1: `plugin.py add|prepare|release`, run inside this plugin's folder in the workspace.
Layout: `repo/` is the clone, `worktrees/<item slug>/` is each item's worktree.
"""
import json
import os
import re
import shutil
import subprocess
import sys

OWNER_NAME = re.compile(r"^[\w.-]+/[\w.-]+$")
SLUG = re.compile(r"^[a-z0-9-]{1,64}$")


def fail(msg):
    sys.stderr.write(msg.rstrip() + "\n")
    sys.exit(1)


def run(*args, cwd=None):
    p = subprocess.run(list(args), cwd=cwd, capture_output=True, text=True)
    return p.returncode, p.stdout, p.stderr.strip()


def must(*args, cwd=None):
    code, out, err = run(*args, cwd=cwd)
    if code != 0:
        fail(f"{' '.join(args[:3])}: {err or out}")
    return out


def repo_key(repo):
    """`owner/name` (lowercase) from `owner/name` or a GitHub-style clone URL; else the input."""
    r = repo.strip().rstrip("/")
    if r.endswith(".git"):
        r = r[:-4]
    if OWNER_NAME.match(r):
        return r.lower()
    parts = re.split(r"[/:]", r)
    return "/".join(parts[-2:]).lower() if len(parts) >= 2 else r.lower()


def cmd_add(req):
    repo = (req.get("config") or {}).get("repo", "").strip()
    if not repo:
        fail("missing setting `repo`")
    if os.path.isdir(os.path.join("repo", ".git")):
        print("already cloned")
        return
    if OWNER_NAME.match(repo):
        must("gh", "repo", "clone", repo, "repo")
    else:
        must("git", "clone", repo, "repo")
    print("cloned")


def cmd_prepare(req):
    item = req["item"]
    slug = item.get("slug", "")
    if not SLUG.match(slug):
        fail(f"bad item slug {slug!r}")
    if not os.path.isdir(os.path.join("repo", ".git")):
        fail("no clone here; retry adding this plugin to the workspace")
    repo = (req.get("config") or {}).get("repo", "")
    wt = os.path.join(os.getcwd(), "worktrees", slug)
    if os.path.exists(os.path.join(wt, ".git")):
        print(json.dumps(result(wt, repo)))
        return

    code, _, err = run("git", "-C", "repo", "fetch", "--prune", "origin")
    if code != 0:
        sys.stderr.write(f"warning: fetch failed, using what is already cloned: {err}\n")
    base = "origin/HEAD"
    if run("git", "-C", "repo", "rev-parse", "--verify", "-q", base)[0] != 0:
        base = "HEAD"
    os.makedirs(os.path.dirname(wt), exist_ok=True)
    must("git", "-C", "repo", "worktree", "add", "--detach", wt, base)

    tags = item.get("tags") or {}
    pr = tags.get("pr", "").strip()
    if pr and tags.get("repo") and repo_key(tags["repo"]) == repo_key(repo):
        code, out, err = run("gh", "pr", "checkout", pr, cwd=wt)
        if code != 0:
            # Remove the half-made worktree so the next open starts again from scratch.
            run("git", "-C", "repo", "worktree", "remove", "--force", wt)
            if "already used by worktree" in err or "is already checked out at" in err:
                fail(f"the PR branch is already checked out in another worktree: {err}")
            fail(f"gh pr checkout {pr}: {err or out}")
    print(json.dumps(result(wt, repo)))


def cmd_release(req):
    """Remove the item's worktree once its session has ended. Uncommitted changes there are lost;
    commits stay on their branch in the clone. Freeing the worktree also frees the branch for
    another worktree."""
    slug = (req.get("item") or {}).get("slug", "")
    if not SLUG.match(slug):
        fail(f"bad item slug {slug!r}")
    wt = os.path.join(os.getcwd(), "worktrees", slug)
    if not os.path.exists(wt):
        print("no worktree")
        return
    if os.path.isdir(os.path.join("repo", ".git")):
        code, _, err = run("git", "-C", "repo", "worktree", "remove", "--force", wt)
        if code != 0 and os.path.exists(wt):
            sys.stderr.write(f"warning: git worktree remove failed, deleting the folder: {err}\n")
    if os.path.exists(wt):
        shutil.rmtree(wt)
    if os.path.isdir(os.path.join("repo", ".git")):
        run("git", "-C", "repo", "worktree", "prune")
    print("removed")


def result(wt, repo):
    """The worktree, and a note for Claude about what is checked out there."""
    branch = run("git", "-C", wt, "branch", "--show-current")[1].strip()
    head = run("git", "-C", wt, "rev-parse", "--short", "HEAD")[1].strip()
    where = f"branch {branch}" if branch else f"a detached HEAD at {head} (the default branch when the worktree was made)"
    context = (
        f"Git worktree of {repo} for this item, on {where}. Make code changes there. "
        "Read its CLAUDE.md and AGENTS.md, if present, before changing code."
    )
    return {"dirs": [wt], "context": context}


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "add":
        cmd_add(json.load(sys.stdin))
    elif cmd == "prepare":
        cmd_prepare(json.load(sys.stdin))
    elif cmd == "release":
        cmd_release(json.load(sys.stdin))
    else:
        sys.exit(f"usage: plugin.py add|prepare|release (got {cmd!r})")


if __name__ == "__main__":
    main()
