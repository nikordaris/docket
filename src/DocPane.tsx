import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdown } from "./lib/markdown";
import { selectionIn, type Selection } from "./lib/selection";
import { api, type FlowDoc } from "./lib/api";
import { FileEditor } from "./FileEditor";
import type { FileTab } from "./lib/files";

/**
 * The plan or the Artifact: rendered Markdown. The plan has an Edit toggle until it locks (CodeMirror on
 * the source, saved through Docket so the change is yours); the Artifact is never editable. Showing it
 * marks it seen, and so does leaving it.
 */
export function DocPane(props: {
  slug: string;
  doc: FlowDoc;
  text: string | null;
  editable: boolean;
  /** Shown while there's no doc yet. */
  empty: string;
  /** Says why it can't be edited (e.g. locked). */
  note?: string;
  onSelect: (s: Selection) => void;
}) {
  const { slug, doc, text } = props;
  const body = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const html = useMemo(() => renderMarkdown(text ?? ""), [text]);

  // Seen when shown, and again when you leave (whatever arrived while you read it).
  useEffect(() => {
    if (text === null) return;
    void api.markSeen(slug, doc).catch(() => {});
  }, [slug, doc, text]);
  useEffect(() => () => void api.markSeen(slug, doc).catch(() => {}), [slug, doc]);
  useEffect(() => {
    if (!props.editable) setDraft(null);
  }, [props.editable]);

  const save = async () => {
    if (draft === null) return;
    try {
      await api.saveDoc(slug, doc, draft);
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  };

  const tab: FileTab | null =
    draft === null ? null : { path: doc, label: doc, content: draft, saved: text ?? "", readOnly: false, diskChanged: null, problem: null };

  return (
    <div className="doc-pane">
      <div className="doc-tools">
        {props.note && <span className="muted">{props.note}</span>}
        {error && <span className="error">{error}</span>}
        {props.editable && draft === null && (
          <button onClick={() => setDraft(text ?? "")} title="Edit the plan's Markdown">
            Edit
          </button>
        )}
        {draft !== null && (
          <>
            <button className="primary" onClick={save} disabled={draft === (text ?? "")}>
              Save
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
          </>
        )}
      </div>
      {tab ? (
        <FileEditor tab={tab} onEdit={setDraft} onSave={save} onReload={() => {}} onKeep={() => {}} onSelect={() => {}} />
      ) : text === null ? (
        <div className="doc-empty muted">{props.empty}</div>
      ) : (
        <div
          className="doc"
          ref={body}
          dangerouslySetInnerHTML={{ __html: html }}
          onClick={(e) => {
            const a = (e.target as HTMLElement).closest("a");
            if (a) {
              e.preventDefault();
              const href = a.getAttribute("href");
              if (href && /^(https?:|mailto:)/i.test(href)) openUrl(href);
            }
          }}
          onMouseUp={() => {
            const s = body.current && selectionIn(body.current, doc);
            if (s) props.onSelect(s);
          }}
        />
      )}
    </div>
  );
}
