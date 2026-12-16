---
name: new-issue
description: Turn a rough idea into a well-specified Docket GitHub issue, with the outcome, acceptance criteria, likely files, what it's blocked by, and its milestone.
argument-hint: <rough idea>
disable-model-invocation: true
---

# New issue: $ARGUMENTS

The issue body is the prompt a later `/work-issue` run gets, so make it complete enough to work
from without asking.

1. **Research.**
   - Find the code involved with `rg` and `fd`, and name real files.
   - Read the section of `docs/design.md` this touches.
   - Look for duplicates: `gh issue list --state all --search "<keywords>"`.
2. **Draft.** Write these sections:
   - **Outcome:** what changes for the person using Docket.
   - **Acceptance criteria:** a checklist of statements someone can check.
   - **Likely files**
   - **Out of scope**
   - **Spec:** a link to the `docs/design.md` section, if there is one.
   - A `Blocked by #N` line, if another issue must land first.

   For a bug, also give the steps to reproduce, and what you expected versus what happened. If
   the work looks bigger than a few days, propose splitting it into separate issues. Never make
   a tracking issue that lists the others.
3. **Confirm.** Show the title, body, labels and milestone (**MVP** or **v1**). Ask only
   questions whose answers would change the acceptance criteria. Don't create anything until the
   user confirms.
4. **Create.**
   - Use only labels that exist (`gh label list`).
   - Run `gh issue create --title "<title>" --body-file <file> --milestone "<MVP|v1>" [--label <l>]`.
   - It lands in Backlog. Leave it there: moving it to Todo is the user's call.

Report the issue URL. If it belongs somewhere other than the bottom of the Backlog, say where.
