import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, threadOpen, type LineRef, type Thread } from "./lib/api";
import { ask } from "./lib/ask";

/** Where a new comment goes: the passage you selected (or the diff line). */
export interface Draft {
  quote: string;
  heading: string | null;
  line?: LineRef;
}

/** Your sent messages Claude hasn't answered yet (posted ones are done). */
export function awaitingReply(threads: Thread[]): Thread[] {
  return threads.filter((t) => {
    const last = t.messages[t.messages.length - 1];
    return !t.resolved && last?.author === "you" && (last.state === "submitted" || last.state === "delivered");
  });
}

/**
 * What's going on with a doc's threads, above it: the Submit bar for your unsent comments (unless the
 * header's Submit review sends them), what's waiting for Claude, and the last error. Your comments and
 * replies queue until Submit; Claude always replies; only you resolve.
 */
export function ThreadsBar(props: {
  slug: string;
  threads: Thread[];
  /** Your unsent messages that Submit sends; the bar shows only with `showSubmit`. */
  queued: number;
  showSubmit: boolean;
  /** Who answers: "planning session", "build session"… */
  session: string;
  error: string | null;
  run: (f: () => Promise<unknown>) => Promise<boolean>;
}) {
  const awaiting = awaitingReply(props.threads);
  const sending = awaiting.some((t) => t.messages[t.messages.length - 1].state === "submitted");
  return (
    <>
      {props.showSubmit && props.queued > 0 && (
        <div className="submit-bar">
          <span>
            {props.queued} unsent {props.queued === 1 ? "comment" : "comments"}
          </span>
          <button
            className="danger"
            onClick={async () => {
              const n = props.queued;
              if (await ask(`Discard your ${n} unsent ${n === 1 ? "comment" : "comments"}? This can't be undone.`, "Discard")) await props.run(() => api.discardUnsent(props.slug));
            }}
            title="Throw away every unsent comment on the plan and the Artifact"
          >
            Discard all
          </button>
          <button className="primary" onClick={() => props.run(() => api.submitComments(props.slug))}>
            Submit ({props.queued})
          </button>
        </div>
      )}
      {awaiting.length > 0 && <Awaiting count={awaiting.length} sending={sending} session={props.session} />}
      {props.error && <div className="error">{props.error}</div>}
    </>
  );
}

