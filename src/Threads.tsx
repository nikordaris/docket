import { useEffect, useRef, useState } from "react";
import { api, ITEM_DOC, threadOpen, type SharedDoc, type Thread } from "./lib/api";

/** Where a new comment goes: the passage you selected. */
export interface Draft {
  quote: string;
  heading: string | null;
}

/**
 * A doc's comment threads (the item doc's or the plan's), beside it. Your comments and replies queue until Submit (one way to send);
 * Claude always replies; only you resolve, and accepting Claude's answer or pick is the same, and tells the session.
 */
export function Threads(props: {
  slug: string;
  /** The doc new threads go on. */
  doc?: SharedDoc;
  threads: Thread[];
  /** Threads whose quoted text is no longer in the doc. */
  missing: Set<string>;
  /** Your unsent messages (Submit sends them all). */
  queued: number;
  /** Where your unsent messages are sent from instead of the Submit button, when it's elsewhere. */
  sentBy?: string;
  /** Why the doc's threads can't take replies any more (a step you've passed). */
  readOnly?: string;
  draft: Draft | null;
  onDraftDone: () => void;
  active: string | null;
  onActive: (id: string | null) => void;
}) {
  const { slug, threads } = props;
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
  const open = threads.filter((t) => !t.resolved);
  const done = threads.filter((t) => t.resolved);
  // Your sent messages Claude hasn't answered yet: what happens after Submit, at a glance.
  const lastOf = (t: Thread) => t.messages[t.messages.length - 1];
  const awaiting = open.filter((t) => lastOf(t)?.author === "you" && lastOf(t)?.state !== "queued");
  const sending = awaiting.some((t) => lastOf(t)?.state === "submitted");
  const session = "item's session";

  return (
    <aside className="threads" aria-label="Comments">
      {props.queued > 0 && !props.readOnly && (
        <div className="submit-bar">
          <span>
            {props.queued} unsent {props.queued === 1 ? "comment" : "comments"}
          </span>
          {props.sentBy ? (
            <span className="muted">{props.sentBy}</span>
          ) : (
            <button className="primary" onClick={() => run(() => api.submitComments(slug))}>
              Submit ({props.queued})
            </button>
          )}
        </div>
      )}
      {awaiting.length > 0 && (
        <div className="awaiting" role="status">
          <span className="dot busy pulse" />
          <span>
            {sending
              ? `Sending ${awaiting.length === 1 ? "your comment" : `${awaiting.length} comments`} to the ${session}…`
              : `The ${session} has ${awaiting.length === 1 ? "your comment" : `${awaiting.length} comments`}; waiting for ${awaiting.length === 1 ? "its reply" : "replies"}.`}
          </span>
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {props.draft && (
        <Composer
          quote={props.draft.quote}
          placeholder="Comment on this passage…"
          onCancel={props.onDraftDone}
          onSend={async (body) => {
            const ok = await run(() => api.addComment(slug, { doc: props.doc ?? ITEM_DOC, quote: props.draft!.quote, heading: props.draft!.heading, body }));
            if (ok) props.onDraftDone();
          }}
        />
      )}
      {!threads.length && !props.draft && (
        <p className="muted threads-empty">{props.readOnly ? "No comments." : "Select text in the doc to comment on it."}</p>
      )}
      {[...open, ...done].map((t) => (
        <ThreadCard
          key={t.id}
          thread={t}
          missing={props.missing.has(t.id)}
          active={props.active === t.id}
          onActive={() => props.onActive(t.id)}
          onDeactivate={() => props.active === t.id && props.onActive(null)}
          run={run}
          slug={slug}
          readOnly={props.readOnly}
        />
      ))}
    </aside>
  );
}

function ThreadCard(props: {
  slug: string;
  thread: Thread;
  missing: boolean;
  active: boolean;
  onActive: () => void;
  onDeactivate: () => void;
  run: (f: () => Promise<unknown>) => Promise<boolean>;
  readOnly?: string;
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
          <span className="badge" title="The text this thread was on has been rewritten">
            text changed
          </span>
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
          {m.state === "delivered" && m.author === "you" && m === last && !t.resolved && (
            <span className="draft-tag">delivered · waiting for Claude</span>
          )}
        </div>
      ))}
      {t.readonly || props.readOnly ? (
        <p className="muted small">{props.readOnly ? "Read-only." : "Read-only: this thread was on the plan when it locked."}</p>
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

function Composer(props: { quote?: string; placeholder: string; onSend: (body: string) => void; onCancel: () => void }) {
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
