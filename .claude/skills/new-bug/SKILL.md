---
name: new-bug
description: Turn a report of something broken in Docket into a GitHub bug issue that describes the problem in product terms. It covers what the person did, what they expected and what happened, how to reproduce it, its impact, and how to check that it's fixed. It doesn't guess at the fix in code.
argument-hint: <what went wrong>
disable-model-invocation: true
---

# New bug: $ARGUMENTS

A bug report describes what the person saw, so anyone can reproduce it and anyone can check the
fix. Write it from the person's side, in Docket's terms (item, docket, orchestrator, coordinator,
worker). Don't diagnose or prescribe the fix: no files, functions or suspected causes. If you
found where it breaks, keep that for `/work-issue`. The issue only says what's wrong.

## 1. Pin it down

- Get the facts from the report or the user:
  - what they did;
  - what they expected;
  - what happened instead;
  - when it started, if they know.
- Try to reproduce it in `npm run dev` or on the Storybook fake backend, if that's practical.
  Say whether you reproduced it.
- Look for duplicates: `gh issue list --state all --label bug --search "<keywords>"`.

## 2. Draft

Use these sections:

- **What happened:** one or two sentences, from the person's point of view.
- **Steps to reproduce:** a numbered list from a clear starting point, small enough that
  someone else can follow it.
- **Expected:** what should have happened.
- **Actual:** what happened instead, including any error text exactly as shown.
- **Evidence:** screenshots, recordings or log excerpts that show it. Mark it "Not reproduced"
  if you couldn't reproduce it.
- **Impact:** who hits it, how often, and what it blocks. Say if there's a workaround.
- **Environment:** the Docket commit or version, the macOS version, and the Herdr version
  (`herdr --version`). Say whether it was dev (`npm run dev`) or the installed app.
- **Fixed when:** a checklist of behaviors someone can check in the app. Each names its
  evidence. Always include the reproduction steps giving the expected result, and a test that
  keeps it from coming back.

## 3. Confirm

Show the title, body and milestone (**MVP** unless it only affects v1 work: platforms,
packaging, distribution). Ask only questions that change the reproduction steps or the
**Fixed when** list. Don't create anything until the user confirms.

## 4. Create

- Run `gh issue create --title "<title>" --body-file <file> --label bug --milestone "<MVP|v1>"`.
- It lands in Backlog. Leave it there: moving it to Todo is the user's call.

Report the issue URL. If it blocks other work, say which, and suggest where it belongs on the
board.
