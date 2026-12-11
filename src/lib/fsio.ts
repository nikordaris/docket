/** File access for the explorer and file tabs, through Tauri's fs plugin. The backend's
 * `item_roots` grants access to an item's folders; everything else is refused by the plugin. */
import { readDir, readFile, stat, watch, writeTextFile } from "@tauri-apps/plugin-fs";
import { MAX_FILE_BYTES, inGitDir, isProbablyBinary, toNodes, type FileNode, type FileTab } from "./files";

export async function listDir(dir: string): Promise<FileNode[]> {
  return toNodes(dir, await readDir(dir));
}

/** The file's text, or why it can't be shown. */
export async function readText(path: string): Promise<{ text: string } | { problem: NonNullable<FileTab["problem"]> }> {
  try {
    if ((await stat(path)).size > MAX_FILE_BYTES) return { problem: "large" };
    const bytes = await readFile(path);
    if (isProbablyBinary(bytes)) return { problem: "binary" };
    return { text: new TextDecoder().decode(bytes) };
  } catch {
    return { problem: "missing" };
  }
}

export async function loadTab(path: string, label: string, readOnly: boolean): Promise<FileTab> {
  const r = await readText(path);
  const text = "text" in r ? r.text : "";
  return { path, label, content: text, saved: text, readOnly, diskChanged: null, problem: "text" in r ? null : r.problem };
}

export const saveText = (path: string, text: string) => writeTextFile(path, text);

/** Watch folders recursively; `onChange` gets the changed paths, minus anything in `.git`. */
export function watchFolders(paths: string[], onChange: (paths: string[]) => void): () => void {
  let stopped = false;
  const stops: (() => void)[] = [];
  for (const p of paths) {
    watch(
      p,
      (e) => {
        const changed = e.paths.filter((x) => !inGitDir(x));
        if (changed.length) onChange(changed);
      },
      { recursive: true, delayMs: 300 },
    )
      .then((stop) => (stopped ? stop() : stops.push(stop)))
      .catch(() => {});
  }
  return () => {
    stopped = true;
    stops.forEach((s) => s());
  };
}
