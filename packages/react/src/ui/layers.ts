import { createContext, useContext, useEffect, useState } from "react";

/** A surface that stands on the page, and the ones opened from inside it (they are drawn elsewhere, in a portal). */
interface Layer {
  readonly el: HTMLElement;
  /** Can it be dismissed? Then `Esc` is for it before it is for the surface below. */
  readonly closes: boolean;
  readonly above: ReadonlySet<Layer>;
}

/** Where a surface that is drawn inside another one reports to. */
export const LayerContext: React.Context<Set<Layer> | null> = createContext<Set<Layer> | null>(
  null,
);

/** Does the path of an event lead through one of these surfaces, or through anything opened from them? */
export const passesLayers = (path: readonly EventTarget[], layers: ReadonlySet<Layer>): boolean =>
  [...layers].some((l) => path.includes(l.el) || passesLayers(path, l.above));

/** Is one of them, or anything opened from them, still to be dismissed? */
export const closesFirst = (layers: ReadonlySet<Layer>): boolean =>
  [...layers].some((l) => l.closes || closesFirst(l.above));

/** Report a surface to the one it was opened from; returns the set that the surfaces inside this one report to. */
export function useLayer(el: HTMLElement | null, closes: boolean): Set<Layer> {
  const below = useContext(LayerContext);
  const [above] = useState(() => new Set<Layer>());
  useEffect(() => {
    if (!el || !below) return;
    const layer = { el, closes, above };
    below.add(layer);
    return () => void below.delete(layer);
  }, [el, closes, above, below]);
  return above;
}
