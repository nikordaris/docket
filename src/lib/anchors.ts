/** Attach comment threads to the passages they quote in a rendered doc. */

export interface Anchorable {
  id: string;
  quote: string;
  heading?: string;
}

const MARK = "mark.anchor";

/** Whether `node` is inside an element matching `skip` (under `root`). */
function skipped(node: Node, root: HTMLElement, skip?: string) {
  const el = node instanceof Element ? node : node.parentElement;
  const hit = skip ? el?.closest(skip) : null;
  return !!hit && root.contains(hit);
}

/** Remove the marks a previous `anchor` added, leaving the text as it was. */
export function clearAnchors(root: HTMLElement, skip?: string) {
  for (const m of Array.from(root.querySelectorAll(MARK))) {
    if (skipped(m, root, skip)) continue;
    const parent = m.parentNode!;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  }
}

/** Every text node under `root`, with where its non-space characters start in the doc's text. */
function textMap(root: HTMLElement, skip?: string) {
  const nodes: { node: Text; chars: number[] }[] = [];
  let flat = "";
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (skipped(n, root, skip)) continue;
    const t = n as Text;
    const chars: number[] = [];
    const s = t.data;
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i])) continue;
      chars.push(i);
      flat += s[i];
    }
    nodes.push({ node: t, chars });
  }
  return { nodes, flat };
}

/** Where heading `h`'s text starts in the flattened doc, or -1. */
function headingAt(root: HTMLElement, flat: string, nodes: { node: Text; chars: number[] }[], h: string, skip?: string): number {
  const want = h.replace(/\s+/g, "");
  for (const el of Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6"))) {
    if (skipped(el, root, skip)) continue;
    if ((el.textContent ?? "").replace(/\s+/g, "") !== want) continue;
    let pos = 0;
    for (const { node, chars } of nodes) {
      if (el.contains(node)) return pos;
      pos += chars.length;
    }
  }
  return flat.indexOf(want);
}

/**
 * Wrap each thread's quote in `<mark class="anchor" data-thread="id">`: the first match under its heading,
 * else the first anywhere. Whitespace is ignored when matching, so a quote that spans paragraphs or
 * formatting still lands. Returns the ids of threads whose text is no longer there. Text inside elements
 * matching `skip` (things shown in the doc that aren't part of it) is left alone.
 */
export function anchor(root: HTMLElement, threads: Anchorable[], skip?: string): Set<string> {
  clearAnchors(root, skip);
  const missing = new Set<string>();
  for (const t of threads) {
    // Each pass changes the text nodes, so map them again.
    const { nodes, flat } = textMap(root, skip);
    const q = t.quote.replace(/\s+/g, "");
    if (!q) {
      missing.add(t.id);
      continue;
    }
    const from = t.heading ? Math.max(0, headingAt(root, flat, nodes, t.heading, skip)) : 0;
    let at = flat.indexOf(q, from);
    if (at < 0) at = flat.indexOf(q);
    if (at < 0) {
      missing.add(t.id);
      continue;
    }
    const end = at + q.length;
    // Wrap the part of each text node inside [at, end), last first so earlier offsets stay valid.
    const parts: { node: Text; start: number; stop: number }[] = [];
    let pos = 0;
    for (const { node, chars } of nodes) {
      const a = Math.max(at, pos);
      const b = Math.min(end, pos + chars.length);
      if (a < b) parts.push({ node, start: chars[a - pos], stop: chars[b - pos - 1] + 1 });
      pos += chars.length;
    }
    for (const { node, start, stop } of parts.reverse()) {
      const r = document.createRange();
      r.setStart(node, start);
      r.setEnd(node, stop);
      const m = document.createElement("mark");
      m.className = "anchor";
      m.dataset.thread = t.id;
      r.surroundContents(m);
    }
  }
  return missing;
}
