// A decision on a doc Claude handed you: the plan (approve it, or keep planning) or what was built
// (accept it, or keep building). A split button: the main button names the default choice and
// takes it in one click; the arrow lists every choice, ending with "No, keep …", which sends your
// queued comments (and edits) on the doc as what to change.

import { useState } from "react";

export interface Choice {
  label: string;
  detail: string;
  run: () => Promise<unknown>;
}

export function DecisionButton(props: {
  /** The choices, the default first. */
  choices: Choice[];
  /** "No, keep …": what to change goes with it. Off until there's something to send. */
  keep: Choice & { enabled: boolean; why: string };
  /** The arrow's label, e.g. "Other ways to approve the plan". */
  more: string;
  /** After any choice went through. */
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (c: Choice) => {
    setBusy(true);
    setError(null);
    try {
      await c.run();
      setOpen(false);
      props.onDone();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const [first] = props.choices;
  const { keep } = props;

  return (
    <div className="split-button">
      {error && <span className="error">{error}</span>}
      <button className="primary split-main" onClick={() => run(first)} disabled={busy} title={first.detail}>
        {busy ? "Sending…" : first.label}
      </button>
      <button className="primary split-arrow" onClick={() => setOpen((o) => !o)} disabled={busy} aria-label={props.more} aria-expanded={open}>
        ▾
      </button>
      {open && (
        <div className="split-menu" role="menu">
          {props.choices.map((c) => (
            <button key={c.label} role="menuitem" onClick={() => run(c)} disabled={busy}>
              <span className="split-label">{c.label}</span>
              <span className="split-detail muted">{c.detail}</span>
            </button>
          ))}
          <button role="menuitem" onClick={() => run(keep)} disabled={busy || !keep.enabled}>
            <span className="split-label">{keep.label}</span>
            <span className="split-detail muted">{keep.enabled ? keep.detail : keep.why}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** "your comment", "your 2 comments". */
export function yourComments(n: number): string {
  return n === 1 ? "your comment" : `your ${n} comments`;
}
