// The item's Code strip: where its code stands, as the background watcher (`code.rs`) last read it.
// One line under the tracker: the branch (pushed or not, how far behind its base, uncommitted
// changes), then each pull request with its state, review, mergeability and CI, each linking to
// GitHub. What needs you is in red; the rest is muted. `lib/code.ts` has the words and the rules.
// Opening a pull request from here marks its review comments as seen (`api.codeSeen`). A pull
// request from another repo than the item's reads `owner/name#12`. Pull requests the item's session
// reported that the watcher hasn't read yet (or can't: not on GitHub) follow as links with their title.

import { openUrl } from "@tauri-apps/plugin-opener";
import { api, type CodeState, type Pr } from "./lib/api";
import { branchUrl, ciLabel, DRIFT_LIMIT, prLabel, prRef, pushLabel, shortBase } from "./lib/code";

export function CodePanel(props: {
  slug: string;
  code: CodeState | null | undefined;
  /** The app-wide problem reading GitHub (logged out, rate limited). */
  problem?: string;
  /** The item's `repo` tag (`owner/name`), for links before there's a pull request. */
  repo?: string;
}) {
  const { code: c, problem } = props;
  if (!c) return null;
  const reported = c.reported ?? [];
  const push = pushLabel(c);
  const bUrl = branchUrl(c, props.repo);
  const openPr = (p: Pr, url = p.url) => {
    if (p.newComments > 0) void api.codeSeen(props.slug);
    void openUrl(url);
  };
  return (
    <div className="code-strip" aria-label="Code">
      {(c.branch || c.detached) && (
        <span className="code-part">
          <span className="code-label">branch</span>
          {c.branch &&
            (bUrl ? (
              <button className="link code-branch" onClick={() => void openUrl(bUrl)} title="Open the branch on GitHub">
                {c.branch}
              </button>
            ) : (
              <code className="code-branch">{c.branch}</code>
            ))}
          {push && <span className={push === "never pushed" || c.detached ? "code-warn" : "muted"}>{push}</span>}
          {c.behindBase > 0 && (
            <span className={c.behindBase >= DRIFT_LIMIT ? "code-err" : "muted"} title={`Commits on ${c.base} that the branch doesn't have`}>
              {c.behindBase} behind {shortBase(c.base)}
            </span>
          )}
          {c.uncommitted > 0 && <span className="muted">{c.uncommitted} uncommitted</span>}
        </span>
      )}
      {c.prs.map((p) => (
        <span key={p.url} className="code-part">
          <button className="link code-pr" onClick={() => openPr(p)} title={p.title}>
            {prRef(p.url, props.repo) ?? `#${p.number}`}
          </button>
          <span className={`badge pr ${p.state} ${p.review ?? ""}`}>{prLabel(p)}</span>
          {p.state !== "merged" && p.state !== "closed" && (
            <>
              {p.mergeable === "conflicts" && <span className="code-err">conflicts</span>}
              {p.mergeable === "blocked" && <span className="muted" title="Branch protection blocks merging, e.g. a required review or check">blocked</span>}
              {ciLabel(p) && (
                <span className={`code-ci ${p.ci.state}`}>
                  <span className={`dot ${p.ci.state === "failing" ? "err" : p.ci.state === "pending" ? "busy pulse" : "ok"}`} />
                  {p.ci.state === "failing" && p.ci.failing.length > 0 ? (
                    <>
                      CI failing:{" "}
                      {p.ci.failing.map((k, i) => (
                        <span key={k.name}>
                          {i > 0 && ", "}
                          {k.url ? (
                            <button className="link code-check" onClick={() => openPr(p, k.url)} title={`Open the ${k.name} check`}>
                              {k.name}
                            </button>
                          ) : (
                            k.name
                          )}
                        </span>
                      ))}
                    </>
                  ) : (
                    ciLabel(p)
                  )}
                </span>
              )}
              {p.newComments > 0 && (
                <button className="link code-err" onClick={() => openPr(p)} title="Review comments by others since you last opened it from here">
                  {p.newComments} new comment{p.newComments === 1 ? "" : "s"}
                </button>
              )}
            </>
          )}
        </span>
      ))}
      {reported.map((r) => (
        <span key={r.url} className="code-part">
          <button className="link code-pr" onClick={() => void openUrl(r.url)} title={r.title}>
            {prRef(r.url, props.repo) ?? r.title}
          </button>
          {prRef(r.url, props.repo) && <span className="muted">{r.title}</span>}
          <span className="muted" title="Reported by the item's session; not read from GitHub yet">reported</span>
        </span>
      ))}
      {c.prs.length === 0 && reported.length === 0 && c.branch && <span className="muted">no pull request</span>}
      {c.stale && <span className="muted" title="GitHub couldn't be read since">as last read</span>}
      {c.githubError && !problem && <span className="code-warn">{c.githubError}</span>}
      {c.gitError && <span className="code-warn" title={c.gitError}>couldn't read the branch</span>}
      {problem && <span className="code-warn">{problem}</span>}
    </div>
  );
}
