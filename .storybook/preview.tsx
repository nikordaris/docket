import type { Preview } from "@storybook/react-vite";
import "../src/App.css";
import { installBackend } from "../src/mocks/backend";
import { NOW, defaultState, type State } from "../src/mocks/fixtures";
import { allPlayed, type Transcripts } from "../src/mocks/term";

// A story chunk that fails to load is usually a page cached from before a publish (Pages caches it
// for 10 minutes): reload once to fetch the current one. The flag stops a truly missing chunk from
// reloading forever.
window.addEventListener("vite:preloadError", (e) => {
  if (sessionStorage.getItem("docket.reloadedForChunk")) return;
  sessionStorage.setItem("docket.reloadedForChunk", "1");
  e.preventDefault();
  location.reload();
});
setTimeout(() => sessionStorage.removeItem("docket.reloadedForChunk"), 10_000);

// Relative times ("2h ago") are measured from a fixed moment, so screenshots don't change by the hour.
Date.now = () => NOW;

/** Per-story setup, read from `parameters.demo`. See src/mocks/README.md. */
export interface DemoParams {
  /** Change the default fake state before the story renders. */
  state?: (s: State) => void;
  /** Terminal transcripts by terminal key (`agent:dk-docket-web-app`, `chat:<slug>`, …). */
  transcripts?: Transcripts | ((s: State) => Transcripts);
  /** A watched session's grid by terminal key (default: the panel's size). */
  grids?: Record<string, { cols: number; rows: number }> | ((s: State) => Record<string, { cols: number; rows: number }>);
  /** localStorage entries, e.g. panel layout (`docket.layout`) or the current docket (`docket.docket`). */
  storage?: Record<string, string>;
}

declare global {
  interface Window {
    /** The story's fake backend state, for play functions. */
    __demo?: State;
    /** Set once the story's play function has finished; scripts/storybook-shots.mjs waits for it. */
    __storyDone?: boolean;
  }
}

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    controls: { disable: true },
    actions: { disable: true },
  },
  async beforeEach({ parameters }) {
    const demo = (parameters.demo ?? {}) as DemoParams;
    const state = defaultState();
    demo.state?.(state);
    localStorage.clear();
    for (const [k, v] of Object.entries(demo.storage ?? {})) localStorage.setItem(k, v);
    window.__shots = { total: 0, done: 0, errors: [], expected: [], finished: [] };
    window.__demo = state;
    window.__storyDone = false;
    const transcripts = typeof demo.transcripts === "function" ? demo.transcripts(state) : demo.transcripts;
    const grids = typeof demo.grids === "function" ? demo.grids(state) : demo.grids;
    return installBackend(state, { transcripts, grids });
  },
  async afterEach() {
    // Wait for the scripted terminals to play out (a Claude panel starts its session after the
    // first render), then let the last render settle.
    const until = performance.now() + 20_000; // Date.now is frozen above.
    while (!allPlayed(window.__shots) && performance.now() < until) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
    window.__storyDone = true;
  },
};

export default preview;
