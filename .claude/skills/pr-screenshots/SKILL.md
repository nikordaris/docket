---
name: pr-screenshots
description: Show what a Docket PR looks like, e.g. "screenshot this PR", "show me what this looks like", "what does the new X look like?". Adds or updates Storybook stories on the fake backend, checks the screenshots, and points to the PR's preview and before/after comment.
---

# Screenshots of a Docket PR

Docket's UI is demoed in Storybook on a fake backend (`src/mocks/`, see its README). CI publishes each PR's
Storybook to `https://nikordaris.github.io/docket/pr-<N>/` and keeps a sticky PR comment (`<!-- storybook-preview -->`)
with before/after screenshots of every story that changed. Your job is to make sure the change *has* a
story that shows it, and that the shots look right.

1. **Find the screens.** Read the PR diff (`gh pr diff <n>`) and decide which screens it changes.
2. **Story coverage.** Reuse a story in `src/App.stories.tsx` ("Screens") or a component's
   `*.stories.tsx`, or add one.
   - Use `parameters.demo` to set fixture overrides, localStorage layout and transcripts.
   - Add a `play` function that clicks to the right state.
   - If the change adds an `api` command, add its handler to `src/mocks/backend.ts`. `tsc` fails until you do.
   - Script Claude with the `src/mocks/term.ts` helpers. A tool call's `effect` should change the fake
     state the way the real MCP tool would.
3. **Shoot locally.** Run `npm ci` if `node_modules` is missing. Then run
   `npm run build-storybook && node scripts/storybook-shots.mjs --out shots --only <story-id-part>`.
   - If no Chromium is found, run `npx playwright install chromium-headless-shell` or set `PW_CHROME`.
   - A non-zero exit means a story threw, logged an error or hit an unmocked command. Fix that first.
4. **Look at every image** (Read the PNGs in `shots/`) before sharing. Retake if anything is off:
   blank panels, cut-off text, the wrong state or a terminal still mid-transcript.
5. **Push** the stories with the PR. Once CI's `storybook-preview` job is done, reply with the comment
   link (`gh pr view <n> --comments`) and the preview URL, plus one line per relevant shot. Say plainly
   that the backend and the Claude transcripts are fake.

Never run the real app or touch `~/.docket` for this, and post nowhere except the PR (CI posts the comment).
