/** The item's running Claude sessions as a tree: its worker at the root and the sessions the worker
 * runs under it. It opens from the Claude panel's Sessions switcher ([`SessionsMenu`]). Picking one
 * shows it in the panel; the one the panel shows is marked. The tree comes from `sessionTree`
 * (`lib/panel.ts`). */
import { useEffect, useRef, useState } from "react";
import type { AgentState, Item } from "./lib/api";
import { sameTarget, sessionTree, type PanelTarget, type SessionNode } from "./lib/panel";

const STATUS: Record<AgentState["status"], string> = {
  working: "working",
  blocked: "waiting on you",
  idle: "idle",
  done: "idle",
  unknown: "not running",
};

export function SessionTree({
  item,
  states,
  shown,
  onShow,
}: {
  item: Item;
  states: AgentState[];
  /** What the Claude panel shows now. */
  shown: PanelTarget;
  onShow: (t: PanelTarget) => void;
}) {
  const tree = sessionTree(states, item);
  if (!tree)
    return (
      <div className="session-tree empty">
        <p className="muted">No Claude session is running for this item.</p>
        <button onClick={() => onShow({ kind: "worker", slug: item.slug })}>Open the session in the Claude panel</button>
      </div>
    );
  const node = (n: SessionNode) => {
    const on = sameTarget(n.target, shown);
    return (
      <li key={n.agent || n.label}>
        <button
          className={`session-node ${on ? "on" : ""}`}
          aria-current={on ? "true" : undefined}
          onClick={() => onShow(n.target)}
          title={on ? "Shown in the Claude panel" : "Show in the Claude panel"}
        >
          <span className={`dot ${n.status === "working" ? "busy pulse" : n.status === "blocked" ? "err" : n.status === "unknown" ? "" : "ok"}`} />
          <span className="session-label">{n.label}</span>
          {n.reason && (
            <span className="session-reason" title={n.reason}>
              {n.reason}
            </span>
          )}
          <span className="session-status muted">{STATUS[n.status]}</span>
        </button>
        {n.children.length > 0 && <ul>{n.children.map(node)}</ul>}
      </li>
    );
  };
  return (
    <nav className="session-tree" aria-label="The item's sessions">
      <ul>{node(tree)}</ul>
    </nav>
  );
}

/** Every running session under `n`, itself included. */
function count(n: SessionNode): number {
  return (n.status === "unknown" ? 0 : 1) + n.children.reduce((a, c) => a + count(c), 0);
}

/** The Claude panel's Sessions switcher: how many of the item's sessions run, and the tree of them to
 * pick from. Picking one shows it in the panel and closes the list. */
export function SessionsMenu(props: { item: Item; states: AgentState[]; shown: PanelTarget; onShow: (t: PanelTarget) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const tree = sessionTree(props.states, props.item);
  const n = tree ? count(tree) : 0;
  const waiting = tree ? [tree, ...tree.children].some((x) => x.status === "blocked") : false;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="sessions-menu" ref={box}>
      <button className={`link ${open ? "on" : ""}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} title="The item's Claude sessions">
        {waiting && <span className="dot err" aria-label="A session is waiting on you" />}
        Sessions{n ? ` (${n})` : ""}
      </button>
      {open && (
        <div className="sessions-pop">
          <SessionTree
            item={props.item}
            states={props.states}
            shown={props.shown}
            onShow={(t) => {
              props.onShow(t);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
