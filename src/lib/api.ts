import { Channel, invoke } from "@tauri-apps/api/core";
import type { Selection } from "./selection";

export type Tags = Record<string, string>;
export type ItemState = "open" | "closed_at_source" | "done";

export interface Item {
  slug: string;
  source: string;
  id: string;
  title: string;
  updatedAt: string;
  tags: Tags;
  userTags: Tags;
  payload: unknown;
  state: ItemState;
  session: string | null;
}

export interface DocTab {
  name: string;
  content: string;
}

export interface Session {
  agent: string;
  cwd: string;
}

export interface SourceInfo {
  id: string;
  name: string | null;
  enabled: boolean;
  changed: boolean;
  env: string[];
  intervalSeconds: number | null;
  manifestError: string | null;
  status: { lastSync: number | null; lastError: string | null; lastReport: { added: number; updated: number; closed: number } | null };
}

export interface Config {
  repos: Record<string, string>;
}

export type TermSpec = { kind: "chat"; slug: string } | { kind: "shell"; slug: string } | { kind: "agent"; agent: string };

export const effectiveTags = (i: Item): Tags => ({ ...i.tags, ...i.userTags });

export const api = {
  listItems: () => invoke<Item[]>("list_items"),
  readDocs: (slug: string) => invoke<DocTab[]>("read_docs", { slug }),
  setUserTags: (slug: string, tags: Tags) => invoke<void>("set_user_tags", { slug, tags }),
  setDone: (slug: string, done: boolean) => invoke<void>("set_done", { slug, done }),
  saveSelection: (slug: string, selection: Selection) => invoke<void>("save_selection", { slug, selection }),
  readSelection: (slug: string) => invoke<Selection | null>("read_selection", { slug }),
  clearSelection: (slug: string) => invoke<void>("clear_selection", { slug }),
  openItem: (slug: string) => invoke<Session>("open_item", { slug }),
  sessionAlive: (slug: string) => invoke<boolean>("session_alive", { slug }),
  ptySpawn: (term: TermSpec, cols: number, rows: number, onData: (s: string) => void) => {
    const ch = new Channel<string>();
    ch.onmessage = onData;
    return invoke<number>("pty_spawn", { term, cols, rows, onData: ch });
  },
  ptyWrite: (id: number, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: number, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  ptyKill: (id: number) => invoke<void>("pty_kill", { id }),
  listSources: () => invoke<SourceInfo[]>("list_sources"),
  sourceFiles: (id: string) => invoke<DocTab[]>("source_files", { id }),
  enableSource: (id: string) => invoke<void>("enable_source", { id }),
  disableSource: (id: string) => invoke<void>("disable_source", { id }),
  syncNow: (id: string) => invoke<void>("sync_now", { id }),
  getConfig: () => invoke<Config>("get_config"),
  saveConfig: (config: Config) => invoke<void>("save_config", { config }),
  openAddSource: () => invoke<string>("open_add_source"),
};
