import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { keepClearAbove, roomBelow } from "../geometry/clear-above.ts";
import { scrollsUnderKeyboard, useBlockSize, useViewport } from "../geometry/viewport.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { leave, useLeaving } from "./leave.ts";
import type { MobileDockProps } from "./mobile-dock.tsx";
import { useDismiss } from "./use-dismiss.ts";

/**
 * A list that follows what is typed (`/`, `@`, `:`) on a phone: it stands on the keyboard, in the place of the toolbar and
 * as wide as it, with rows for a finger. The line being typed is moved clear above it. The text keeps the focus.
 */
export function MobileList({
  anchor,
  open,
  className,
  role,
  label,
  children,
  onDismiss,
  closedBy,
  dir,
  id,
}: MobileDockProps): React.JSX.Element | null {
  const ctx = useEditorContext();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const attach = useLeaving<HTMLDivElement>(leave, setEl);
  const viewport = useViewport(ctx.rootRef.current?.ownerDocument.defaultView ?? null);
  useEffect(() => {
    const root = ctx.rootRef.current;
    if (open && root) setHost(ctx.portalHost(root).element);
  }, [open, ctx]);
  // It opens before its rows are there, and grows upward with what is found: the line stays clear of it.
  const size = useBlockSize(el);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size is a reason to look again
  useLayoutEffect(() => {
    const root = ctx.rootRef.current;
    if (!el || !anchor || !root) return;
    const inset = scrollsUnderKeyboard(window) ? 0 : viewport.keyboardInset;
    const endRoom = roomBelow(root, anchor, el, inset);
    const endWatch = keepClearAbove(anchor, el, root);
    return () => {
      endWatch();
      endRoom();
    };
  }, [el, size, anchor, ctx.rootRef, viewport.keyboardInset]);
  useDismiss(open, el, { anchor, onDismiss, closedBy });
  // The keyboard was put away: nothing can be typed to it any more, so the list goes too.
  const { focused } = useEditorState(ctx.editor, (e) => ({ focused: e.isFocused }));
  const wrote = useRef(false);
  useEffect(() => {
    if (open && !focused && wrote.current) onDismiss?.("outside");
    wrote.current = open && focused;
  }, [open, focused, onDismiss]);
  if (!open || !host) return null;
  return createPortal(
    <div
      ref={attach}
      id={id}
      className={`${className} satrain-dock-list`}
      {...(role ? { role, "aria-label": label } : {})}
      dir={dir ?? ctx.dir}
      data-ready=""
      style={
        {
          "--satrain-keyboard-inset": `${viewport.keyboardInset}px`,
          "--satrain-seen": `${viewport.height}px`,
        } as CSSProperties
      } // as-ok: CSS custom property carrier
    >
      {children}
    </div>,
    host,
  );
}
