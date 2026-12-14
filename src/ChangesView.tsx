import { Fragment, useMemo, useState } from "react";
import { anchorLine, lineAt, lineKey, parseDiff, type LineAt } from "./lib/diff";
import { api, BUILD_DIFF, DIFF_DOC, type Thread } from "./lib/api";
import { Awaiting, awaitingReply, Composer, ThreadCard, ThreadsBar } from "./Threads";

/**
 * A pull request's changes, or the build's (`doc` = build.diff: comments queue until Submit, like
 * the Artifact's): each file's hunks with old and new line numbers. Files fold. Press + on a
 * line to comment on it; threads show under their line, found again by their text when the diff
 * moves, and as outdated when it's gone.
 */
export function ChangesView(props: {
  diff: string;
  /** Which diff: a pull request's (the default) or the build's. */
  doc?: typeof DIFF_DOC | typeof BUILD_DIFF;
  /** For the build's: your unsent comments on the plan, the Artifact and the changes. */
  queued?: number;
  slug?: string;
  pr?: string;
  /** This pull request's threads on its changes. */
  threads?: Thread[];
  /** Who answers: "review session" or "build session". */
  session?: string;
}) {
  const { slug, pr, threads = [] } = props;
  const files = useMemo(() => parseDiff(props.diff), [props.diff]);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<{ at: LineAt; text: string } | null>(null);
  const [active, setActive] = useState<string | null>(null);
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
  // Each thread's line now, by key; the rest are outdated.
  const { byLine, outdated } = useMemo(() => {
    const byLine = new Map<string, Thread[]>();
    const outdated: Thread[] = [];
    for (const t of threads) {
      const at = t.line && anchorLine(files, t.line, t.quote);
      if (!at) outdated.push(t);
      else byLine.set(lineKey(at), [...(byLine.get(lineKey(at)) ?? []), t]);
    }
    return { byLine, outdated };
  }, [files, threads]);
  const doc = props.doc ?? DIFF_DOC;
  const build = doc === BUILD_DIFF;
  const canComment = !!(slug && (pr || build));
  const card = (t: Thread, missing: boolean) => (
    <ThreadCard
      key={t.id}
      slug={slug!}
      thread={t}
      missing={missing}
      active={active === t.id}
      onActive={() => setActive(t.id)}
      onDeactivate={() => active === t.id && setActive(null)}
      run={run}
    />
  );
  const awaiting = awaitingReply(threads);

  if (!files.length) return <div className="doc-empty muted">No changes.</div>;
  const total = files.reduce((n, f) => [n[0] + f.added, n[1] + f.removed], [0, 0]);
  return (
    <div className="changes-view">
      <div className="changes-sum muted">
        {files.length} file{files.length > 1 ? "s" : ""} · <span className="add">+{total[0]}</span> <span className="del">−{total[1]}</span>
      </div>
      {build && slug ? (
        <ThreadsBar slug={slug} threads={threads} queued={props.queued ?? 0} showSubmit session={props.session ?? "build session"} error={error} run={run} />
      ) : awaiting.length > 0 && (
        <Awaiting
          count={awaiting.length}
          sending={awaiting.some((t) => t.messages[t.messages.length - 1].state === "submitted")}
          session={props.session ?? "session"}
        />
      )}
      {error && !build && <div className="error">{error}</div>}
      {outdated.length > 0 && (
        <section className="outdated" aria-label="Outdated comments">
          {outdated.map((t) => card(t, true))}
        </section>
      )}
      {files.map((f) => {
        const isFolded = folded.has(f.path);
        return (
          <section key={f.path} className="change-file" aria-label={f.path}>
            <button
              className="change-head"
              aria-expanded={!isFolded}
              onClick={() => setFolded((s) => (s.delete(f.path) ? new Set(s) : new Set(s).add(f.path)))}
            >
              <span className="fold">{isFolded ? "▸" : "▾"}</span>
              <span className="change-path">{f.status === "renamed" ? `${f.oldPath} → ${f.path}` : f.path}</span>
              {f.status !== "modified" && f.status !== "renamed" && <span className="badge">{f.status}</span>}
              <span className="add">+{f.added}</span>
              <span className="del">−{f.removed}</span>
            </button>
            {!isFolded &&
              (f.binary ? (
                <div className="muted change-note">Binary file</div>
              ) : (
                <table className="diff">
                  <tbody>
                    {f.hunks.map((h, hi) => [
                      <tr key={`h${hi}`} className="hunk">
                        <td colSpan={3}>{h.header}</td>
                      </tr>,
                      ...h.lines.map((l, li) => {
                        const at = lineAt(f.path, l);
                        const key = lineKey(at);
                        const here = byLine.get(key) ?? [];
                        const composing = compose && lineKey(compose.at) === key;
                        return (
                          <Fragment key={`${hi}-${li}`}>
                            <tr className={`${l.kind}${here.length ? " has-threads" : ""}`}>
                              <td className="ln">{l.old ?? ""}</td>
                              <td className="ln">{l.new ?? ""}</td>
                              <td className="code">
                                {canComment && (
                                  <button
                                    className="line-add"
                                    aria-label={`Comment on ${f.path} line ${at.line}${at.side === "old" ? " (removed)" : ""}`}
                                    title="Comment on this line"
                                    onClick={() => setCompose({ at, text: l.text })}
                                  >
                                    +
                                  </button>
                                )}
                                <span className="sign">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
                                {l.text}
                              </td>
                            </tr>
                            {(here.length > 0 || composing) && (
                              <tr className="line-threads">
                                <td colSpan={3}>
                                  {here.map((t) => card(t, false))}
                                  {composing && (
                                    <Composer
                                      placeholder="Comment on this line…"
                                      onCancel={() => setCompose(null)}
                                      onSend={async (body) => {
                                        const ok = await run(() =>
                                          api.addComment(slug!, { doc, quote: compose.text, body, pr: build ? undefined : pr, line: compose.at }),
                                        );
                                        if (ok) setCompose(null);
                                      }}
                                    />
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      }),
                    ])}
                  </tbody>
                </table>
              ))}
          </section>
        );
      })}
    </div>
  );
}
