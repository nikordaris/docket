// Following the links in an item's rendered docs (`lib/markdown.ts`): web and mail links open outside the
// app; a link to a file opens it in a tab here, at the line it names. A relative path is looked for in
// the item's folder (its `notes/`), then its worktree. The worktree goes when the session ends, so a
// link can outlive its file: then the pane says so.

import { openUrl } from "@tauri-apps/plugin-opener";
import { createContext, useContext, type MouseEvent, type ReactNode } from "react";
import { api } from "./lib/api";
import { readText } from "./lib/fsio";
import { fileLink, linkTargets } from "./lib/links";

type Open = (href: string) => Promise<void>;
const Ctx = createContext<Open | null>(null);

/** The item whose docs are inside, and how to open one of its files. */
export function DocLinks({ slug, onFile, children }: { slug: string; onFile: (path: string, line: number | null) => void; children: ReactNode }) {
  const open: Open = async (href) => {
    const link = fileLink(href);
    if (!link) return;
    // Asking for the folders also lets the app read them.
    const roots = (await api.itemRoots(slug)).map((r) => r.path);
    for (const path of linkTargets(link.path, roots)) {
      const r = await readText(path);
      if ("problem" in r && r.problem === "missing") continue;
      return onFile(path, link.line);
    }
    throw `Can't open ${link.path}: it isn't in this item's folder or worktree. Ending the session removes the worktree.`;
  };
  return <Ctx.Provider value={open}>{children}</Ctx.Provider>;
}

/** A click handler for a rendered doc. `onError` gets why a file couldn't open, or null for a new try. */
export function useDocLinks(onError: (e: string | null) => void): (e: MouseEvent) => void {
  const open = useContext(Ctx);
  return (e) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href");
    if (a.dataset.file) {
      onError(null);
      open?.(a.dataset.file).catch((err) => onError(String(err)));
    } else if (href && /^(https?:|mailto:)/i.test(href)) void openUrl(href);
  };
}
