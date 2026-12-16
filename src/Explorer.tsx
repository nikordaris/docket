// The Files tree in the viewer: the same folders Claude can see. Files open in tabs in
// `FileEditor` (CodeMirror: Cmd+S saves, and selected lines go to Claude as a highlight). File
// access goes through Tauri's fs plugin, which only reaches folders of items the user has opened.

import { useCallback, useEffect, useRef, useState } from "react";
import { Tree, type NodeRendererProps, type TreeApi } from "react-arborist";
import type { Root } from "./lib/api";
import {
  loadedFolders,
  parentOf,
  revealStep,
  setChildren,
  type FileNode,
} from "./lib/files";
import { listDir, watchFolders } from "./lib/fsio";

/**
 * One tree row. Defined once, outside the component: a row type made inside it would be new on
 * every render, so React would replace each row's element, and a click whose mouse-down and
 * mouse-up straddled that went to arborist's row instead (selecting the folder without opening
 * it). Clicks are handled by arborist's row (`onActivate`), which stays put.
 */
function Row({ node, style }: NodeRendererProps<FileNode>) {
  return (
    <div style={style} className={`fnode${node.isSelected ? " sel" : ""}${node.level === 0 ? " root" : ""}`} title={node.id}>
      <span className="caret">{node.isInternal ? (node.isOpen ? "▾" : "▸") : ""}</span>
      {node.data.name}
    </div>
  );
}

/** The item's folders (what Claude can see) as a lazy-loading tree. Clicking a file opens it. */
export function Explorer({
  roots,
  rootsError,
  bound,
  reveal,
  show,
  onOpen,
  onChanged,
  openFiles,
}: {
  roots: Root[];
  /** Why the roots couldn't be fetched. */
  rootsError?: string | null;
  /** Whether the item is in a docket (and so may have workspace plugin folders such as a repo). */
  bound: boolean;
  /** The file shown in the viewer: its folders open and it's selected and scrolled to. */
  reveal?: string | null;
  /** Which paths to list; everything when unset. */
  show?: (path: string) => boolean;
  onOpen: (path: string) => void;
  /** Paths that changed on disk (debounced), for refreshing open tabs. */
  onChanged: (paths: string[]) => void;
  /** Files open in the viewer: their folders are watched too, loaded in the tree or not. */
  openFiles?: string[];
}) {
  const [nodes, setNodes] = useState<FileNode[]>([]);
  /** Folder → why it couldn't be read. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(400);
  const key = roots.map((r) => r.path).join("\n");

  const tree = useRef<TreeApi<FileNode> | undefined>(undefined);
  /** The path last revealed (a reveal happens once per file shown, so closing its folders sticks),
   * and the folders it has asked to load so far. */
  const revealed = useRef<string | null>(null);
  const asked = useRef(new Set<string>());

  const showRef = useRef(show);
  showRef.current = show;

  const load = useCallback((dir: string) => {
    listDir(dir)
      .then((all) => {
        const keep = showRef.current;
        const kids = keep ? all.filter((k) => keep(k.id)) : all;
        setNodes((n) => setChildren(n, dir, kids));
        setErrors(({ [dir]: _, ...rest }) => rest);
      })
      .catch((e) => {
        setNodes((n) => setChildren(n, dir, []));
        setErrors((errs) => ({ ...errs, [dir]: String(e) }));
      });
  }, []);

  useEffect(() => {
    setNodes(
      roots.map((r) => ({
        id: r.path,
        name: r.label,
        children: [],
        loaded: false,
      })),
    );
    roots.forEach((r) => load(r.path));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);

  // Watch what's shown, one level each: the loaded folders and the open files' folders. Opening or
  // closing a folder changes the set, and the watch with it.
  const watched = [...new Set([...loadedFolders(nodes), ...(openFiles ?? []).map(parentOf)])].sort().join("\n");
  useEffect(() => {
    if (!watched) return;
    return watchFolders(watched.split("\n"), (paths) => {
      const dirs = new Set(paths.map(parentOf));
      for (const d of loadedFolders(nodesRef.current)) if (dirs.has(d) || paths.includes(d)) load(d);
      changedRef.current(paths);
    });
  }, [watched, load]);

  // Show the viewer's file: load the folders down to it one at a time (each load re-runs this),
  // then open them, select it and scroll to it.
  useEffect(() => {
    if (!reveal) {
      revealed.current = null;
      tree.current?.deselectAll();
      return;
    }
    if (revealed.current === reveal || !nodes.length) return;
    const step = revealStep(nodes, reveal);
    if (step.kind === "load") {
      // The roots are loaded when they're set; wait for that.
      if (nodes.some((r) => r.id === step.dir)) return;
      if (!asked.current.has(step.dir)) {
        asked.current.add(step.dir);
        load(step.dir);
      }
      return;
    }
    revealed.current = reveal;
    asked.current.clear();
    const t = tree.current;
    if (step.kind !== "ready" || !t) return;
    t.openParents(reveal);
    // Opening re-renders the tree; select and scroll once the row is in it.
    requestAnimationFrame(() => {
      const now = tree.current;
      if (!now) return;
      now.select(reveal, { focus: false });
      void now.scrollTo(reveal);
    });
  }, [reveal, nodes, load]);

  // A new set of roots starts over.
  useEffect(() => {
    revealed.current = null;
    asked.current.clear();
  }, [key]);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);


  return (
    <aside className="explorer">
      {rootsError && (
        <p className="explorer-note error">
          Couldn't list this item's folders: {rootsError}
        </p>
      )}
      {Object.entries(errors).map(([dir, e]) => (
        <p key={dir} className="explorer-note error" title={e}>
          Couldn't read {dir.split("/").pop()}: {e}
        </p>
      ))}
      {!bound && (
        <p className="explorer-note">
          This item isn't in a docket, so only its own folder is shown.
        </p>
      )}
      <div className="tree-box" ref={box}>
        <Tree<FileNode>
          key={key}
          ref={tree}
          data={nodes}
          idAccessor="id"
          childrenAccessor={(d) => d.children}
          // Folders start closed (arborist's default is open, which made the first click close a
          // folder that was never shown open). The roots start open.
          openByDefault={false}
          initialOpenState={Object.fromEntries(
            roots.map((r) => [r.path, true]),
          )}
          disableDrag
          disableDrop
          disableEdit
          disableMultiSelection
          rowHeight={22}
          indent={12}
          width="100%"
          height={height}
          onToggle={(id) => {
            const find = (ns: FileNode[]): FileNode | undefined => {
              for (const n of ns) {
                if (n.id === id) return n;
                const f = n.children && find(n.children);
                if (f) return f;
              }
            };
            const n = find(nodesRef.current);
            if (n?.children && !n.loaded) load(id);
          }}
          // A click (or Enter) on a row: folders open and close, files open.
          onActivate={(node) => {
            if (node.isInternal) node.toggle();
            else onOpen(node.id);
          }}
          aria-label="Files"
        >
          {Row}
        </Tree>
      </div>
    </aside>
  );
}
