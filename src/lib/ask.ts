import { ask as dialogAsk } from "@tauri-apps/plugin-dialog";

/** A native yes/no dialog. Use this, not `window.confirm`, which Tauri's macOS webview ignores
 * (it returns false without showing anything). */
export const ask = (message: string, okLabel = "OK") =>
  dialogAsk(message, { title: "Docket", kind: "warning", okLabel, cancelLabel: "Cancel" });
