import { useEffect, useRef } from "react";

/**
 * A ref for a panel that opens out of view (a form or review below a table): whenever `key` becomes
 * something new and non-null, scroll the panel into view so you see what the click did.
 */
export function useReveal<T extends HTMLElement>(key: unknown, block: ScrollLogicalPosition = "nearest") {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (key !== null && key !== undefined && key !== false) ref.current?.scrollIntoView?.({ block, behavior: "smooth" });
  }, [key, block]);
  return ref;
}
