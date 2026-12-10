import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type DocTab, type SourceInfo } from "./lib/api";
import { Term } from "./Term";

/** Sources list, the review-then-Enable screen, and the Add source session. */
export function Sources() {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [review, setReview] = useState<{ id: string; files: DocTab[] } | null>(null);
  const [adding, setAdding] = useState<"no" | "opening" | string>("no");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listSources().then(setSources);
  }, []);
  useEffect(() => {
    load();
    const un = listen("sources-changed", load);
    return () => {
      un.then((u) => u());
    };
  }, [load]);

  const startReview = (id: string) => api.sourceFiles(id).then((files) => setReview({ id, files }));
  const reviewed = review && sources.find((s) => s.id === review.id);

  return (
    <div className="sources">
      <div className="sources-list">
        <div className="sources-head">
          <h2>Sources</h2>
          <button
            className="primary"
            disabled={adding === "opening"}
            onClick={() => {
              setAdding("opening");
              setError(null);
              api
                .openAddSource()
                .then(setAdding)
                .catch((e) => {
                  setAdding("no");
                  setError(String(e));
                });
            }}
          >
            Add source
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Status</th>
              <th>Last sync</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.name ?? s.id}</strong>
                  <div className="muted">{s.id}{s.intervalSeconds ? ` · every ${Math.round(s.intervalSeconds / 60)} min` : ""}</div>
                </td>
                <td>
                  {s.manifestError ? (
                    <span className="error">{s.manifestError}</span>
                  ) : s.enabled ? (
                    "Enabled"
                  ) : s.changed ? (
                    <span className="warn">Changed — review again</span>
                  ) : (
                    "Off"
                  )}
                  {s.status.lastError && <pre className="error small">{s.status.lastError}</pre>}
                </td>
                <td className="muted">
                  {s.status.lastSync ? new Date(s.status.lastSync * 1000).toLocaleTimeString() : "—"}
                  {s.status.lastReport && ` · +${s.status.lastReport.added} ~${s.status.lastReport.updated} ✓${s.status.lastReport.closed}`}
                </td>
                <td className="actions">
                  {s.enabled ? (
                    <>
                      <button onClick={() => api.syncNow(s.id).then(load)}>Sync now</button>
                      <button onClick={() => api.disableSource(s.id).then(load)}>Disable</button>
                    </>
                  ) : (
                    !s.manifestError && <button onClick={() => startReview(s.id)}>Review & enable</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {review && reviewed && (
          <div className="review">
            <h3>Review {reviewed.name ?? review.id}</h3>
            <p>
              Enabling runs this program every {Math.round((reviewed.intervalSeconds ?? 60) / 60)} min as your user account. This is a
              review step, not a sandbox: an enabled source can do anything you can.
            </p>
            <p>
              Environment variables it asks for: {reviewed.env.length ? reviewed.env.map((v) => <code key={v}>{v} </code>) : <em>none</em>}
            </p>
            {review.files.map((f) => (
              <details key={f.name} open={f.name === "source.json"}>
                <summary>{f.name}</summary>
                <pre>{f.content}</pre>
              </details>
            ))}
            <div className="review-actions">
              <button
                className="primary"
                onClick={() =>
                  api
                    .enableSource(review.id)
                    .then(() => api.syncNow(review.id))
                    .then(() => {
                      setReview(null);
                      load();
                    })
                    .catch((e) => setError(String(e)))
                }
              >
                Enable
              </button>
              <button onClick={() => setReview(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
      {adding !== "no" && adding !== "opening" && (
        <div className="add-source">
          <div className="chat-head">
            <span className="chat-title">Claude · writing a source in ~/.docket/sources</span>
            <button onClick={() => setAdding("no")}>Close</button>
          </div>
          <Term spec={{ kind: "agent", agent: adding }} onExit={() => setAdding("no")} />
        </div>
      )}
    </div>
  );
}
