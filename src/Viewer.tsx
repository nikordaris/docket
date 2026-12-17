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

const storeKey = (ctx: string) => `docket.tabs.${ctx}`;

/** A tab the context provides (a rendered doc, the Docket overview, a source page…), as opposed
 * to a file tab opened from the explorer. Ids never start with `/`; file tab ids are paths. */
export type FixedTab = { id: string; label: string; closable?: boolean; render: () => ReactNode };

export type HistoryNav = { canBack: boolean; canForward: boolean; back: () => void; forward: () => void };

const isPath = (id: string) => id.startsWith("/");

/**
 * One context's content panel (the Docket, or an item): its tabs, what the active one shows, and
 * its file tree. The context provides the fixed tabs; file tabs open from the explorer and are
 * editable. Which tab is active is up to the caller (it keeps the history), so activating an id
 * that's a path opens that file. Keyed by context, so the file state is per context.
 */
export function Viewer(props: {
  /** `docket` or `item:<slug>`; where the open files are remembered. */
  ctx: string;
  fixed: FixedTab[];
  /** Shown when the active tab is gone. */
  defaultTab: string;
  active: string;
  /** Show this tab. `replace` when it stands in for one that's gone, so it isn't a new history step. */
  onActivate: (id: string, replace?: boolean) => void;
  onCloseFixed?: (id: string) => void;
  loadRoots: () => Promise<Root[]>;
  /** Changes when the roots should be fetched again (e.g. the item's docket binding changed). */
  rootsKey: string;
  /** Files Docket rewrites, under the first root (an item's data folder). */
  guardDataDir: boolean;
  /** Whether the item is in a docket, for the explorer's hint. */
  bound: boolean;
  /** Which paths the file tree lists; everything when unset. */
  showInTree?: (path: string) => boolean;
  showFiles: boolean;
  nav: HistoryNav;
  onSelect: (s: Selection) => void;
}) {
  const { ctx, fixed, active, onActivate, defaultTab } = props;
  const [files, dispatch] = useReducer(tabsReducer, []);
  const [roots, setRoots] = useState<Root[]>([]);
  const [rootsError, setRootsError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const dataDir = props.guardDataDir ? (roots[0]?.path ?? null) : null;
  const tab = fixed.find((t) => t.id === active);
  const file = files.find((f) => f.path === active);
  const inRoots = (p: string) => roots.some((r) => p.startsWith(r.path + "/"));

  useEffect(() => {
    setRootsError(null);
    props
      .loadRoots()
      .then(setRoots)
      .catch((e) => {
        setRoots([]);
        setRootsError(String(e));
        setRestored(true);
      });
  }, [ctx, props.rootsKey]);

  // Reopen this context's files from last time, once the roots (and file access) are in place.
  useEffect(() => {
    if (!roots.length || restored) return;
    const saved = JSON.parse(localStorage.getItem(storeKey(ctx)) ?? "null") as { paths: string[] } | null;
    const paths = (saved?.paths ?? []).filter(inRoots);
    Promise.all(paths.map((p) => loadTab(p, labelFor(p, roots), isReadOnly(p, dataDir)))).then((loaded) => {
      dispatch({ type: "reset", tabs: loaded.filter((t) => t.problem !== "missing") });
      setRestored(true);
    });
  }, [roots, restored, ctx]);

  useEffect(() => {
    if (restored) localStorage.setItem(storeKey(ctx), JSON.stringify({ paths: files.map((f) => f.path) }));
  }, [files, restored, ctx]);

  // The active tab isn't showing: open it if it's a file we can reach (e.g. from history), else
  // fall back to the default tab.
  useEffect(() => {
    if (tab || file || loading === active) return;
    if (isPath(active)) {
      if (!restored) return;
      if (!inRoots(active)) return onActivate(defaultTab, true);
      setLoading(active);
      loadTab(active, labelFor(active, roots), isReadOnly(active, dataDir)).then((t) => {
        setLoading(null);
        if (t.problem === "missing") return onActivate(defaultTab, true);
        dispatch({ type: "open", tab: t });
      });
    } else if (fixed.length) {
      onActivate(defaultTab, true);
    }
  }, [tab, file, active, restored, roots, fixed.length, loading]);

  const close = async (path: string) => {
    const t = files.find((f) => f.path === path);
    if (t && isDirty(t) && !(await ask(`Close ${t.label} without saving?`, "Close without saving"))) return;
    dispatch({ type: "close", path });
    if (active === path) onActivate(defaultTab);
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
      {props.showFiles && <Explorer roots={roots} rootsError={rootsError} bound={props.bound} reveal={isPath(active) ? active : null} show={props.showInTree} onOpen={(p) => onActivate(p)} onChanged={onChanged} openFiles={files.map((t) => t.path)} />}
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
          {fixed.map((t) =>
            t.closable ? (
              <span key={t.id} className={`ftab${t.id === active ? " on" : ""}`}>
                <button onClick={() => onActivate(t.id)}>{t.label}</button>
                <button className="x" aria-label={`Close ${t.label}`} onClick={() => props.onCloseFixed?.(t.id)}>
                  ×
                </button>
              </span>
            ) : (
              <button key={t.id} className={t.id === active ? "on" : ""} onClick={() => onActivate(t.id)}>
                {t.label}
              </button>
            ),
          )}
          {files.map((f) => (
            <span key={f.path} className={`ftab${f.path === active ? " on" : ""}`} title={f.path}>
              <button onClick={() => onActivate(f.path)}>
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
          <div className="tab-body muted">{loading ? "Opening…" : ""}</div>
        )}
      </section>
    </>
  );
}

/** A rendered Markdown document (an item's item.md or a note). Selecting text saves a highlight. */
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
