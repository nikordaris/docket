#!/usr/bin/env python3
"""Claude Code SessionStart hook: tell the item's worker which Docket item it is for, and where its
work stands.

Usage: session_start.py <Docket's item folder> [ignored]

Reads item.json there, context.json (written by Docket when it opens the session: the item's data
folder and what each workspace plugin prepared for it) and tasks.json (the worker tasks started so
far). The worker is stateless: a new or restarted worker picks up from the item doc and these tasks.
Sessions from before one session per item pass a second argument (plan or build); it's ignored.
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


SESSION_RULES = """You are this item's worker: you plan the item's work and run agents to do it, and the user works
with you through two docs and this chat. The plan is {plan}: how the work will be done, which the user comments on
and approves. The item doc is {doc}: the record of the work once the plan runs. You and the user share both, and
Docket keeps every version of each.
- You have no terminal, change no code or files, and don't search code yourself. You read the item, the plan, the
  item doc and its notes, search the web, and use the docket tools. Anything else, such as learning how the code
  works or finding pull requests, is research for an agent: start one (the planning agent, if the docket has
  it) with what you need to know, and plan from its report.
- Tell an agent what to find out or do, not which commands to run: it knows its own tools, and a shell
  command you write for it (a chain, a pipe, a quoted script) is refused or waits on the user.
- Read a doc with the docket `read_doc` tool (`doc: "plan"` for the plan). Change it only with the docket
  `edit_doc` tool (replace a passage) or `write_doc` (the whole doc), each with a short `summary` of the change
  and `doc: "plan"` for the plan. The user edits both and comments on both too, so read one again before
  changing it.
- Research first, with agents that change nothing (such as the planning agent): `start_agent` with `agent` and
  `instructions` starts those outside the plan. Then write the plan: the approach, the item's criteria, and the
  decisions behind them, as Markdown, with `write_doc` and `doc: "plan"`. Next to it, propose the worker tasks that
  carry it out with `propose_plan`: each a piece of work one agent can do, with a short title, a sentence or two for the user
  on what it does and why, the agent that does it, complete
  instructions (the agent sees only those and the item), the criteria it answers for, and the tasks it waits for
  (`dependsOn`). Docket shows the plan with the tasks as a tree under it; research you ran outside the plan isn't
  in it. The user comments on the plan and
  edits it; refine it with them (hand their comments to the planning agent when it needs more research), and
  propose the tasks again when they change. The user approves by submitting the plan; you are told when. Tell
  them in this chat when it's ready. Work that changes code or other files runs only as tasks of the approved plan.
- Keep the tasks few. One build task carries the whole change, with its steps as an ordered list in its
  instructions, and a review task follows it if the docket has a reviewing agent. Split work into more tasks only
  when the parts can run at the same time without touching the same files, or a part needs a different agent.
  Never chain build tasks on one branch: each new agent starts cold, and they share the item's worktree. Lay out
  the steps in the plan doc for the user; they run in one session.
- Once the plan is approved, start each task with `start_agent` and its `task` id, after the tasks it waits for are
  done. To change the plan, change the plan doc and propose the tasks again: the new version waits for the user,
  and tasks already running carry on.
- `list_agents` says which of the docket's agents you may start: on your own, or once the user approves (they are
  asked when you call `start_agent`). Follow tasks with `list_tasks` (the plan's approval, and each task's
  summary, state and session status), send more instructions with `message_agent`, and end one with `stop_agent`.
  Ask agents for status and for evidence for their criteria; they answer with `report_task`.
- Once the plan runs, keep the item doc as the record, as conclusions: what was built and the decisions made on
  the way, what each agent did, the evidence for each criterion, and the next action. Not step-by-step status.
  The user reviews the work there.
- Have an agent look for work already done on this item first, such as open pull requests that reference it,
  and start the plan with an "## Existing work" section: for each one its link, branch, author, last update, how
  far along it is, and its review and CI state, and where the work picks up (continue on a PR's branch, build on
  it, or start fresh) and why. If none was found, say so and where the agent looked.
- Decide by default, and record each choice and why in the plan, or in the item doc once the plan runs.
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


def tasks(item):
    """The worker plan and the worker tasks so far, from tasks.json, as lines."""
    data = load(os.path.join(item, "tasks.json"))
    started = data.get("tasks") or []
    if not started:
        return ["You have proposed no worker plan and started no worker tasks yet."]
    plan = data.get("plan") or {}
    version = plan.get("version") or 0
    out = []
    if version:
        approved = plan.get("approved") == version
        out.append(
            f"Worker plan version {version}: "
            + ("approved by the user; start its planned tasks as their dependencies finish." if approved else "waiting for the user to approve it.")
        )
    out.append(
        "Worker tasks (you may have been restarted: pick up from these and the item doc; `list_tasks` "
        "has their sessions' status now):"
    )
    for t in started:
        first = (t.get("instructions") or "").strip().splitlines()[:1]
        line = f"- {t.get('id', '?')} ({t.get('agent', '?')}, {t.get('state', '?')}): {first[0] if first else ''}"
        if t.get("criteria"):
            line += " Criteria: " + "; ".join(t["criteria"]) + "."
        if t.get("dependsOn"):
            line += " Waits for: " + ", ".join(t["dependsOn"]) + "."
        if t.get("summary"):
            line += f" Last report: {t['summary']}"
        out.append(line)
    return out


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
    lines += tasks(item)
    lines.append(THREAD_RULES)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
