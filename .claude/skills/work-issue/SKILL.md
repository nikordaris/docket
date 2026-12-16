---
name: work-issue
description: Implement an issue's brief and ship it as a stack of draft PRs, using git and gh stack only. Branches with gh stack, writes tests and code, runs /verify, gathers evidence, squashes each branch to one commit whose message is the PR description, and submits the stack. Without a brief, it reads the issue's description if the environment can already read GitHub issues. It never changes issues and never edits PRs directly. Use /issue-status for issues.
argument-hint: <issue-number> [brief file or pasted brief]
disable-model-invocation: true
---

# Work issue: $ARGUMENTS

This skill has **git and `gh stack` permissions only**. Every branch reaches GitHub through
`gh stack`, even a single branch. Don't run `gh stack merge` or `gh stack unstack`, and don't
change GitHub any other way: no `gh pr` or `gh issue` writes, statuses or labels.
`/issue-status` handles the issue before and after this skill.

The first argument is the issue number `N`. The rest is the **brief**: a file path, or the text
itself. If there's no brief and this environment can already read GitHub issues, use the issue's
title and body as the brief (`gh issue view N --json title,body`). That fallback is a convenience;
don't ask for GitHub access to use it. Otherwise, or if the issue has no body, stop and ask for a
brief.

## 1. Read

- Read the brief: intent, outcome, acceptance criteria and their evidence, and out of scope.
- Read the `docs/design.md` section it links. The brief says what the product should do, not
  where the code is. Have an `Explore` subagent find the code behind the behavior, and keep only
  its summary.

## 2. Branch

Check `git status` first, and stop if the tree has uncommitted changes. Then run
`git fetch origin`.

- **Resume:** if `issue-N-*` already exists, locally or on `origin`, run
  `gh stack checkout <branch>`, then `gh stack sync`. Read `gh stack view --short` and
  `git log` to see where things stand. If the caller passed review feedback or answers with the
  brief, work from those.
- **On top of another issue:** if the issue says `Blocked by #M` and #M's work isn't merged
  yet, build on it: `gh stack checkout <#M's top branch or PR>`, then
  `gh stack add issue-N-<slug>`. The stack then spans both issues.
- **Fresh start:** `gh stack init issue-N-<slug>`. It branches from the default branch.

## 3. Build

- Don't ask for plan approval. The user reviews the result, not a plan.
- Ask only about **one-way doors**: choices that are expensive to undo once merged, where the
  brief and the design don't decide it. A data shape stored files will depend on is one. Decide
  everything else yourself, and say what you chose in the commit message.
- Where an acceptance criterion can be tested in code, write that test first, then implement.
- Keep the diff to what the criteria need. List follow-ups in the commit message instead of
  doing them.
- Before changing an area, read its nearest doc: its `README.md`, or the `//!` or header comment
  of the file. If you change a contract, a rule or a decision it describes, update that doc in
  the same commit (see "Docs live next to the code" in `AGENTS.md`).
- If the work is large, split it into layers, one reviewable step each:
  `gh stack add issue-N-<slug>-2`, `-3`, and so on, on top of the first branch. After changing a
  lower layer, restack with `gh stack rebase`. Never rebase onto another branch by hand.

## 4. Verify and gather evidence

- Run `/verify`. Fix the failures your change caused, and run it again. Note pre-existing
  failures in the commit message.
- Gather the **evidence** each acceptance criterion names: test output, screenshots, a recording,
  or sourced answers.
- For UI, take Storybook shots locally:
  `npm run build-storybook && node scripts/storybook-shots.mjs --out shots --only <story>`.
  Look at each image before you count it.

## 5. Commit and submit

**A branch's commit message is its PR description.** `gh stack submit` titles a PR from a
one-commit branch's summary and uses the commit body as the PR body. So before a branch is first
submitted, it holds exactly **one** commit. Squash it if needed:
`git reset --soft <parent branch> && git commit -s`. Restack the layers above it afterwards.

Commit with `git commit -s`. The summary is imperative. The body describes the work, for a
reviewer:

- what changed for the user, and why;
- each acceptance criterion this branch covers, with its status (met, not met, partly) and its
  evidence: a test name, an output excerpt, or a screenshot path;
- decisions, and the alternatives you rejected;
- docs you updated, or why none needed it;
- what's left: follow-ups and pre-existing failures;
- last line: `Closes #N` on the issue's top branch, `Part of #N` on the branches below it.

Then run `gh stack sync`, and then `gh stack submit --auto`. Sync first: submit counts a
branch's commits against the **local** trunk branch, and sync fast-forwards it. With a stale
local `main`, submit sees `main`'s missing commits too, then titles the PR from the branch name
and leaves its body empty. Submit pushes every branch, opens a **draft** PR for each branch
that has none, and links the stack on GitHub. Don't pass `--open`: PRs stay drafts until
they're reviewed.

**Later rounds**, such as review fixes: add ordinary commits to the branch they belong to, then
`gh stack rebase` and `gh stack submit --auto`. Submit doesn't rewrite existing PR descriptions,
and this skill doesn't either.

Report the stack (`gh stack view --short`), the PR URLs, and whether it's waiting on a one-way
door question. If it is, give your recommended answer.
