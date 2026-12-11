import { useRef } from "react";

/**
 * A drag handle on one edge of a grid area. Dragging changes that panel's size in px.
 * `edge` is the side of the area the handle sits on; dragging away from the panel grows it.
 */
export function Splitter({
  area,
  edge,
  size,
  min,
  max,
  onResize,
  onDone,
  label,
}: {
  area: string;
  edge: "left" | "right" | "top";
  size: number;
  min: number;
  max: number;
  onResize: (px: number) => void;
  onDone: () => void;
  label: string;
}) {
  const drag = useRef<{ start: number; size: number } | null>(null);
  const vertical = edge === "top";
  // Moving the pointer right grows a panel whose handle is on its right edge, and shrinks one
  // whose handle is on its left. Moving down shrinks a panel whose handle is on its top.
  const sign = edge === "right" ? 1 : -1;
  const at = (e: React.PointerEvent) => (vertical ? e.clientY : e.clientX);

  return (
    <div
      className={`splitter ${edge}`}
      style={{ gridArea: area }}
      role="separator"
      aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { start: at(e), size };
        document.body.classList.add(vertical ? "resizing-v" : "resizing-h");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        onResize(Math.round(Math.min(max, Math.max(min, d.size + sign * (at(e) - d.start)))));
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
        document.body.classList.remove("resizing-v", "resizing-h");
        onDone();
      }}
    />
  );
}