/** Run an API call for a thread, keeping its error to show. */
export function useRun() {
  const [error, setError] = useState<string | null>(null);
  const run = async (f: () => Promise<unknown>) => {
    try {
      setError(null);
      await f();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  };
  return { error, run };
}

/** What happens after Submit, at a glance. */
export function Awaiting(props: { count: number; sending: boolean; session: string }) {
  const { count: n, session } = props;
  return (
    <div className="awaiting" role="status">
      <span className="dot busy pulse" />
      <span>
        {props.sending
          ? `Sending ${n === 1 ? "your comment" : `${n} comments`} to the ${session}…`
          : `The ${session} has ${n === 1 ? "your comment" : `${n} comments`}; waiting for ${n === 1 ? "its reply" : "replies"}.`}
      </span>
    </div>
  );
}

export function ThreadCard(props: {
  slug: string;
  thread: Thread;
  missing: boolean;
  active: boolean;
  onActive: () => void;
  onDeactivate: () => void;
  run: (f: () => Promise<unknown>) => Promise<boolean>;
}) {
  const { thread: t, slug, run } = props;
  const [replying, setReplying] = useState(false);
  const [expanded, setExpanded] = useState(!t.resolved);
  // Resolving collapses the thread (and drops its highlight in the doc); reopening shows it again.
  const { onDeactivate } = props;
  useEffect(() => {
    setExpanded(!t.resolved);
    if (t.resolved) onDeactivate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.resolved]);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.active) card.current?.scrollIntoView?.({ block: "nearest" });
  }, [props.active]);
  const last = t.messages[t.messages.length - 1];
  const resolveLabel = t.kind === "question" ? "Accept pick" : last?.author === "claude" ? "Accept" : "Resolve";

  if (t.resolved && !expanded) {
    return (
      <div className="thread resolved" ref={card}>
        <button
          className="link"
          title="Show the thread and its passage"
          onClick={() => {
            setExpanded(true);
            props.onActive();
          }}
        >
          ✓ Resolved: “{t.quote.slice(0, 60)}
          {t.quote.length > 60 ? "…" : ""}”
        </button>
      </div>
    );
  }
  return (
    <div className={`thread ${props.active ? "active" : ""} ${t.kind}`} ref={card} onClick={props.onActive} data-thread={t.id}>
      <div className="thread-quote">
        {t.kind === "question" && <span className="badge warn">Question</span>}
        {props.missing && (
          <span className="badge" title={t.line ? "This line isn't in the changes any more" : "The text this thread was on has been rewritten"}>
            {t.line ? "outdated" : "text changed"}
          </span>
        )}
        {t.line && (
          <span className="muted small thread-line">
            {t.line.path}:{t.line.line}
            {t.line.side === "old" ? " (removed)" : ""}
          </span>
        )}
        {t.posted && (
          <button
            className="link small"
            onClick={(e) => {
              e.stopPropagation();
              void openUrl(t.posted!);
            }}
            title={t.posted}
          >
            Posted ↗
          </button>
        )}
        <blockquote>{t.quote}</blockquote>
      </div>
      {t.pick && (
        <div className="pick">
          <strong>Claude would pick:</strong> {t.pick}
        </div>
      )}
      {t.messages.map((m) => (
        <div key={m.id} className={`msg ${m.author} ${m.state}`}>
          <span className="who">{m.author === "you" ? "You" : "Claude"}</span>
          <span className="body">{m.body}</span>
          {m.state === "queued" && (
            <span className="draft-tag">
              unsent
              <button className="link" onClick={() => run(() => api.discardComment(slug, m.id))} aria-label="Discard">
                ×
              </button>
            </span>
          )}
          {m.state === "submitted" && <span className="draft-tag">sending…</span>}
          {m.state === "posted" && <span className="draft-tag">posted</span>}
          {m.state === "delivered" && m.author === "you" && m === last && !t.resolved && !t.posted && (
            <span className="draft-tag">delivered · waiting for Claude</span>
          )}
        </div>
      ))}
      {t.readonly ? (
        <p className="muted small">Read-only: the plan is locked.</p>
      ) : replying ? (
        <Composer
          placeholder={t.resolved ? "Reply to reopen…" : "Reply…"}
          onCancel={() => setReplying(false)}
          onSend={async (body) => {
            if (await run(() => api.replyComment(slug, t.id, body))) setReplying(false);
          }}
        />
      ) : (
        <div className="thread-actions">
          {threadOpen(t) && (
            <button onClick={() => run(() => api.resolveThread(slug, t.id))} title={t.kind === "question" ? "Go with Claude's pick" : "Close this thread"}>
              {resolveLabel}
            </button>
          )}
          <button onClick={() => setReplying(true)}>{t.resolved ? "Reopen" : "Reply"}</button>
          {t.resolved && (
            <button
              className="link"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
                onDeactivate();
              }}
            >
              Collapse
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Composer(props: { quote?: string; placeholder: string; onSend: (body: string) => void; onCancel: () => void }) {
  const [body, setBody] = useState("");
  return (
    <div className="composer" onClick={(e) => e.stopPropagation()}>
      {props.quote && <blockquote>{props.quote}</blockquote>}
      <textarea
        autoFocus
        value={body}
        placeholder={props.placeholder}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) props.onSend(body.trim());
          if (e.key === "Escape") props.onCancel();
        }}
      />
      <div className="composer-actions">
        <span className="muted small">Queued until you submit</span>
        <button onClick={props.onCancel}>Cancel</button>
        <button className="primary" disabled={!body.trim()} onClick={() => props.onSend(body.trim())}>
          Add
        </button>
      </div>
    </div>
  );
}
