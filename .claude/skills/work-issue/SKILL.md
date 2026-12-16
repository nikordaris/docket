---
name: work-issue
description: Implement an issue's brief on a git branch using git only. Branches, writes tests and code, runs /verify, gathers evidence, commits and pushes, then writes a local handoff. Without a brief, it reads the issue's description if the environment can already read GitHub issues. It never changes GitHub: no PRs, no issue changes. Use /open-pr and /issue-status for those.
argument-hint: <issue-number> [brief file or pasted brief]
disable-model-invocation: true
---

# Work issue: $ARGUMENTS

This skill has **git permissions only**. Don't change anything on GitHub: no PRs, issues,
statuses or labels. `/issue-status` and `/open-pr` handle GitHub before and after this skill.

The first argument is the issue number `N`. The rest is the **brief**: a file path, or the text
itself. If there's no brief and this environment can already read GitHub issues, use the issue's
title and body as the brief (`gh issue view N --json title,body`). That fallback is a convenience;
don't ask for GitHub access to use it. Otherwise, or if the issue has no body, stop and ask for a
brief.

The handoff file is `$(git rev-parse --git-common-dir)/handoff/<branch>.md`. It's local
and never committed.

## 1. Read

- Read the brief: intent, outcome, acceptance criteria and their evidence, and out of scope.
- Read the `docs/design.md` section it links. The brief says what the product should do, not
  where the code is. Have an `Explore` subagent find the code behind the behavior, and keep only
  its summary.

## 2. Branch

Check `git status` first, and stop if the tree has uncommitted changes. Then run
`git fetch origin`.

- **Fresh start:** run `git switch -c issue-N-<slug> origin/main`.
- **Resume:** if `issue-N-*` already exists, locally or on `origin`, switch to it. Read
  `git log origin/main..HEAD` and the handoff file to see where things stand. If the caller passed
  review feedback or answers with the brief, work from those.

## 3. Build

- Don't ask for plan approval. The user reviews the result, not a plan.
- Ask only about **one-way doors**: choices that are expensive to undo once merged, where the
  brief and the design don't decide it. A data shape stored files will depend on is one. Decide
  everything else yourself, and note it in the handoff.
- Where an acceptance criterion can be tested in code, write that test first, then implement.
- Keep the diff to what the criteria need. Note follow-ups in the handoff instead of doing them.
- Before changing an area, read its nearest doc: its `README.md`, or the `//!` or header comment
  of the file. If you change a contract, a rule or a decision it describes, update that doc in
  the same commit (see "Docs live next to the code" in `AGENTS.md`).
- If the work is large, split it into stacked branches, one reviewable step each:
  `issue-N-<slug>-1`, `-2`, and so on. Restack with `git rebase --update-refs`.

## 4. Verify and gather evidence

- Run `/verify`. Fix the failures your change caused, and run it again. Note pre-existing
  failures in the handoff.
- Gather the **evidence** each acceptance criterion names: test output, screenshots, a recording,
  or sourced answers.
- For UI, take Storybook shots locally:
  `npm run build-storybook && node scripts/storybook-shots.mjs --out shots --only <story>`.
  Look at each image before you count it.

## 5. Commit, push, hand off

- Commit with `git commit -s` (an imperative summary, and a body explaining why). Then run
  `git push -u origin HEAD`, once for each branch in a stack.
- Write the handoff file. It covers:
  - **Issue:** `#N`, plus the branch, or branches bottom to top for a stack.
  - **What changed for the user.**
  - **Criteria:** each acceptance criterion with its status (met, not met, partly) and its
    evidence: a path, test name or output excerpt.
  - **Decisions:** what you chose, and the alternatives you rejected.
  - **Docs:** which docs you updated, or why none needed it.
  - **Left to do:** follow-ups and pre-existing failures.
  - **Question:** only if you stopped on a one-way door. Give your recommended answer.

Report the branch, the handoff file path, and whether it's ready for `/open-pr` or waiting on a
question.
