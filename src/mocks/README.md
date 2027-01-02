# Storybook's fake backend

Storybook (`npm run storybook`, published at <https://nikordaris.github.io/docket/>) renders the real React app
with Tauri's IPC mocked, so it runs in a plain browser with no Rust backend, Herdr or Claude.

- `fixtures.ts`: the fake Docket that `defaultState()` returns. It has three dockets in two of its workspaces, items in every
  status, dockets that are healthy, paused and failing, workspaces (a repo, a plain folder, a missing folder), plugins and a small file
  tree with the default agents and a workspace's rules. Item docs (`flows`, with each doc's `versions`): Checkout is being built (its plan
  approved and running, what was built so far, a question from Claude), "Rate-limit the public search
  endpoint" is being planned (a plan doc with your thread, tasks waiting for approval), and the rest have no doc yet. `agents` says what each Claude session is doing. `code` is where each item's branch and pull requests stand (Checkout's branch isn't pushed yet); `codeState` and `pullRequest` make more for stories. `update` is the app's own update (none by default). `syncs` scripts what syncing a docket does (how long it takes, with `Infinity` for never, what it reports, or its error). `trust` is whether Claude trusts the Docket folder (trusted by default; untrusted shows the trust step in the Claude panel). It also has mutators
  (`setStatus`, `addTags`, `slugOf`) for stories and transcripts.
- `backend.ts`: `installBackend(state, { transcripts })` answers every command in `src/lib/api.ts`
  from the state, along with the fs, dialog and opener plugin commands the UI uses.
  - `handlers` is typed against `api`, so a new command without a mock fails `tsc`.
  - Anything unmocked throws and lands in `window.__shots.errors`, which fails the screenshot run.
  - Writes change the state and emit `items-changed` or `dockets-changed`, as the
    real backend does.
  - The IPC mock is installed once and stays; each story swaps the handler behind it. Don't call
    `clearMocks` in a story's cleanup: Storybook cleans up before it unmounts the old story, which
    then throws `transformCallback is not a function`.
- `term.ts`: terminals play scripted transcripts instead of running a pty. A watched session
  (`observe_start`) plays the same transcript at the panel's size, or at the grid `grids` gives
  for its key (a session a bigger terminal drove last).
  - Helpers that look like Claude Code: `welcome`, `you`, `say`, `toolCall`, `result`, `approval`,
    `prompt`, `trustDialog`, plus `shell` for a zsh prompt.
  - A step's `effect` changes the state as the tool call would, then emits the event.
  - Transcripts are keyed by terminal: `agent:dk-orchestrator`,
    `chat:<slug>` (the item's session), `shell:<slug>`, `docket-shell:<docket>`, `home`, `settings-shell`, `trust`
    (Claude in the Docket folder, for its trust dialog).

## Writing a story

Stories configure the backend with `parameters.demo` (read by `.storybook/preview.tsx`):

```tsx
export const MyChange: Story = {
  parameters: {
    demo: {
      state: (s) => setStatus(s, slugOf(s, "Dark mode"), "todo"),            // change the fixtures
      storage: { "docket.docket": "web-app", "docket.files": "1" },          // localStorage: layout, docket
      transcripts: (s) => ({ "agent:dk-orchestrator": [welcome(), you("…"), prompt()] }),
      grids: (s) => ({ [`chat:${slugOf(s, "Dark mode")}`]: { cols: 200, rows: 120 } }), // optional
    },
  },
  play: async ({ canvasElement }) => { /* click to the screen you want */ },
};
```

The full app is in `src/App.stories.tsx` ("Screens"). Components are in `*.stories.tsx` next to them.

## Screenshots

```bash
npm run build-storybook
node scripts/storybook-shots.mjs --out shots                    # every story, light and dark
node scripts/storybook-shots.mjs --out shots --only screens-app # only some
```

A screenshot waits until every scripted transcript has played and the play function has finished. A
story fails if it throws, logs an error or hits an unmocked command. In CI, PRs get these shots diffed
against `main` in a sticky comment (see `.github/workflows/ci.yml`).
