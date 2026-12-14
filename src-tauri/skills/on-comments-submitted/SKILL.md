---
name: on-comments-submitted
description: Docket runs this when the user submits their comments on a pull request's review summary or changes. Don't run it on your own.
---

The user submitted comments on a pull request in Docket. Read the event's JSON file ($ARGUMENTS):

- `data.action`: what they chose: `comment`, `approve`, `request_changes` or `ask_agent` (they're reviewing), `send_to_agent` or `comment_on_pr` (they wrote it).
- `data.posts`: whether to post to GitHub (true) or answer the threads yourself (false).
- `data.body`: their overall message, if any.
- `data.pr`: the pull request (number, url, branch, role).
- `data.threads`: each thread's `id`, `doc` (`review.md`, your summary, or `changes.diff`, the diff), `quote` (the passage, or the line's text), for diff threads `path`, `side` (`RIGHT` for new lines, `LEFT` for removed ones) and `line`, and its `messages`; `new: true` marks the ones just submitted.

## Posting (`data.posts` is true)

Post one review on the pull request, then record it:

1. Write the review to a temporary JSON file and post it with `gh api repos/<owner>/<repo>/pulls/<number>/reviews --method POST --input <file>` (the repo is in `data.pr.url`). The review:
   - `event`: `APPROVE` for approve, `REQUEST_CHANGES` for request_changes, `COMMENT` otherwise.
   - `comments`: one per diff thread: `{ "path", "line", "side", "body" }`, the body being the thread's new messages.
   - `body`: `data.body`, then each summary thread as a `> quote` line followed by its new messages.
2. Call the docket `mark_posted` tool with the ids of the threads you posted and the review's `html_url`.

Post the user's words as they wrote them. Don't add your own, and don't reply in the threads. If posting fails, reply in one thread with the error instead.

## Answering (`data.posts` is false)

Reply to each thread with the docket `reply_comment` tool, even when you change nothing. Treat `data.body` as a note on all of them.

- **The build session** (Send to Claude, on the user's own pull request): check out its branch first (`gh pr checkout <number>`), change the code only where you agree or the user asks, push, and keep `review.md` true.
- **The review session** (Ask Claude): explain, check the code, or say what you'd ask the author (or, on the user's own pull request, what you'd change). Change no code, and post nothing to GitHub.
