import { type CSSProperties, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { activeElementOf } from "../geometry/dom-root.ts";
import { holdWheel } from "../geometry/hold-wheel.ts";
import { useAnchored } from "../geometry/use-anchored.ts";
import { useEarlyEffect } from "../hooks/use-early-effect.ts";
import { useOverlayHost } from "../hooks/use-overlay-host.ts";
import { usePhone } from "../hooks/use-phone.ts";
import { DockContext } from "./dock-context.ts";
import { LayerContext } from "./layers.ts";
import { leave, takeAwayPictures } from "./leave.ts";
import { MobileDockGate, MobileListGate } from "./mobile-dock-lazy.tsx";
import type { OverlayProps } from "./overlay-props.ts";
import { focusBack } from "./press.ts";
import { useDismiss } from "./use-dismiss.ts";

export type { OverlayProps } from "./overlay-props.ts";

/**
 * Until it has its place, whatever its class is: placing takes a moment, and a frame can be painted before it. Not
 * `visibility`, which would keep the focus out.
 */
// module-state-ok: immutable style
const NOT_PLACED: CSSProperties = { opacity: 0, pointerEvents: "none" };

/** Where across its width a surface grows from, by the side it stands on (%). */
// module-state-ok: immutable
const GROWS = { top: 50, bottom: 50, left: 100, right: 0 } as const;

/**
 * Portal + anchored positioning + dismissal. Renders into the resolved portal host (top layer / body), so it is
 * immune to transformed/zoomed/overflow-clipped ancestors. Not seen before it has its place (no flash at 0,0).
 */
export function Overlay({ sheet = false, ...props }: OverlayProps): React.JSX.Element | null {
  const phone = usePhone();
  if (!sheet || !phone) return <Anchored {...props} />;
  return sheet === "typing" ? <MobileListGate {...props} /> : <MobileDockGate {...props} />;
}

function Anchored({
  anchor,
  open,
  className,
  role,
  label,
  children,
  onDismiss,
  dir,
  manageFocus = false,
  id,
  closedBy,
  ...anchored
}: OverlayProps): React.JSX.Element | null {
  const ctx = useEditorContext();
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const host = useOverlayHost(open);
  const shown = useRef<HTMLDivElement | null>(null);
  const leaving = useRef<(() => void) | null>(null);
  // Called with `null` while the element is still in the page: the last moment to take a picture of it.
  // A tooltip has none: it is gone in the frame something else opens.
  const attach = useCallback((node: HTMLDivElement | null): void => {
    leaving.current?.();
    if (node) takeAwayPictures(node);
    leaving.current =
      !node && shown.current?.matches("[data-ready]:not(.satrain-tooltip)")
        ? leave(shown.current)
        : null;
    shown.current = node;
    setEl(node);
  }, []);
  // Not the small bars over the text: the page scrolls on under those.
  useEffect(
    () => (el?.matches(".satrain-menu, .satrain-popover") ? holdWheel(el) : undefined),
    [el],
  );
  const pos = useAnchored(open ? anchor : null, el, anchored);

  // An overlay whose anchor left the document (its block was rebuilt or removed) is hidden; one that can be dismissed is
  // closed, so a menu never stays open invisible while still taking keys.
  useEffect(() => {
    if (open && pos.detached && onDismiss) onDismiss("detached");
  }, [open, pos.detached, onDismiss]);

  // Where the focus was before anything of this surface had it: a field in it may take the focus first.
  const origin = useRef<HTMLElement | null>(null);
  const beside = useRef(anchor);
  beside.current = anchor;
  // Opened from the docked toolbar of a tablet: the toolbar stays while this has the focus (it is what this hangs from).
  const dock = useContext(DockContext);
  useEarlyEffect(() => {
    if (!open || !dock) return;
    dock("panel");
    return () => dock(null);
  }, [open, dock]);
  const above = useDismiss(open, el, { anchor, onDismiss, closedBy }, origin);

  useEarlyEffect(() => {
    if (!open) return;
    const box = shown.current;
    const root = box ?? ctx.rootRef.current;
    const now = root && (activeElementOf(root) as HTMLElement | null); // as-ok: a focused element
    if (!box?.contains(now)) {
      origin.current = now;
      const first =
        manageFocus &&
        (box?.querySelector<HTMLElement>("[data-first]") ??
          box?.querySelector<HTMLElement>("input, button, [tabindex]:not([tabindex='-1'])"));
      if (first) first.focus({ preventScroll: true }); // it is not in its place yet
    }
    if (!manageFocus || !el) return;
    // Back where it was, without moving the page (the caret may be far from what was open), unless it is somewhere already.
    return () => {
      const at = activeElementOf(ctx.rootRef.current ?? el);
      if (!at || at === at.ownerDocument.body || el.contains(at))
        focusBack(origin.current, beside.current);
    };
  }, [open, manageFocus, el, ctx]);

  if (!open || !host) return null;
  const side = pos.placement.split("-")[0] as keyof typeof GROWS; // as-ok: a Placement starts with its side
  const style: CSSProperties = {
    left: 0,
    top: 0,
    transform: `translate(${pos.x}px, ${pos.y}px)`,
    // It grows from its own edge beside the anchor: `scale` is applied over `transform`, so the origin moves along.
    transformOrigin: `calc(${pos.x}px + ${GROWS[side]}%) calc(${pos.y}px + ${side === "top" ? 100 : 0}%)`,
    ...(pos.ready ? {} : NOT_PLACED),
  };
  return createPortal(
    <div
      ref={attach}
      id={id}
      className={className}
      {...(role ? { role, "aria-label": label } : {})}
      dir={dir ?? ctx.dir}
      style={style}
      data-placement={pos.placement}
      {...(pos.ready ? { "data-ready": "" } : {})}
    >
      <DockContext.Provider value={null}>
        <LayerContext.Provider value={above}>{children}</LayerContext.Provider>
      </DockContext.Provider>
    </div>,
    host,
  );
}
