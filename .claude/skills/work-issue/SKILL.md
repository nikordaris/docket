---
name: work-issue
description: Implement a Docket GitHub issue end to end, or pick one back up. Reads the issue and any open PR for it, sets the issue status, writes tests and code, runs /verify, opens or updates the PR, and hands it to the user for review.
argument-hint: <issue-number>
disable-model-invocation: true
---

# Work issue #$ARGUMENTS

Below, `N` is the issue number. The issue and its PR are this work's memory; this chat isn't. Keep
anything another session would need in them.

## 1. Read

- Run `gh issue view N --comments`. Stop and say why if the issue is closed, or its
  `Blocked by #M` issue is still open.
- Look for an open PR for it: `gh pr list --search "N in:body" --state open`.
  - **If one exists, this is a resume.** Read its body, comments and review threads, and check
    out its branch. Comments from the user since your last question are your answers.
- Read the `docs/design.md` section the issue links, and the code it names. If you don't know
  which code it touches yet, have an `Explore` subagent find it, and keep only its summary.

## 2. Start

- Set the issue status to **In progress**:
  `gh api -X PATCH repos/nikordaris/docket/issues/N -f status="In progress"`.
- Fresh start: run `git fetch origin && git switch -c issue-N-<slug> origin/main`. Check
  `git status` first, and stop if the tree has uncommitted changes.

## 3. Build

- Don't ask for plan approval. The user reviews the PR, not a plan.
- Ask only about **one-way doors**: choices that are expensive to undo once merged, where the
  issue and the design don't decide it. A data shape stored files will depend on is one. Decide
  everything else yourself, and note it in the PR.
- Write tests for the acceptance criteria first, where the logic can be tested. Then implement.
- Keep the diff to what the criteria need. Put follow-ups in the PR body instead of doing them.
- If the work is large, split it into a stack with `gh stack`, one reviewable step per PR.

## 4. Verify

Run `/verify`. Fix the failures your change caused, and run it again. Note pre-existing
failures in the PR rather than fixing them.

For a UI change, use the `pr-screenshots` skill so the PR shows what changed.

## 5. Hand over

- Commit with `git commit -s` and push.
- Open the PR, or update it. The body covers:
  - what changed for the user;
  - decisions you made, and the alternatives you rejected;
  - how you checked it;
  - what's left.

  Write `Closes #N`, or `Part of #N` for a step before the last one in a stack.
- Set the issue status to **In review**. Then comment on the issue with the PR link and what the
  user needs to do.
- If you stopped on a question instead, put the question in that comment, with your recommended
  answer, and still set **In review**.

Report the PR URL and what the user needs to do. Everything else is already on the PR.
