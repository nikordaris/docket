import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdown } from "./lib/markdown";
import { selectionIn, type Selection } from "./lib/selection";
import type { DocTab, Root } from "./lib/api";
import { isDirty, isReadOnly, labelFor, tabsReducer } from "./lib/files";
import { loadTab, readText, saveText } from "./lib/fsio";
import { Explorer } from "./Explorer";
import { ask } from "./lib/ask";
import { FileEditor } from "./FileEditor";

const STORE = "docket.files.open";

/** A tab the app provides (an item, a docket's overview, Settings, a source page…), as opposed to
 * a file tab opened from the explorer. Ids never start with `/`; file tab ids are paths. Every
 * tab closes. */
export type ContentTab = { id: string; label: string; title?: string; render: () => ReactNode };

/** Where the file tree and new file tabs come from: the context of the active tab. */
export type FileContext = {
  loadRoots: () => Promise<Root[]>;
  /** Changes when the roots should be fetched again (e.g. the item's docket binding changed). */
  rootsKey: string;
  /** Files Docket rewrites, under the first root (an item's data folder), open read-only. */
  guardDataDir: boolean;
  /** Whether the item is in a docket, for the explorer's hint. */
  bound: boolean;
  /** Which paths the file tree lists; everything when unset. */
  showInTree?: (path: string) => boolean;
};

export type HistoryNav = { canBack: boolean; canForward: boolean; back: () => void; forward: () => void };

const isPath = (id: string) => id.startsWith("/");

/** A file tab as remembered: whose context it was opened in, and how it opens again. */
type Saved = { path: string; ctx: string; label: string; readOnly: boolean };

/**
 * The content panel: one strip of tabs, the app's (`tabs`) then the files you opened, and what the
 * active one shows. Each file tab belongs to the context (a content tab's id) it was opened in, so
 * activating it brings that context back (its Claude session, its file tree). Which tab is active
 * is up to the caller, which keeps the history; activating a path opens that file.
 */
