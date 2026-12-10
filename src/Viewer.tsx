import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { renderMarkdown } from "./lib/markdown";
import { selectionIn, type Selection } from "./lib/selection";
import type { DocTab } from "./lib/api";

/** Read-only Markdown with a tab per file; selecting text reports a highlight. */
export function Viewer({ tabs, onSelect }: { tabs: DocTab[]; onSelect: (s: Selection) => void }) {
  const [active, setActive] = useState("doc.md");
  const body = useRef<HTMLDivElement>(null);
  const tab = tabs.find((t) => t.name === active) ?? tabs[0];
  const html = useMemo(() => renderMarkdown(tab?.content ?? ""), [tab?.content]);

  useEffect(() => {
    if (!tabs.some((t) => t.name === active)) setActive("doc.md");
  }, [tabs, active]);

  return (
    <section className="viewer">
      <nav className="tabs">
        {tabs.map((t) => (
          <button key={t.name} className={t.name === tab?.name ? "on" : ""} onClick={() => setActive(t.name)}>
            {t.name}
          </button>
        ))}
      </nav>
      <div
        className="doc"
        ref={body}
        dangerouslySetInnerHTML={{ __html: html }}
        onClick={(e) => {
          const a = (e.target as HTMLElement).closest("a");
          if (a) {
            e.preventDefault();
            const href = a.getAttribute("href");
            if (href && /^(https?:|mailto:)/i.test(href)) openUrl(href);
          }
        }}
        onMouseUp={() => {
          const s = body.current && tab && selectionIn(body.current, tab.name);
          if (s) onSelect(s);
        }}
      />
    </section>
  );
}
