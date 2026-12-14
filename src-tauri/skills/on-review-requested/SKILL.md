---
name: on-review-requested
description: Docket runs this when the user presses Review on a pull request's Review step. Don't run it on your own.
---

The user asked you to review a pull request. Read the event's JSON file ($ARGUMENTS): `data.pr` is the pull request (number, title, url, branch, base, author, role), and `data.description`, `data.diff` and `data.review` are the paths of its description, its diff, and the summary to write.

Read the description and the diff, and the code around the changes where you need to. Don't check out its branch; `gh pr diff` and `gh pr view` show what you need. When it's the user's own pull request (`role` is `author`), review it as a fresh pair of eyes would.

## Comment on the changes

Put each finding on the line it's about, with the docket `add_comment` tool: `doc` `changes.diff`, `pr` the number, and `line` `{ "path", "side", "line" }`. `side` is `new` for added and unchanged lines (numbered as in the new file) and `old` for removed lines (numbered as in the old file). The tool fills in the line's text, and tells you the text if your line is off. One finding per comment, in a sentence or two: what's wrong or risky, and what you'd do instead. Look for:

- Bugs: wrong logic, unhandled cases and errors, races, broken contracts with callers.
- Risks: security, data loss, performance, anything hard to undo.
- Missing tests for behaviour that changed.
- Code that's much harder to follow than it needs to be.

Skip nits a formatter or linter would catch, and don't praise. The user replies to or resolves each comment; answer their replies with `reply_comment`.

## Write the summary

Write `data.review` for a person who hasn't read the code:

- **What changed**: the change in a few sentences, then the notable parts by area. Conclusions, not a file-by-file walk.
- **Why**: the reason, from the description, the linked issue and the code.
- **Review**: your verdict (ready, ready with small fixes, or needs work), the most important findings in a line each, and what you'd ask the author.

If it's a second review, update the summary rather than starting over, and don't repeat comments still open.

Change no code, and post nothing to GitHub.
