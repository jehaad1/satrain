import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEarlyEffect } from "./use-early-effect.ts";

/** Where something that floats is mounted once it is `open` (`null` before: render nothing). */
export function useOverlayHost(open: boolean): HTMLElement | null {
  const { rootRef, portalHost } = useEditorContext();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const find = (): void => {
    const root = rootRef.current;
    if (open && root) setHost(portalHost(root).element);
  };
  useEarlyEffect(find, [open, rootRef, portalHost]);
  // Open from the first render on: the effects of a child run before the root around it has its element.
  useEffect(find, [open, rootRef, portalHost]);
  return host;
}
