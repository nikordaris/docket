#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell the item's session which Docket item it is for, and how the
user works with it.

Usage: session_start.py <Docket's item folder> [ignored]

Reads item.json there, and context.json (written by Docket when it opens the session: the item's
data folder and what each workspace plugin prepared for it). A new or restarted session picks up
from the plan and the item doc. Sessions from before one session per item pass a second argument
(plan or build); it's ignored.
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


SESSION_RULES = """You work on this item with the user, in its workspace. The user works with you through two docs and
this chat, in Docket. The plan is {plan}: how the work will be done, which the user comments on and approves.
The item doc is {doc}: the record of the work once you build. Docket keeps every version of each.
- You start in plan mode. Research the item and the code it touches, then present the plan with ExitPlanMode, in
  Markdown: the approach, the item's criteria, the steps, and the decisions behind them. Docket saves it as the plan
  doc instead of asking in this chat. The user comments on it and edits it there, and their comments reach you as
  messages: revise it and present it again. Stop and wait after presenting it.
- The user approves the plan in Docket with one of Claude's choices (auto-accept edits, manually approve edits, or
  clear context and auto-accept edits). You're then told to read the plan again (they may have edited it) and call
  ExitPlanMode once more: it goes through and leaves plan mode in their mode. Then build the plan. If they cleared
  context, a new session starts already in that mode instead.
- Start the plan with an "## Existing work" section: work already done on this item, such as open pull requests
  that reference it, each with its link, branch, author, last update, how far along it is, and its review and CI
  state, and where the work picks up (continue on a PR's branch, build on it, or start fresh) and why. If you found
  none, say so and where you looked.
- While you build, keep the item doc as the record, as conclusions: what was built and the decisions made on the way,
  what changed from the plan, the evidence for each criterion, and the next action. Not step-by-step status. Read it
  with the docket `read_doc` tool and change it only with `edit_doc` (replace a passage) or `write_doc` (the whole
  doc), each with a short `summary`. The user edits and comments on it too, so read it again before changing it.
- When the build is done, make sure the item doc says what you built and stop. The user reviews the doc in Docket
  and accepts the work, or sends their comments and edits to it: the doc is then the state they want the work in,
  so change the code to match it, update the doc, and stop again.
- To continue a pull request, check out its branch in the worktree first (`gh pr checkout <number>`) and commit
  there. Push and open pull requests only when the user asks: accepting the work on Review does.
- Decide by default, and record each choice and why in the plan, or in the item doc once you build.
- Ask only about real product or design preferences: a thread on the doc with the docket `add_comment` tool,
  kind="question", and `pick`: what you would choose and why. Then keep working on whatever doesn't depend
  on the answer. A reply picks the work back up."""

THREAD_RULES = """The user comments on the plan and the item doc in threads, in Docket. Their comments and replies
reach you as hook context or a prompt, with each thread's id and the doc it's on. Always answer a thread with the
docket `reply_comment` tool, even when you change nothing; change the doc or the code only if you agree, or the
user asks. Only the user resolves a thread. A reply to your question means pick that work back up. Never edit
comments.json."""


def existing_work(tags):
    """Where to look for work already done on a GitHub item: the open PRs on an issue, or the item's own
    PR. None for other sources."""
    repo = tags.get("repo")
    if not repo:
        return None
    if tags.get("issue"):
        n = tags["issue"]
        return "\n".join([
            f"Existing work on issue #{n} in {repo}: an agent can find open pull requests that already work on it with",
            f"- `gh issue view {n} -R {repo} --json closedByPullRequestsReferences` (PRs linked to close it)",
            f"- `gh pr list -R {repo} --state all --search {n}` (PRs that mention it)",
            f"and each one read with `gh pr view <number> -R {repo} --json number,title,url,author,headRefName,"
            f"isCrossRepository,isDraft,updatedAt,reviewDecision,statusCheckRollup` and `gh pr diff <number> -R {repo}`.",
        ])
    if tags.get("pr"):
        n = tags["pr"]
        return (
            f"Existing work: this item is pull request #{n} in {repo}, and its worktree is on the PR's branch. An agent reads it with "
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
        f"The user's brief is {os.path.join(data, 'brief.md')}: what they want from this item, and why. It starts as the item, "
        "and the user edits it and submits it to you; a submit reaches you as a prompt, with what changed. Work from the "
        "latest brief you were sent. Only the user edits it.",
        f"Agents can put write-ups, reviews or notes as Markdown files in {os.path.join(data, 'notes')}/ so they show up in Docket's viewer; ask them to.",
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
    lines.append(SESSION_RULES.format(doc=os.path.join(data, "doc.md"), plan=os.path.join(data, "plan.md")))
    lines.append(THREAD_RULES)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
