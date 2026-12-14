import { useLayoutEffect, useRef } from "react";

/**
 * A ref for a panel that opens out of view (a form or review below a table): whenever `key` becomes
 * something new and non-null, scroll the panel into view so you see what the click did. It scrolls
 * as the panel is added (a layout effect), before the browser paints it off screen.
 */
export function useReveal<T extends HTMLElement>(key: unknown, block: ScrollLogicalPosition = "nearest") {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (key !== null && key !== undefined && key !== false) ref.current?.scrollIntoView?.({ block, behavior: "smooth" });
  }, [key, block]);
  return ref;
}
