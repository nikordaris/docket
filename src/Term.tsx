/** One xterm.js terminal. Serves chat, shell and the read-only session view.
 *
 * - Default: a backend pseudo-terminal (`pty_spawn`). Typing goes to it, and the panel's size
 *   sets its grid.
 * - `watch`: a read-only view of a Claude session (`observe_start`, herdr-core's observer). It
 *   ignores typing and never resizes the session: it draws at the session's own grid, which
 *   follows whoever drives the session, and scrolls when the panel is smaller. It keeps Claude's
 *   cursor row in view, which is where Claude ends what it draws (a permission dialog, or its
 *   prompt), so a question at the bottom of a tall grid isn't hidden below the panel. Scrolling
 *   the cursor out of view yourself stops that until you scroll it back.
 *
 * Colours follow the app's light/dark appearance (`termTheme`). A change recolours the open
 * terminal in place; it must not re-run the effect that starts it, which would end the shell.
 * Programs still pick their own text colours, perhaps for the other appearance, so xterm.js
 * adjusts any that are too close to their background. */
import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api, type ObserveEvent, type TermSpec } from "./lib/api";
import { termTheme, useDark } from "./lib/theme";

export function Term({ spec, onExit, watch = false }: { spec: TermSpec; onExit?: () => void; watch?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  const key = JSON.stringify(spec);
  const dark = useDark();
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const open = useRef<Terminal | null>(null);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({
      fontFamily: '"SF Mono", Menlo, monospace',
      fontSize: 12,
      cursorBlink: !watch,
      disableStdin: watch,
      allowProposedApi: true,
      theme: termTheme(darkRef.current),
      minimumContrastRatio: 4.5,
    });
    open.current = term;
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();
    if (watch) return watchSession(term, el, JSON.parse(key), () => exitRef.current?.());
    let id: number | null = null;
    let disposed = false;
    const unlisten = listen<number>("pty-exit", (e) => {
      // Not once replaced: a restarted session's new view mustn't hear the old one end.
      if (e.payload === id && !disposed) exitRef.current?.();
    });
    api
      .ptySpawn(JSON.parse(key), term.cols, term.rows, (s) => term.write(s))
      .then((pid) => {
        if (disposed) api.ptyKill(pid);
        else id = pid;
      })
      .catch((e) => term.write(`\r\n\x1b[31m${String(e)}\x1b[0m\r\n`));
    const data = term.onData((d) => id !== null && api.ptyWrite(id, d));
    const ro = new ResizeObserver(() => {
      if (!el.offsetWidth || !el.offsetHeight) return;
      fit.fit();
      if (id !== null) api.ptyResize(id, term.cols, term.rows);
    });
    ro.observe(el);
    return () => {
      disposed = true;
      ro.disconnect();
      data.dispose();
      unlisten.then((u) => u());
      if (id !== null) api.ptyKill(id);
      term.dispose();
    };
  }, [key, watch]);

  useEffect(() => {
    if (open.current) open.current.options.theme = termTheme(dark);
  }, [dark]);

  return <div className={watch ? "term watch" : "term"} ref={host} />;
}

/** Applies one observer event to `term`. */
export function applyObserved(term: Pick<Terminal, "resize" | "write" | "reset">, e: ObserveEvent, onEnd: () => void) {
  switch (e.type) {
    case "size":
      if (e.cols > 0 && e.rows > 0) term.resize(e.cols, e.rows);
      break;
    case "data":
      term.write(e.data);
      break;
    case "reset":
      term.reset();
      break;
    case "end":
      onEnd();
      break;
  }
}

type Scroller = { scrollTop: number; clientHeight: number; scrollHeight: number };

/** The `scrollTop` that brings grid row `row` (of `rows`) into view, or null if it's in view. */
export function scrollToRow(view: Scroller, row: number, rows: number): number | null {
  const rowH = view.scrollHeight / rows;
  const top = row * rowH;
  const bottom = top + rowH;
  if (top >= view.scrollTop && bottom <= view.scrollTop + view.clientHeight) return null;
  // The row at the bottom of the panel, with what led up to it above.
  return Math.max(0, Math.min(bottom - view.clientHeight + rowH, view.scrollHeight - view.clientHeight));
}

/** Keep the cursor row of `term` in view in the scroller `el`, unless the user scrolls it away. */
function followCursor(term: Terminal, el: HTMLElement) {
  let follow = true;
  let ours = false;
  const target = () => scrollToRow(el, term.buffer.active.cursorY, term.rows);
  const onScroll = () => {
    if (ours) ours = false;
    else follow = target() === null;
  };
  el.addEventListener("scroll", onScroll);
  const render = term.onRender(() => {
    const top = follow ? target() : null;
    if (top !== null && top !== el.scrollTop) {
      ours = true;
      el.scrollTop = top;
    }
  });
  return () => {
    el.removeEventListener("scroll", onScroll);
    render.dispose();
  };
}

function watchSession(term: Terminal, el: HTMLElement, spec: TermSpec, onEnd: () => void) {
  let id: number | null = null;
  let disposed = false;
  const unfollow = followCursor(term, el);
  api
    .observeStart(spec, term.cols, term.rows, (e) => !disposed && applyObserved(term, e, onEnd))
    .then((oid) => {
      if (disposed) api.observeStop(oid);
      else id = oid;
    })
    .catch((e) => term.write(`\r\n\x1b[31m${String(e)}\x1b[0m\r\n`));
  return () => {
    disposed = true;
    unfollow();
    if (id !== null) api.observeStop(id);
    term.dispose();
  };
}
