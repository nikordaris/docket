import { ask as dialogAsk, open } from "@tauri-apps/plugin-dialog";

/** A native yes/no dialog. Use this, not `window.confirm`, which Tauri's macOS webview ignores
 * (it returns false without showing anything). */
export const ask = (message: string, okLabel = "OK") =>
  dialogAsk(message, { title: "Docket", kind: "warning", okLabel, cancelLabel: "Cancel" });

/** The native folder picker, starting at `from`. `null` when cancelled. */
export const pickFolder = (from?: string): Promise<string | null> => open({ directory: true, title: "Choose a folder", defaultPath: from || undefined });
