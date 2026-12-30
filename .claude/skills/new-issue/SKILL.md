---
name: new-issue
description: Turn a rough idea into a Docket GitHub issue written the way a PM would write it, as the design doc's brief. It covers the intent, context that points to the docs owning the area, and acceptance criteria a person can check, each with the evidence that shows it. It doesn't say how to build it in code.
argument-hint: <rough idea>
disable-model-invocation: true
---

# New issue: $ARGUMENTS

An issue is a **brief** in the sense of `docs/design.md`: it says what the product should do and
why, and leaves the how to whoever builds it. Write it as a product manager would. Say what the
person using Docket should be able to do, and how anyone could check that it works.

Don't prescribe the implementation: no files to change, functions, data structures, libraries or
steps. The session that builds it finds the code and makes those choices. Pointing to the docs
that describe an area is different, and the Context section should do it.

This skill holds no product facts. Take each from the doc that owns it, so the issue follows the
docs when they change:

- **Terms and the model:** `docs/design.md`. Use its words, from the section the idea touches.
- **Scope, milestones and the board:** `AGENTS.md` (the scope rule, and "Issues and board").
- **How Docket behaves today:** the docs next to the code, which are the nearest `README.md` or a
  module's header comment (see "Docs live next to the code" in `AGENTS.md`).

## 1. Understand the ask

- Read the `docs/design.md` section the idea touches.
- Find out how Docket behaves today in this area. Read the nearest `README.md` or module
  header first, and the code or the stories only if that isn't enough. Describe it in the issue
  as behavior, not code.
- Look for duplicates or overlaps: `gh issue list --state all --search "<keywords>"`.

## 2. Draft

Use these sections:

- **Intent:** the problem or need, and who has it. One short paragraph on why this matters.
- **Context:** what Docket does today here, in a few lines of behavior. Then links, as pointers
  for whoever plans the work: the `docs/design.md` section, and the docs next to the code that
  own the area. Present them as "read this to understand the area", never "change this".
- **Outcome:** what the person can do once this ships, in a sentence or two.
- **Acceptance criteria:** a checklist. Each criterion:
  - Describes a behavior someone can check, or a question to answer with gathered evidence.
  - Reads as observable behavior, not an implementation step: "When I do X, I see Y", not
    "Add a function that does X."
  - Names the **evidence** that would show it's met, in a form Docket can collect: a screenshot
    or Storybook story, a test (by name), a code link, a PR link, a recording, or an answer with
    sources.
- **Out of scope:** what this deliberately doesn't do.
- **Blocked by #N:** only if another issue's outcome must exist first.

For something broken, use `/new-bug` instead.

Split by outcome, not by layer. Each issue should deliver something a person can see or check, so
"backend for X" and "UI for X" are one issue. If the issue is too big, split it into smaller
outcomes. Never make a tracking issue that lists the others.

## 3. Confirm

Pick the milestone by the scope rule in `AGENTS.md`. The milestones that exist are listed by
`gh api repos/nikordaris/docket/milestones --jq '.[].title'`.

Show the title, body and milestone. Ask only questions whose answers would change the acceptance
criteria. Don't create anything until the user confirms.

## 4. Create

- Run `gh issue create --title "<title>" --body-file <file> --milestone "<milestone>"`. Use only
  labels that exist (`gh label list`).
- Leave its status as it lands. "Issues and board" in `AGENTS.md` says who moves it.

Report the issue URL. If it belongs somewhere other than the bottom of the board, say where.
