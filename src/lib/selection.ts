export const SELECTION_CAP = 8000;

export interface Selection {
  doc: string;
  heading: string | null;
  text: string;
}

/** Cut text over the cap, saying how long it was. */
export function capSelection(text: string): string {
  if (text.length <= SELECTION_CAP) return text;
  return (
    text.slice(0, SELECTION_CAP) +
    `\n[Selection cut: it was ${text.length.toLocaleString("en-US")} characters; the first ${SELECTION_CAP.toLocaleString("en-US")} are kept.]`
  );
}

/** The text of the nearest heading above `node` within the rendered document `root`. */
export function headingFor(node: Node, root: HTMLElement): string | null {
  let el: Node | null = node;
  while (el && el.parentNode !== root) el = el.parentNode;
  if (!el) return null;
  for (let cur: Element | null = el as Element; cur; cur = cur.previousElementSibling) {
    if (/^H[1-6]$/.test(cur.tagName)) return cur.textContent?.trim() || null;
  }
  return null;
}

/** Read the window selection if it lies inside `root`. */
export function selectionIn(root: HTMLElement, doc: string): Selection | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;
  const text = sel.toString().trim();
  if (!text) return null;
  return { doc, heading: headingFor(range.startContainer, root), text: capSelection(text) };
}
