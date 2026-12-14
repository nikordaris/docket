---
name: on-summary-requested
description: Docket runs this when the user presses Summarize on a pull request's Review step. Don't run it on your own.
---

The user pressed Summarize on a pull request. Read the event's JSON file ($ARGUMENTS): `data.pr` is the pull request (number, branch, base, author, role), and `data.description`, `data.diff` and `data.review` are the paths of its description, its diff and the review summary to write.

Read the description and the diff, and the code around the changes where you need to, then write the review summary to the `data.review` path, for the user to read and comment on:

- **What changed**: the change in a few sentences, then the notable parts by area. Conclusions, not a file-by-file walk.
- **Why**: the reason, from the description, the linked issue and the code.
- **Risks**: what could break, what isn't covered by tests, and anything surprising.
- **Questions**: what you would ask the author.

If you're the pull request's author (`role` is `author`), check out its branch first (`gh pr checkout <number>`), and keep the summary true as you change the code later. Otherwise change no code. Don't post anything to GitHub.
