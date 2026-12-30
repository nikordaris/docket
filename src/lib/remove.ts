import { ask } from "./ask";

/** An error's text: Tauri rejects with strings, our own checks with an `Error`. */
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Remove `what` (its name is `name`) after asking, unless something uses it: then the error says what.
 * The backend refuses too. Resolves to whether it's gone. */
export async function removeUnused(what: string, name: string, usedBy: string[], detail: string, remove: () => Promise<unknown>): Promise<boolean> {
  if (usedBy.length) throw new Error(`${name} is in use by ${usedBy.join(", ")}. Change or remove that first.`);
  if (!(await ask(`Remove ${what} ${name}? ${detail}`, "Remove"))) return false;
  await remove();
  return true;
}