export function Viewer(props: {
  tabs: ContentTab[];
  /** The active context: the content tab the file tree and new file tabs belong to. */
  ctx: string | null;
  files: FileContext | null;
  /** The active tab: a content tab's id or a file's path; empty when nothing is open. */
  active: string;
  /** Show `tab` (a content tab's id, or a file's path) in context `ctx`. */
  onActivate: (ctx: string, tab: string) => void;
  onClose: (id: string) => void;
  /** The active file tab closed or couldn't open: show something else in its context. */
  onFileGone: (ctx: string) => void;
  showFiles: boolean;
  nav: HistoryNav;
  onSelect: (s: Selection) => void;
}) {
  const { tabs, ctx, active, onActivate } = props;
  const [files, dispatch] = useReducer(tabsReducer, []);
  const [owners, setOwners] = useState<Record<string, Saved>>({});
  const [roots, setRoots] = useState<Root[]>([]);
  const [rootsError, setRootsError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const dataDir = props.files?.guardDataDir ? (roots[0]?.path ?? null) : null;
  const tab = tabs.find((t) => t.id === active);
  const file = files.find((f) => f.path === active);
  const inRoots = (p: string) => roots.some((r) => p.startsWith(r.path + "/"));

  useEffect(() => {
    setRootsError(null);
    if (!props.files) return setRoots([]);
    props.files
      .loadRoots()
      .then(setRoots)
      .catch((e) => {
        setRoots([]);
        setRootsError(String(e));
      });
  }, [ctx, props.files?.rootsKey]);

  // Reopen the files from last time, each as it was opened.
  useEffect(() => {
    const saved = (JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved[] | null) ?? [];
    Promise.all(saved.map((s) => loadTab(s.path, s.label, s.readOnly))).then((loaded) => {
      const ok = loaded.filter((t) => t.problem !== "missing");
      setOwners(Object.fromEntries(saved.filter((s) => ok.some((t) => t.path === s.path)).map((s) => [s.path, s])));
      dispatch({ type: "reset", tabs: ok });
      setRestored(true);
    });
  }, []);

  useEffect(() => {
    if (!restored) return;
    localStorage.setItem(STORE, JSON.stringify(files.map((f) => owners[f.path]).filter(Boolean)));
  }, [files, owners, restored]);

  // The active tab is a file that isn't open (from the explorer or history): open it from the
  // active context's roots, or give up on it.
  useEffect(() => {
    if (!isPath(active) || file || loading === active || !restored || !ctx || !props.files) return;
    if (!roots.length && !rootsError) return;
    if (!inRoots(active)) return props.onFileGone(ctx);
    const s: Saved = { path: active, ctx, label: labelFor(active, roots), readOnly: isReadOnly(active, dataDir) };
    setLoading(active);
    loadTab(s.path, s.label, s.readOnly).then((t) => {
      setLoading(null);
      if (t.problem === "missing") return props.onFileGone(ctx);
      setOwners((o) => ({ ...o, [s.path]: s }));
      dispatch({ type: "open", tab: t });
    });
  }, [file, active, restored, roots, rootsError, loading, ctx]);

  const close = async (path: string) => {
    const t = files.find((f) => f.path === path);
    if (t && isDirty(t) && !(await ask(`Close ${t.label} without saving?`, "Close without saving"))) return;
    dispatch({ type: "close", path });
    if (active === path) props.onFileGone(owners[path]?.ctx ?? ctx ?? "");
  };

  const save = (path: string) => {
    const t = filesRef.current.find((f) => f.path === path);
    if (!t || t.readOnly || !isDirty(t)) return;
    setSaveError(null);
    saveText(path, t.content)
      .then(() => dispatch({ type: "saved", path, content: t.content }))
      .catch((e) => setSaveError(`${t.label}: ${e}`));
  };

  // Something changed on disk (often Claude): refresh the open tabs it touched.
  const onChanged = (paths: string[]) => {
    for (const t of filesRef.current) {
      if (!paths.includes(t.path)) continue;
      readText(t.path).then((r) => {
        if ("text" in r) dispatch({ type: "disk", path: t.path, content: r.text });
      });
    }
  };

  const { nav } = props;
  return (
    <>
      {props.showFiles && props.files && ctx && (
        <Explorer
          roots={roots}
          rootsError={rootsError}
          bound={props.files.bound}
          reveal={isPath(active) ? active : null}
          show={props.files.showInTree}
          onOpen={(p) => onActivate(ctx, p)}
          onChanged={onChanged}
          openFiles={files.map((t) => t.path)}
        />
      )}
      <section className="viewer">
        <nav className="tabs">
          <span className="tab-nav">
            <button onClick={nav.back} disabled={!nav.canBack} aria-label="Back" title="Back (⌘[)">
              ‹
            </button>
            <button onClick={nav.forward} disabled={!nav.canForward} aria-label="Forward" title="Forward (⌘])">
              ›
            </button>
          </span>
          {tabs.map((t) => (
            <span key={t.id} className={`ftab${t.id === active ? " on" : ""}`} title={t.title ?? t.label}>
              <button onClick={() => onActivate(t.id, t.id)}>{t.label}</button>
              <button className="x" aria-label={`Close ${t.label}`} onClick={() => props.onClose(t.id)}>
                ×
              </button>
            </span>
          ))}
          {files.map((f) => (
            <span key={f.path} className={`ftab${f.path === active ? " on" : ""}`} title={f.path}>
              <button onClick={() => onActivate(owners[f.path]?.ctx ?? ctx ?? "", f.path)}>
                {f.label}
                {isDirty(f) ? " •" : ""}
              </button>
              <button className="x" aria-label={`Close ${f.label}`} onClick={() => close(f.path)}>
                ×
              </button>
            </span>
          ))}
        </nav>
        {saveError && <p className="error file-error">Couldn't save {saveError}</p>}
        {file ? (
          <FileEditor
            key={file.path}
            tab={file}
            onEdit={(content) => dispatch({ type: "edit", path: file.path, content })}
            onSave={() => save(file.path)}
            onReload={() => dispatch({ type: "reload", path: file.path })}
            onKeep={() => dispatch({ type: "keep", path: file.path })}
            onSelect={props.onSelect}
          />
        ) : tab ? (
          <div className="tab-body">{tab.render()}</div>
        ) : (
          <div className="tab-body muted placeholder">{loading ? "Opening…" : active ? "" : "Nothing open. Pick an item or a docket on the left."}</div>
        )}
      </section>
    </>
  );
}

/** A rendered Markdown document. Selecting text saves a highlight. */
export function DocView({ doc, onSelect }: { doc: DocTab; onSelect: (s: Selection) => void }) {
  const body = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(doc.content), [doc.content]);
  return (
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
        const s = body.current && selectionIn(body.current, doc.name);
        if (s) onSelect(s);
      }}
    />
  );
}
