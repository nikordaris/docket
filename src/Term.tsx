/** One xterm.js terminal. Serves chat, shell and the read-only session view.
 *
 * - Default: a backend pseudo-terminal (`pty_spawn`). Typing goes to it, and the panel's size
 *   sets its grid.
 * - `watch`: a read-only view of a Claude session (`observe_start`, herdr-core's observer). It
 *   ignores typing and never resizes the session: it draws at the session's own grid, which
 *   follows whoever drives the session, and scrolls when the panel is smaller. */
import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api, type ObserveEvent, type TermSpec } from "./lib/api";

export function Term({ spec, onExit, watch = false }: { spec: TermSpec; onExit?: () => void; watch?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  const key = JSON.stringify(spec);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({
      fontFamily: '"SF Mono", Menlo, monospace',
      fontSize: 12,
      cursorBlink: !watch,
      disableStdin: watch,
      allowProposedApi: true,
      theme: { background: "#14161a", foreground: "#d8dbe0" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();
    if (watch) return watchSession(term, JSON.parse(key), () => exitRef.current?.());
    let id: number | null = null;
    let disposed = false;
    const unlisten = listen<number>("pty-exit", (e) => {
      if (e.payload === id) exitRef.current?.();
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

function watchSession(term: Terminal, spec: TermSpec, onEnd: () => void) {
  let id: number | null = null;
  let disposed = false;
  api
    .observeStart(spec, term.cols, term.rows, (e) => !disposed && applyObserved(term, e, onEnd))
    .then((oid) => {
      if (disposed) api.observeStop(oid);
      else id = oid;
    })
    .catch((e) => term.write(`\r\n\x1b[31m${String(e)}\x1b[0m\r\n`));
  return () => {
    disposed = true;
    if (id !== null) api.observeStop(id);
    term.dispose();
  };
}
