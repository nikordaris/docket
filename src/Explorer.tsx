import { useCallback, useEffect, useRef, useState } from "react";
import { Tree, type NodeRendererProps } from "react-arborist";
import type { Root } from "./lib/api";
import {
  loadedFolders,
  parentOf,
  setChildren,
  type FileNode,
} from "./lib/files";
import { listDir, watchFolders } from "./lib/fsio";

/** The item's folders (what Claude can see) as a lazy-loading tree. Clicking a file opens it. */
export function Explorer({
  roots,
  rootsError,
  bound,
  onOpen,
  onChanged,
}: {
  roots: Root[];
  /** Why the roots couldn't be fetched. */
  rootsError?: string | null;
  /** Whether the item is in a workspace (and so may have plugin folders such as a repo). */
  bound: boolean;
  onOpen: (path: string) => void;
  /** Paths that changed on disk (debounced), for refreshing open tabs. */
  onChanged: (paths: string[]) => void;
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

  const load = useCallback((dir: string) => {
    listDir(dir)
      .then((kids) => {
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
    return watchFolders(
      roots.map((r) => r.path),
      (paths) => {
        const dirs = new Set(paths.map(parentOf));
        for (const d of loadedFolders(nodesRef.current))
          if (dirs.has(d) || paths.includes(d)) load(d);
        changedRef.current(paths);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const Row = ({ node, style }: NodeRendererProps<FileNode>) => (
    <div
      style={style}
      className={`fnode${node.isSelected ? " sel" : ""}${node.level === 0 ? " root" : ""}`}
      title={node.id}
      onClick={() => {
        if (node.isInternal) node.toggle();
        else onOpen(node.id);
      }}
    >
      <span className="caret">
        {node.isInternal ? (node.isOpen ? "▾" : "▸") : ""}
      </span>
      {node.data.name}
    </div>
  );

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
          This item isn't in a workspace yet, so only its own folder is shown.
          Start a Claude session in a workspace to get its repo here.
        </p>
      )}
      <div className="tree-box" ref={box}>
        <Tree<FileNode>
          key={key}
          data={nodes}
          idAccessor="id"
          childrenAccessor={(d) => d.children}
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
          onActivate={(node) => {
            if (node.isLeaf) onOpen(node.id);
          }}
          aria-label="Files"
        >
          {Row}
        </Tree>
      </div>
    </aside>
  );
}
