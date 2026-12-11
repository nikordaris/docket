import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdown } from "./lib/markdown";
import { selectionIn, type Selection } from "./lib/selection";
import { api, type DocTab, type Root } from "./lib/api";
import { isDirty, isReadOnly, labelFor, tabsReducer } from "./lib/files";
import { loadTab, readText, saveText } from "./lib/fsio";
import { Explorer } from "./Explorer";
import { ask } from "./lib/ask";
import { FileEditor } from "./FileEditor";

const storeKey = (slug: string) => `docket.tabs.${slug}`;

/**
 * One item's documents and files. Doc tabs (doc.md, notes) are rendered Markdown; file tabs, opened
 * from the explorer, are editable. Keyed by item, so all of this state is per item.
 */
export function Viewer(props: {
  slug: string;
  tabs: DocTab[];
  /** Changes when the item's workspace binding changes, to refetch the explorer roots. */
  bindingKey: string;
  showFiles: boolean;
  onToggleFiles: () => void;
  onSelect: (s: Selection) => void;
}) {
  const { slug, tabs } = props;
  const [active, setActive] = useState("doc.md");
  const [files, dispatch] = useReducer(tabsReducer, []);
  const [roots, setRoots] = useState<Root[]>([]);
  const [rootsError, setRootsError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const dataDir = roots[0]?.path ?? null;
  const doc = tabs.find((t) => t.name === active) ?? (files.some((f) => f.path === active) ? undefined : tabs[0]);
  const file = files.find((f) => f.path === active);
  const html = useMemo(() => renderMarkdown(doc?.content ?? ""), [doc?.content]);

  useEffect(() => {
    setRootsError(null);
    api
      .itemRoots(slug)
      .then(setRoots)
      .catch((e) => {
        setRoots([]);
        setRootsError(String(e));
      });
  }, [slug, props.bindingKey]);

  // Reopen this item's files from last time, once the roots (and file access) are in place.
  useEffect(() => {
    if (!roots.length || restored) return;
    const saved = JSON.parse(localStorage.getItem(storeKey(slug)) ?? "null") as { paths: string[]; active: string } | null;
    const inRoots = (p: string) => roots.some((r) => p.startsWith(r.path + "/"));
    const paths = (saved?.paths ?? []).filter(inRoots);
    Promise.all(paths.map((p) => loadTab(p, labelFor(p, roots), isReadOnly(p, roots[0].path)))).then((loaded) => {
      dispatch({ type: "reset", tabs: loaded.filter((t) => t.problem !== "missing") });
      if (saved?.active) setActive(saved.active);
      setRestored(true);
    });
  }, [roots, restored, slug]);

  useEffect(() => {
    if (restored) localStorage.setItem(storeKey(slug), JSON.stringify({ paths: files.map((f) => f.path), active }));
  }, [files, active, restored, slug]);

  useEffect(() => {
    if (!tabs.some((t) => t.name === active) && !files.some((f) => f.path === active)) setActive("doc.md");
  }, [tabs, files, active]);

  const open = (path: string) => {
    if (files.some((f) => f.path === path)) return setActive(path);
    loadTab(path, labelFor(path, roots), isReadOnly(path, dataDir)).then((tab) => {
      dispatch({ type: "open", tab });
      setActive(path);
    });
  };

  const close = async (path: string) => {
    const t = files.find((f) => f.path === path);
    if (t && isDirty(t) && !(await ask(`Close ${t.label} without saving?`, "Close without saving"))) return;
    dispatch({ type: "close", path });
    if (active === path) setActive("doc.md");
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

  return (
    <>
      {props.showFiles && <Explorer roots={roots} rootsError={rootsError} bound={props.bindingKey !== "null"} onOpen={open} onChanged={onChanged} />}
      <section className="viewer">
        <nav className="tabs">
          <button className={`files-toggle${props.showFiles ? " on" : ""}`} onClick={props.onToggleFiles} title="Show or hide the file explorer">
            Files
          </button>
          {tabs.map((t) => (
            <button key={t.name} className={t.name === doc?.name && !file ? "on" : ""} onClick={() => setActive(t.name)}>
              {t.name}
            </button>
          ))}
          {files.map((f) => (
            <span key={f.path} className={`ftab${f.path === active ? " on" : ""}`} title={f.path}>
              <button onClick={() => setActive(f.path)}>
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
              const s = body.current && doc && selectionIn(body.current, doc.name);
              if (s) props.onSelect(s);
            }}
          />
        )}
      </section>
    </>
  );
}
