import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api, type TermSpec } from "./lib/api";

/** One xterm.js terminal on a backend pseudo-terminal. Serves both chat and shell. */
export function Term({ spec, onExit }: { spec: TermSpec; onExit?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  const key = JSON.stringify(spec);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({
      fontFamily: '"SF Mono", Menlo, monospace',
      fontSize: 12,
      cursorBlink: true,
      allowProposedApi: true,
      theme: { background: "#14161a", foreground: "#d8dbe0" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();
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
  }, [key]);

  return <div className="term" ref={host} />;
}
