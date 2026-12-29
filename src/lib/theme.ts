/** The app's light/dark appearance, for what CSS can't reach (xterm.js, CodeMirror).
 *
 * The appearance is the system's, as in App.css (`prefers-color-scheme`). */
import { useEffect, useState } from "react";
import type { ITheme } from "@xterm/xterm";

export const ANSI_NAMES = [
  "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
  "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite",
] as const;

/** Dark uses xterm.js's own ANSI colours. */
const DARK: ITheme = { background: "#14161a", foreground: "#d8dbe0" };

/** Every ANSI colour reads on white. The whites are dark greys, because programs set up for a dark
 * terminal (Claude Code's `dark-ansi` theme) write their main text in them. */
const LIGHT: ITheme = {
  background: "#ffffff",
  foreground: "#1d2127",
  cursor: "#1d2127",
  cursorAccent: "#ffffff",
  selectionBackground: "#b6d0fb",
  black: "#1d2127",
  red: "#c62828",
  green: "#116329",
  yellow: "#855000",
  blue: "#0550ae",
  magenta: "#8250df",
  cyan: "#0f6674",
  white: "#4b525d",
  brightBlack: "#6b7380",
  brightRed: "#cf222e",
  brightGreen: "#1a7f37",
  brightYellow: "#9a6700",
  brightBlue: "#2563d9",
  brightMagenta: "#9340c9",
  brightCyan: "#147a8a",
  brightWhite: "#1d2127",
};

/** The terminals' colours. The backgrounds are also `--term` in App.css, which fills the padding
 * around the grid: change them together. */
export const termTheme = (dark: boolean): ITheme => (dark ? DARK : LIGHT);

const isDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;

/** Whether the app is dark now; re-renders when that changes. */
export function useDark(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const on = () => setDark(isDark());
    mq?.addEventListener("change", on);
    return () => mq?.removeEventListener("change", on);
  }, []);
  return dark;
}
