import { type RefObject, useRef } from "react";
import { useEarlyEffect } from "../hooks/use-early-effect.ts";

/** Colors on their way to a new value are there: what follows the pointer softly must not follow the theme late. */
function arrive(root: HTMLElement | null): void {
  for (const move of root?.getAnimations?.({ subtree: true }) ?? [])
    if ("transitionProperty" in move && /color/.test(String(move.transitionProperty)))
      move.finish();
}

/** A page changes from light to dark in one step, by the `theme` option and by the system (EC-OVL-26). */
export function useThemeAtOnce(rootRef: RefObject<HTMLElement | null>, theme: string): void {
  const last = useRef(theme);
  useEarlyEffect(() => {
    if (last.current !== theme) arrive(rootRef.current);
    last.current = theme;
    const dark = rootRef.current?.ownerDocument.defaultView?.matchMedia?.(
      "(prefers-color-scheme: dark)",
    );
    if (theme !== "system" || !dark) return;
    const change = (): void => arrive(rootRef.current);
    dark.addEventListener?.("change", change);
    return () => dark.removeEventListener?.("change", change);
  }, [rootRef, theme]);
}
