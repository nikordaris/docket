/** Back/forward history across contexts (Docket, items) and their tabs. Pure. */

/** Where you were: a context (`docket` or `item:<slug>`) and the tab shown in it. */
export type Nav = { ctx: string; tab: string };
export type History = { list: Nav[]; at: number };

export const MAX_HISTORY = 100;

export const sameNav = (a: Nav | undefined, b: Nav) => !!a && a.ctx === b.ctx && a.tab === b.tab;

export const start = (n: Nav): History => ({ list: [n], at: 0 });

export const current = (h: History): Nav => h.list[h.at];

/** Go to `n`: drops anything forward of here, like a browser. Repeating where you are does nothing. */
export function visit(h: History, n: Nav, max = MAX_HISTORY): History {
  if (sameNav(current(h), n)) return h;
  const list = [...h.list.slice(0, h.at + 1), n].slice(-max);
  return { list, at: list.length - 1 };
}

/** Swap where you are for `n`, e.g. when a tab that's gone falls back to the default one. */
export function replace(h: History, n: Nav): History {
  if (sameNav(current(h), n)) return h;
  const list = [...h.list];
  list[h.at] = n;
  return { list, at: h.at };
}

export const canBack = (h: History) => h.at > 0;
export const canForward = (h: History) => h.at < h.list.length - 1;
export const back = (h: History): History => (canBack(h) ? { ...h, at: h.at - 1 } : h);
export const forward = (h: History): History => (canForward(h) ? { ...h, at: h.at + 1 } : h);
