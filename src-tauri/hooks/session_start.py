#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell Claude which Docket item this session is for.

Usage: session_start.py <Docket's item folder> [ignored]

Reads item.json there and context.json (written by Docket when it opens the session: the item's
data folder and what each workspace plugin prepared for it). Sessions from before one session per
item pass a second argument (plan or build); it's ignored.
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


SESSION_RULES = """You are this item's session: you research, plan and build it, working with the user through
the item doc. The item doc is {doc}. You and the user share it for the item's whole life, and Docket keeps
every version of it.
- Read it with the docket `read_doc` tool (or the Read tool). Change it only with the docket `edit_doc` tool
  (replace a passage) or `write_doc` (the whole doc), each with a short `summary` of the change; you can't
  edit the file itself. The user edits it and comments on it too, so read it again before changing it.
- Write conclusions: what to build and the decisions behind it, then what was built and why, and what changed
  from the plan. Not progress or step-by-step status.
- Look for work already done on this item, such as open pull requests that reference it, and start the doc
  with an "## Existing work" section. For each one: its link, branch (and fork owner, if any), author, last
  update, what it already does and how far along it is, and its review and CI state. Then say where the work
  picks up: continue on a PR's branch (name it), build on top of it, or start fresh, and why. If you found
  none, say so and where you looked. To continue a pull request, check out its branch in the worktree first
  (`gh pr checkout <number>`) and commit there; pushing asks the user.
- Decide by default, and record each choice and why in the doc.
- Ask only about real product or design preferences: a thread on the doc with the docket `add_comment` tool,
  kind="question", and `pick`: what you would choose and why. Then keep working on whatever doesn't depend
  on the answer. A reply picks the work back up."""

THREAD_RULES = """The user comments on the item doc in threads, in Docket. Their comments and replies reach you
as hook context or a prompt, with each thread's id. Always answer a thread with the docket `reply_comment` tool,
even when you change nothing; change the doc or the code only if you agree, or the user asks.
Only the user resolves a thread. A reply to your question means pick that work back up. Never edit comments.json."""


def existing_work(tags):
    """Where to look for work already done on a GitHub item: the open PRs on an issue, or the item's own
    PR. None for other sources."""
    repo = tags.get("repo")
    if not repo:
        return None
    if tags.get("issue"):
        n = tags["issue"]
        return "\n".join([
            f"Existing work on issue #{n} in {repo}: open pull requests that already work on it can be found with",
            f"- `gh issue view {n} -R {repo} --json closedByPullRequestsReferences` (PRs linked to close it)",
            f"- `gh api repos/{repo}/issues/{n}/timeline --paginate --jq '.[] | select(.event==\"cross-referenced\" and "
            ".source.issue.pull_request) | .source.issue | {number, title, state, html_url}'` (PRs that mention it)",
            f"- `gh pr list -R {repo} --state open --search \"{n} in:title,body\"`",
            f"and each one read with `gh pr view <number> -R {repo} --json number,title,url,author,headRefName,"
            f"isCrossRepository,isDraft,updatedAt,reviewDecision,statusCheckRollup` and `gh pr diff <number> -R {repo}`.",
        ])
    if tags.get("pr"):
        n = tags["pr"]
        return (
            f"Existing work: this item is pull request #{n} in {repo}, and its worktree is on the PR's branch. Read it with "
            f"`gh pr view {n} -R {repo} --json title,headRefName,isDraft,reviewDecision,reviews,statusCheckRollup` "
            f"and `gh pr diff {n} -R {repo}`."
        )
    return None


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
            "Docket keeps item.json and item.md there up to date from the source; don't edit them."
        )
    lines += [
        f"The source's copy of the item is {os.path.join(data, 'item.md')}; read it for context.",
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
    found = existing_work(tags)
    if found:
        lines.append(found)
    lines.append(SESSION_RULES.format(doc=os.path.join(data, "doc.md")))
    lines.append(THREAD_RULES)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
