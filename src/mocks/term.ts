/** Scripted terminals for Storybook: Claude Code transcripts (and plain shells) played into xterm.js
 * through the mock `pty_spawn`. A step can change the fake state and emit an event, so the UI
 * updates as it would after a real backend write. */
import type { TermSpec } from "../lib/api";
import type { State } from "./fixtures";

const ESC = "\x1b[";
const c = (code: string, s: string) => `${ESC}${code}m${s}${ESC}0m`;
const bold = (s: string) => c("1", s);
const orange = (s: string) => c("38;5;209", s);
const green = (s: string) => c("32", s);
const red = (s: string) => c("31", s);
const grey = (s: string) => c("38;5;245", s);
const nl = (s: string) => s.replace(/\n/g, "\r\n");
/** Visible width: without colour codes. */
// eslint-disable-next-line no-control-regex
const width = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
/** One line of an orange box `w` wide. */
const boxRow = (w: number, s: string) => `${orange("│")} ${s}${" ".repeat(Math.max(0, w - 3 - width(s)))}${orange("│")}\n`;

/** One write into the terminal, after `delay` ms. `effect` runs once it's shown. */
export interface Step {
  out: string;
  delay?: number;
  effect?: (s: State) => void | Promise<void>;
}
export type Transcript = Step[];
/** Transcripts by terminal: see `termKey`. Unlisted terminals get `idleShell`, or Claude's welcome. */
export type Transcripts = Record<string, Transcript>;

/** `agent:<name>`, `chat:<slug>`, `shell:<slug>`, `home`, `settings-shell`, `docket-shell:<name>` or
 * `trust` (Claude in the Docket folder, for its trust dialog). */
export function termKey(t: TermSpec): string {
  switch (t.kind) {
    case "agent":
      return `agent:${t.agent}`;
    case "chat":
      return `chat:${t.slug}`;
    case "shell":
      return `${t.kind}:${t.slug}`;
    case "docket-shell":
      return `docket-shell:${t.name}`;
    default:
      return t.kind;
  }
}

/** Claude Code's welcome banner. */
export function welcome(cwd = "~/.docket"): Step {
  const w = 54;
  const line = (s: string) => boxRow(w, s);
  return {
    out: nl(
      orange(`╭${"─".repeat(w - 2)}╮`) +
        "\n" +
        line(`${orange("✻")} Welcome to ${bold("Claude Code")}!`) +
        line("") +
        line(grey(`  cwd: ${cwd}`)) +
        orange(`╰${"─".repeat(w - 2)}╯`) +
        "\n\n",
    ),
  };
}

/** What you typed. */
export const you = (text: string, delay = 300): Step => ({ out: nl(`${grey(">")} ${text}\n\n`), delay });
/** Claude's reply text. */
export const say = (text: string, delay = 400): Step => ({ out: nl(`${"⏺"} ${text}\n\n`), delay });
/** A tool call, e.g. `toolCall("mcp__docket__set_status", 'slug: "…", status: "done"')`. */
export const toolCall = (name: string, args = "", effect?: Step["effect"], delay = 400): Step => ({
  out: nl(`${green("⏺")} ${bold(name)}(${args})\n`),
  delay,
  effect,
});
/** A tool's result, under the call. */
export const result = (text: string, delay = 250): Step => ({
  out: nl(
    text
      .split("\n")
      .map((l, i) => `  ${i ? " " : "⎿"}  ${grey(l)}`)
      .join("\n") + "\n\n",
  ),
  delay,
});
/** A permission prompt for a tool that asks first. */
export const approval = (tool: string, args: string, delay = 400): Step => {
  const w = 60;
  const row = (s: string) => boxRow(w, s);
  return {
    out: nl(
      orange(`╭${"─".repeat(w - 2)}╮`) +
        "\n" +
        row(bold("Tool use")) +
        row("") +
        row(`  ${tool}(${args})`) +
        row("") +
        row("Do you want to proceed?") +
        row(`${orange("❯")} 1. Yes`) +
        row("  2. Yes, and don't ask again for this tool") +
        row(`  3. No, and tell Claude what to do differently`) +
        orange(`╰${"─".repeat(w - 2)}╯`) +
        "\n",
    ),
    delay,
  };
};
/** Claude Code's dialog asking whether to trust the folder it opened in. */
export const trustDialog = (folder: string, delay = 400): Step => {
  const w = 60;
  const row = (s: string) => boxRow(w, s);
  return {
    out: nl(
      orange(`╭${"─".repeat(w - 2)}╮`) +
        "\n" +
        row(bold("Do you trust the files in this folder?")) +
        row("") +
        row(folder) +
        row("") +
        row(`${orange("❯")} 1. Yes, proceed`) +
        row("  2. No, exit") +
        orange(`╰${"─".repeat(w - 2)}╯`) +
        "\n",
    ),
    delay,
  };
};
/** The empty input box Claude Code waits in. */
export const prompt = (delay = 200): Step => {
  const w = 60;
  return {
    out: nl(`${grey(`╭${"─".repeat(w - 2)}╮`)}\n${grey("│")} > ${" ".repeat(w - 5)}${grey("│")}\n${grey(`╰${"─".repeat(w - 2)}╯`)}\n`),
    delay,
  };
};
/** An error line. */
export const failed = (text: string): Step => ({ out: nl(`${red("⏺")} ${red(text)}\n\n`) });

/** A zsh prompt in `cwd`, with an optional command and its output. */
export const shell = (cwd: string, cmd?: string, output?: string): Step => ({
  out: nl(`${green("demo@docket")} ${c("34", cwd)} %${cmd ? ` ${cmd}\n${output ? `${output}\n` : ""}` : " "}`),
});

/** Progress of every transcript started so far; screenshots wait for `done === total`. */
export interface ShotsProgress {
  total: number;
  done: number;
  errors: string[];
  /** Transcripts the story scripted (by terminal key), and those that have played to the end. */
  expected: string[];
  finished: string[];
}
declare global {
  interface Window {
    __shots?: ShotsProgress;
  }
}
export const progress = (): ShotsProgress => (window.__shots ??= { total: 0, done: 0, errors: [], expected: [], finished: [] });

/** Every scripted transcript has started and played to the end, and nothing else is playing. */
export const allPlayed = (p: ShotsProgress | undefined) =>
  !!p && p.done === p.total && p.expected.every((k) => p.finished.includes(k));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Play terminal `key`'s `steps` into `write`, step by step. `alive` stops it when the terminal is closed. */
export async function play(key: string, steps: Transcript, write: (s: string) => void, state: State, alive: () => boolean) {
  const p = progress();
  p.total++;
  try {
    for (const st of steps) {
      if (st.delay) await sleep(st.delay);
      if (!alive()) return;
      write(st.out);
      if (st.effect) await st.effect(state);
    }
    p.finished.push(key);
  } catch (e) {
    p.errors.push(`transcript: ${String(e)}`);
  } finally {
    p.done++;
  }
}
