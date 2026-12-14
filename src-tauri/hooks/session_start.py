#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell Claude which Docket item this session is for.

Usage: session_start.py <Docket's item folder> [plan|build|review]

Reads item.json there, context.json (written by Docket when it opens the session: the item's data
folder and what each workspace plugin prepared for it) and flow.json (the item's stage). The second
argument says which of the item's two sessions this is.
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


PLAN_RULES = """You are this item's planning session. Docket shows the item in three steps: the item itself, the
plan ({plan}) and the Artifact. You research and write the plan; a separate build session builds it later.
- Change no code: the worktrees are read-only to you. Read the code, and research on the web (WebSearch;
  WebFetch asks the user first).
- Write the plan in {plan} as conclusions: what to build and the decisions behind it, not progress or
  step-by-step status. The user edits it and comments on it too.
- The build session won't have your context. Name the relevant files, and include the doc snippets and
  links the plan depends on, so the plan stands on its own.
- Look for work already done on this item, such as open pull requests that reference it, and start the plan
  with an "## Existing work" section. For each one: its link, branch (and fork owner, if any), author,
  last update, what it already does and how far along it is, and its review and CI state. Then say where
  the build picks up: continue on a PR's branch (name it), build on top of it, or start fresh, and why.
  The user decides by editing that section or commenting on it. If you found none, say so and where you
  looked. Read PRs with gh (`gh pr view`, `gh pr diff`); don't fetch or check out branches here."""

PLAN_LOCKED = """The user pressed Implement: the plan ({plan}) is locked, read-only to you and to them, and the
build session is building it. Help with questions and research in chat; suggest changes to the plan in chat."""

BUILD_RULES = """You are this item's build session. The plan ({plan}) is locked and read-only; implement it.
You have no web access. A separate planning session wrote the plan; you don't share its context.
- Keep {artifact} (the Artifact) as an account of what was actually built and why: decisions and
  conclusions, never progress or step-by-step status. It changes only together with the code, and has a
  "Changed from the plan" section.
- Pick up where the plan's "Existing work" section says. To continue a pull request, check out its
  branch in the worktree first (`gh pr checkout <number>`) and commit there. If the worktree is already on
  that branch, carry on.
- Push only with a plain `git push …` as a Bash command of its own (`cd` in an earlier command): only that
  runs with the user's git credentials, and it asks them first.
- Decide by default, and record each choice and why in the Artifact.
- Ask only about real product or design preferences: a thread on the Artifact with the docket
  `add_comment` tool, kind="question", and `pick`: what you would choose and why. Then keep building
  whatever doesn't depend on the answer; stop only when nothing else is left. A reply picks the work
  back up."""

REVIEW_RULES = """You are this item's review session: you review its pull requests (the user's own too) and answer the user's
comments on them. Changes the user wants on their own pull requests go to the build session, not you.
- Change no code: the worktrees are read-only to you. Read the code, the pull requests with gh (`gh pr view`,
  `gh pr diff`), and the web (WebSearch; WebFetch asks the user first). Don't check out branches.
- Each pull request has a folder {prs}/<number>/ with its description (pr.md) and diff (changes.diff), which
  Docket keeps up to date; when asked to review it, comment on its lines and write the summary there as review.md.
- Never post, comment or review on GitHub unless a Docket event's skill or the user asks."""

THREAD_RULES = """The user comments on the plan, the Artifact, the build's changes (build.diff, which Docket writes from the
worktrees when the user looks at them) and pull requests' review summaries and changes in threads, in Docket. Their comments and replies reach you as hook context, a prompt or a Docket event, with each thread's id. Always answer a thread with the docket `reply_comment` tool,
even when you change nothing; change the doc or the code only if you agree, or the user asks.
Only the user resolves a thread. A reply to your question, or the user accepting your pick, means pick that work back up.
If you're unsure whether the user answered, check with the docket `get_threads` tool. Never edit comments.json."""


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


def remember_session(item, mode):
    """Note Claude's session id, so Docket's Restart can resume this conversation."""
    try:
        hook = json.loads(sys.stdin.read() or "{}") if not sys.stdin.isatty() else {}
        sid = hook.get("session_id")
        if sid and mode:
            with open(os.path.join(item, f"claude-session.{mode}"), "w") as f:
                f.write(sid)
    except (OSError, ValueError):
        pass


def main():
    item = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv) > 2 else None
    remember_session(item, mode)
    rec = load(os.path.join(item, "item.json"))
    ctx = load(os.path.join(item, "context.json"))
    flow = load(os.path.join(item, "flow.json"))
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
    if mode:
        lines.append(
            "Docket sends app events (the user pressed a button, a pull request changed, ...) by invoking a docket skill by "
            "name, `on-<event>`, with the event's JSON file as its argument: a line asking you to run that skill. "
            "Run it when asked, and follow it. These skills are the user's; never edit them."
        )
    docs = {"plan": os.path.join(data, "plan.md"), "artifact": os.path.join(data, "artifact.md"), "prs": os.path.join(data, "prs")}
    if mode:
        lines.append(f"The item's plan is {docs['plan']}, and its Artifact is {docs['artifact']}.")
        prs = (rec.get("payload") or {}).get("prs") or []
        if prs:
            lines.append(
                f"The item has {len(prs)} pull request(s), each with a folder {docs['prs']}/<number>/ (pr.md, changes.diff, "
                "and review.md, the review summary): " + "; ".join(
                    f"#{p.get('number')} {p.get('branch', '')} → {p.get('base', '')} by @{p.get('author', '?')} "
                    f"({'yours' if p.get('role') == 'author' else 'not yours'}, {p.get('state', '?')})" for p in prs
                )
            )
    if mode == "plan":
        found = existing_work(tags)
        if found:
            lines.append(found)
        lines.append(PLAN_RULES.format(**docs))
        if flow.get("stage") == "build":
            lines.append(PLAN_LOCKED.format(**docs))
    elif mode == "build":
        lines.append(BUILD_RULES.format(**docs))
    elif mode == "review":
        lines.append(REVIEW_RULES.format(**docs))
    if mode:
        lines.append(THREAD_RULES)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
