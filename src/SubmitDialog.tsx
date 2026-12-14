import { useEffect, useState } from "react";
import type { ReviewAction } from "./lib/api";
import { ask } from "./lib/ask";

interface Choice {
  action: ReviewAction;
  label: string;
  hint: string;
}

/** What you can do with a pull request's comments. GitHub doesn't let you approve your own, so
 * authors post a comment or hand the comments to Claude. */
export const CHOICES: Record<"author" | "reviewer", Choice[]> = {
  reviewer: [
    { action: "comment", label: "Comment", hint: "Post them as a review, without approving." },
    { action: "approve", label: "Approve", hint: "Post them and approve the pull request." },
    { action: "request_changes", label: "Request changes", hint: "Post them and ask for changes before it merges." },
    { action: "ask_agent", label: "Ask Claude", hint: "Claude answers each thread here. Nothing is posted." },
  ],
  author: [
    { action: "send_to_agent", label: "Send to Claude", hint: "Claude answers each thread and changes the code where it agrees." },
    { action: "comment_on_pr", label: "Comment on the PR", hint: "Post them on the pull request for others to read." },
  ],
};

/** Actions that go out with no comments at all. */
const STANDALONE: ReviewAction[] = ["approve", "request_changes"];

/**
 * Submit a pull request's comments: pick what happens to them and add an overall message. Docket sends
 * them as one `comments.submitted` event; the docket's skill posts them or has Claude answer them.
 */
export function SubmitDialog(props: {
  pr: number;
  role: "author" | "reviewer";
  /** Your unsent messages on this pull request. */
  queued: number;
  onSubmit: (action: ReviewAction, body: string | null) => Promise<void>;
  /** Throw away every unsent comment on the pull request. */
  onDiscard: () => Promise<void>;
  onClose: () => void;
}) {
  const choices = CHOICES[props.role];
  const [action, setAction] = useState<ReviewAction>(choices[0].action);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { onClose } = props;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const empty = props.queued === 0 && !body.trim() && !STANDALONE.includes(action);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onSubmit(action, body.trim() || null);
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  const discard = async () => {
    const n = props.queued;
    if (!(await ask(`Discard your ${n} unsent ${n === 1 ? "comment" : "comments"} on #${props.pr}? This can't be undone.`, "Discard"))) return;
    setBusy(true);
    setError(null);
    try {
      await props.onDiscard();
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="submit-title">
        <h2 id="submit-title">Submit review of #{props.pr}</h2>
        <p className="muted small">
          {props.queued === 0 ? "No unsent comments." : `${props.queued} unsent ${props.queued === 1 ? "comment" : "comments"}.`}
        </p>
        <fieldset className="choices">
          <legend className="sr-only">What to do with them</legend>
          {choices.map((c) => (
            <label key={c.action} className={`choice ${action === c.action ? "on" : ""}`}>
              <input type="radio" name="action" value={c.action} checked={action === c.action} onChange={() => setAction(c.action)} />
              <span>
                <strong>{c.label}</strong>
                <span className="muted small">{c.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <textarea
          aria-label="Message"
          placeholder="Overall message (optional)"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && !empty && !busy && void submit()}
        />
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          {props.queued > 0 && (
            <button className="danger discard-all" disabled={busy} onClick={discard} title="Throw away every unsent comment on this pull request">
              Discard all ({props.queued})
            </button>
          )}
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={empty || busy} onClick={submit} title={empty ? "Add a comment or a message first" : undefined}>
            {busy ? "Submitting…" : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}
