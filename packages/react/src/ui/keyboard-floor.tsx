import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { followLayoutEdge } from "../geometry/keyboard-floor.ts";

/**
 * The calm floor between the docked bar and the keyboard, for the part that nothing fixed can cover: once Safari has
 * moved the page over its keyboard it paints the page, and only the page, below the layout. So this is a piece of the
 * page that keeps itself there. Under a sheet that is typed in it is `shaded`: the dimmed page goes on.
 */
export function KeyboardFloor({
  root,
  shaded = false,
}: {
  readonly root: HTMLElement;
  readonly shaded?: boolean;
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const win = root.ownerDocument.defaultView;
    return ref.current && win
      ? followLayoutEdge(ref.current, root, win, shaded ? 0 : undefined)
      : undefined;
  }, [root, shaded]);
  return createPortal(
    <div
      ref={ref}
      className="satrain-keyboard-floor"
      data-shaded={shaded ? "" : undefined}
      aria-hidden="true"
    />,
    root,
  );
}
