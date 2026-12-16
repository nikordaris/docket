---
name: new-issue
description: Turn a rough idea into a Docket GitHub issue written the way a PM would write it, as the design doc's brief. It covers the intent, the context, and acceptance criteria a person can check in the app, plus the evidence for each criterion. It doesn't say how to build it in code.
argument-hint: <rough idea>
disable-model-invocation: true
---

# New issue: $ARGUMENTS

An issue is a **brief** in the sense of `docs/design.md`: it says what the product should do and
why, and leaves the how to whoever builds it. Write it as a product manager would. Say what the
person using Docket should be able to do, and how anyone could check that it works. Don't
prescribe code: no files, functions, data structures or libraries. Leave out implementation steps
too. `/work-issue` finds the code and makes those choices.

## 1. Understand the ask

- Read the parts of `docs/design.md` the idea touches, and use its terms: item, docket, docket
  orchestrator, item coordinator, worker, criterion, evidence.
- Find out how Docket behaves today in this area. Read the code or the stories if you need to,
  but describe it in the issue as behavior, not code.
- Look for duplicates or overlaps: `gh issue list --state all --search "<keywords>"`.

## 2. Draft

Use these sections:

- **Intent:** the problem or need, and who has it. One short paragraph on why this matters.
- **Context:** what Docket does today here, and a link to the `docs/design.md` section, if
  there is one.
- **Outcome:** what the person can do once this ships, in a sentence or two.
- **Acceptance criteria:** a checklist. Each criterion:
  - Describes a behavior someone can check in the app, or a question to answer with gathered
    evidence.
  - Reads as observable: "When I submit a brief, I see the worker plan before any worker
    starts", not "Add a `submitBrief` command."
  - Names the **evidence** that would show it's met: a screenshot, a recording, test output, or
    an answer with sources.
- **Out of scope:** what this deliberately doesn't do.
- **Blocked by #N:** only if another issue's outcome must exist first.

For a bug, describe what the person did, what they expected, and what happened instead.

Split by outcome, not by layer. Each issue should deliver something a person can see or check, so
"backend for X" and "UI for X" are one issue. If the issue is too big, split it into smaller
outcomes. Never make a tracking issue that lists the others.

## 3. Confirm

Show the title, body and milestone (**MVP** for a working product on macOS, **v1** for
platforms, packaging and distribution). Ask only questions whose answers would change the
acceptance criteria. Don't create anything until the user confirms.

## 4. Create

- Run `gh issue create --title "<title>" --body-file <file> --milestone "<MVP|v1>"`. Use only
  labels that exist (`gh label list`).
- It lands in Backlog. Leave it there: moving it to Todo is the user's call.

Report the issue URL. If it belongs somewhere other than the bottom of the Backlog, say where.
