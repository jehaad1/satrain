import { type RefObject, useEffect, useRef } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { activeElementOf } from "../geometry/dom-root.ts";
import { closesFirst, passesLayers, useLayer } from "./layers.ts";
import type { OverlayProps } from "./overlay-props.ts";
import { controlIn, focusBack } from "./press.ts";
import { inText, openButtonIn } from "./press-target.ts";

/** How far a finger may slip and still press, not scroll. */
const SLIP = 10;

type How = { readonly [K in "anchor" | "onDismiss" | "closedBy"]: OverlayProps[K] | undefined };

/** A field that a list stands under. */
const controlled = (anchor: How["anchor"]): anchor is Element =>
  anchor instanceof Element && anchor.matches("input, textarea");

/**
 * Close a surface by `Esc` or by a press beside it. The press is not used up: it goes on to what it landed on. A mouse
 * closes it on the way down, a finger or a pen when it lifts without having scrolled. The control that opened it closes
 * it, once: its own click would open it again. Returns where the surfaces opened from inside this one report to; a press
 * in those is a press inside, and `Esc` is for them first.
 */
export function useDismiss(
  open: boolean,
  el: HTMLElement | null,
  { anchor, onDismiss, closedBy = "press" }: How,
  /** Where the focus was before the surface had it. */
  origin?: RefObject<HTMLElement | null>,
): ReturnType<typeof useLayer> {
  const ctx = useEditorContext();
  const above = useLayer(open ? el : null, onDismiss !== undefined);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (open) opener.current = ctx.memory?.pressed ?? null;
  }, [open, ctx.memory]);
  // The anchor moves with the page (somebody else writes above it), also while a finger is down: that is the same press.
  const latest = useRef({ anchor, onDismiss });
  latest.current = { anchor, onDismiss };
  const listens = open && onDismiss !== undefined;
  useEffect(() => {
    if (!listens) return;
    const root = ctx.rootRef.current;
    let own: Element | null = null; // the opener, while it is being pressed
    let tap: { readonly id: number; readonly x: number; readonly y: number } | null = null;
    const close = (path: readonly EventTarget[] = []): void => {
      // First: a field that writes when it is left does so now, and a press on nothing leaves the focus somewhere. A
      // press in a text takes the focus itself: given back before that, the text would draw its old selection over the
      // caret that the press has just put there.
      const at = el && activeElementOf(el);
      if (at instanceof HTMLElement && el?.contains(at)) {
        if (inText(path)) {
          at.blur();
          if (origin) origin.current = null;
        } else focusBack(origin?.current, latest.current.anchor);
      }
      latest.current.onDismiss?.("outside");
    };
    const isOpener = (path: readonly EventTarget[]): Element | null => {
      const at = latest.current.anchor;
      return (
        [at instanceof Element && controlIn([at]), opener.current].find(
          (c): c is Element => c instanceof Element && path.includes(c),
        ) ?? openButtonIn(path)
      );
    };
    const isInside = (path: readonly EventTarget[]): boolean =>
      (el !== null && path.includes(el)) ||
      passesLayers(path, above) ||
      // A list under a field that is typed in.
      (controlled(latest.current.anchor) && path.includes(latest.current.anchor)) ||
      (closedBy === "caret" && root !== null && path.includes(root));
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || closesFirst(above)) return;
      e.stopImmediatePropagation();
      latest.current.onDismiss?.("escape");
    };
    const onDown = (e: PointerEvent): void => {
      const path = e.composedPath();
      own = null;
      tap = null;
      if (isInside(path)) return;
      own = isOpener(path);
      if (own) return;
      if (e.pointerType === "touch" || e.pointerType === "pen")
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else close(path);
    };
    const onUp = (e: PointerEvent): void => {
      const at = tap;
      tap = null;
      if (at?.id === e.pointerId && Math.hypot(e.clientX - at.x, e.clientY - at.y) < SLIP)
        close(e.composedPath());
    };
    const onCancel = (): void => {
      own = null;
      tap = null;
    };
    const onClick = (e: MouseEvent): void => {
      if (!own || !e.composedPath().includes(own)) return;
      own = null;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    // A press inside a foreign iframe never reaches this document; the window just loses focus to the frame.
    const toFrame = (): boolean => {
      const a = document.activeElement;
      if (a?.tagName !== "IFRAME" || (closedBy === "caret" && root?.contains(a))) return false;
      close();
      return true;
    };
    let later: ReturnType<typeof setTimeout> | undefined;
    const onBlur = (): void => {
      // Firefox names the frame only when the event is over.
      if (!toFrame()) later = setTimeout(toFrame);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onCancel, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onCancel, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("blur", onBlur);
      clearTimeout(later);
    };
  }, [listens, ctx.rootRef, el, closedBy, above, origin]);
  return above;
}
